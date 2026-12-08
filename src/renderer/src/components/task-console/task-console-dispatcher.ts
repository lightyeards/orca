import { callStructuredAgentSession } from '@/runtime/native-chat/requests/structured-agent-session-call'
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { AgentSessionPromptResponse } from '../../../../shared/agent-session/requests/prompts/agent-session-question-answer'
import {
  allocateNextAgentAlias,
  buildCrossAgentReferenceContext,
  deriveTaskTitle,
  extractReferencedTaskAliases,
  isReadOnlyReferenceIntent,
  parseTaskConsoleInput
} from '../../../../shared/task-console/task-console-mention-parser'
import { buildGroupMergePrompt } from '../../../../shared/task-console/task-console-merge-prompt'
import { buildRouteSuggestionQuestion, rankAgentsForTask } from '../../../../shared/task-console/task-console-auto-router'
import type {
  TaskConsoleAgentProfile,
  TaskConsoleAttachment,
  TaskConsoleEffortLevel,
  TaskConsoleGroup,
  TaskConsolePendingPrompt,
  TaskConsoleTask
} from '../../../../shared/task-console/task-console-types'
import { useTaskConsoleStore } from './task-console-store'

const LOCAL_RUNTIME_TARGET: RuntimeClientTarget = { kind: 'local' }

export const DEFAULT_CONSOLE_AGENTS = ['claude', 'codex', 'dsh', 'opencode', 'gemini'] as const

function buildAttachmentBody(attachments: TaskConsoleAttachment[]): Array<{
  path: string
  mimeType: string
  name: string
}> {
  return attachments.map((att) => ({
    path: att.localPath,
    mimeType: att.mimeType,
    name: att.fileName
  }))
}

function resolveProfileByHandle(
  handle: string,
  profiles: readonly TaskConsoleAgentProfile[]
): TaskConsoleAgentProfile | null {
  const lower = handle.trim().toLowerCase()
  return profiles.find((p) => p.handle.toLowerCase() === lower) ?? null
}

async function createStructuredSessionSafe(params: {
  agent: string
  cwd: string
  worktreeId?: string | null
  title: string
  model?: string | null
  effort?: TaskConsoleEffortLevel
  envOverrides?: Record<string, string>
}): Promise<{ sessionId: string | null; surface: 'native-chat' | 'terminal' }> {
  try {
    const result = await callStructuredAgentSession<{
      ok?: boolean
      value?: { sessionId?: string }
      sessionId?: string
    }>(LOCAL_RUNTIME_TARGET, 'agentSession.create', {
      agent: params.agent,
      cwd: params.cwd,
      ...(params.worktreeId ? { worktreeId: params.worktreeId } : {}),
      title: params.title,
      ...(params.model ? { model: params.model } : {}),
      ...(params.effort ? { effort: params.effort } : {}),
      ...(params.envOverrides && Object.keys(params.envOverrides).length > 0
        ? { env: params.envOverrides }
        : {})
    })
    const sessionId = result?.value?.sessionId ?? result?.sessionId ?? null
    if (sessionId) {
      return { sessionId, surface: 'native-chat' }
    }
  } catch {
    // Fallback to terminal surface when the selected agent does not support native structured chat.
  }
  return { sessionId: null, surface: 'terminal' }
}

async function sendTurnToSessionSafe(params: {
  sessionId: string
  text: string
  attachments: TaskConsoleAttachment[]
  model?: string | null
  effort?: TaskConsoleEffortLevel
}): Promise<boolean> {
  try {
    const clientOperationId = `tc_op_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
    await callStructuredAgentSession(LOCAL_RUNTIME_TARGET, 'agentSession.send', {
      sessionId: params.sessionId,
      clientOperationId,
      ...(params.model || params.effort
        ? {
            options: {
              ...(params.model ? { model: params.model } : {}),
              ...(params.effort ? { effort: params.effort } : {})
            }
          }
        : {}),
      body: {
        text: params.text,
        ...(params.attachments.length > 0
          ? { attachments: buildAttachmentBody(params.attachments) }
          : {})
      }
    })
    return true
  } catch {
    return false
  }
}

async function ensureMasterSession(
  group: TaskConsoleGroup,
  profiles: readonly TaskConsoleAgentProfile[]
): Promise<string | null> {
  if (group.masterSessionId) {
    return group.masterSessionId
  }
  const profile = resolveProfileByHandle(group.masterAgent, profiles)
  const created = await createStructuredSessionSafe({
    agent: profile?.baseAgent ?? group.masterAgent,
    cwd: group.repoPath,
    worktreeId: group.workspaceId,
    title: `总控 · ${group.title}`,
    model: profile?.defaultModel ?? null,
    effort: profile?.effort ?? 'high',
    envOverrides: profile?.envOverrides
  })
  if (created.sessionId && window.api?.taskConsole) {
    await window.api.taskConsole.updateGroup({
      groupId: group.id,
      patch: { masterSessionId: created.sessionId }
    })
  }
  return created.sessionId
}

/**
 * Main entry point for submitting text + multimodal images from the Master Console composer:
 * - `@claude 任务A` / `@claude1 任务A` -> create isolated child worktree + new top tab + numbered alias
 * - `@claude0001 补充...` / `@claude1-0001 补充...` -> route follow-up + images into existing session
 * - plain text/images without `@` -> send directly to the Master Console's own model
 */
export async function dispatchTaskConsoleMessage(params: {
  groupId: string
  rawInput: string
  attachments: TaskConsoleAttachment[]
}): Promise<void> {
  const api = window.api?.taskConsole
  const store = useTaskConsoleStore.getState()
  const detail = store.detail
  if (!api || !detail || detail.group.id !== params.groupId) {
    return
  }

  const profiles = store.profiles
  const existingAliases = detail.tasks.map((t) => t.alias)
  const knownHandles = [...DEFAULT_CONSOLE_AGENTS, ...profiles.map((p) => p.handle)]
  const parsed = parseTaskConsoleInput(params.rawInput, existingAliases, knownHandles)

  if (parsed.kind === 'conflict') {
    const sysMsg = await api.appendMessage({
      groupId: detail.group.id,
      senderKind: 'system',
      senderAlias: 'system',
      content: parsed.message
    })
    store.appendMessageLocal(sysMsg)
    return
  }

  if (!parsed.prompt && params.attachments.length === 0) {
    return
  }

  // Determine effective route kind when user omits @mention based on the 3-state mutually exclusive switch
  const effectiveKind =
    parsed.kind === 'master'
      ? store.routingMode === 'suggest'
        ? 'route_suggest'
        : store.routingMode === 'auto'
          ? 'route_auto'
          : 'master'
      : parsed.kind

  // 0a. Smart Suggest Mode (@suggest / @智能建议 or switch = 'suggest') -> pop up native Question Card
  if (effectiveKind === 'route_suggest') {
    const userMsg = await api.appendMessage({
      groupId: detail.group.id,
      senderKind: 'user',
      senderAlias: 'user',
      targetAlias: 'master',
      content: params.rawInput.trim() || '[图片]',
      attachments: params.attachments
    })
    store.appendMessageLocal(userMsg)

    const candidates = rankAgentsForTask(parsed.prompt, profiles, DEFAULT_CONSOLE_AGENTS)
    const question = buildRouteSuggestionQuestion(parsed.prompt, candidates)
    const promptId = `tc_route_prompt_${Date.now()}`
    store.registerPendingRouteContext(promptId, {
      groupId: detail.group.id,
      prompt: parsed.prompt,
      attachments: params.attachments
    })
    store.pushPendingPrompt({
      id: promptId,
      groupId: detail.group.id,
      sourceAlias: 'master',
      sourceLabel: `智能建议 (${store.routingConfig.suggestModel || store.routingConfig.suggestAgent || detail.group.masterAgent})`, 
      sessionId: detail.group.masterSessionId ?? 'master-router',
      itemId: promptId,
      revision: 1,
      kind: 'question',
      questions: [question],
      createdAt: Date.now()
    })
    return
  }

  // 0b. Full Auto Routing Mode (@auto / @全自动 or switch = 'auto') -> pick best agent & immediately spawn
  if (effectiveKind === 'route_auto') {
    const candidates = rankAgentsForTask(parsed.prompt, profiles, DEFAULT_CONSOLE_AGENTS)
    const picked = candidates[0]
    if (picked) {
      const sysMsg = await api.appendMessage({
        groupId: detail.group.id,
        senderKind: 'system',
        senderAlias: 'system',
        targetAlias: picked.handle,
        content: `已由全自动路由 [${store.routingConfig.autoModel || store.routingConfig.autoAgent}] 指派给 @${picked.handle}（${picked.reason}）。`
      })
      store.appendMessageLocal(sysMsg)
      await dispatchTaskConsoleMessage({
        groupId: detail.group.id,
        rawInput: `@${picked.handle} ${parsed.prompt}`,
        attachments: params.attachments
      })
      return
    }
  }

  // 1. Spawn a brand-new task in an isolated child worktree + top tab
  if (parsed.kind === 'spawn') {
    const profile = resolveProfileByHandle(parsed.agent, profiles)
    const underlyingAgent = profile?.baseAgent ?? parsed.agent
    const alias = allocateNextAgentAlias(parsed.agent, existingAliases)
    const tabId = `tc_tab_${detail.group.id}_${alias}`
    const title = deriveTaskTitle(alias, parsed.prompt || '图片任务')

    const referencedAliases = extractReferencedTaskAliases(parsed.prompt, existingAliases)
    const referencedTasks = referencedAliases
      .map((refAlias) => detail.tasks.find((t) => t.alias === refAlias))
      .filter((t): t is TaskConsoleTask => Boolean(t))
    const readOnlyRef = isReadOnlyReferenceIntent(parsed.prompt, referencedAliases)
    const taskKind = readOnlyRef ? 'reference' : 'work'

    let branchName: string | null = readOnlyRef
      ? null
      : `tc/${detail.group.id.replace(/^tcg_/, '')}/${alias}`
    let worktreeId: string | null = readOnlyRef
      ? (referencedTasks[0]?.worktreeId ?? detail.group.workspaceId)
      : detail.group.workspaceId
    let worktreePath: string | null = readOnlyRef
      ? (referencedTasks[0]?.worktreePath ?? detail.group.repoPath)
      : detail.group.repoPath

    if (!readOnlyRef && branchName) {
      try {
        const worktreeResult = (await window.api?.worktrees?.create({
          repoId: detail.group.repoId,
          name: `${detail.group.id.slice(-4)}-${alias}`,
          branchName,
          baseBranch: detail.group.baseBranch
        } as Parameters<typeof window.api.worktrees.create>[0])) as
          | { worktree?: { id?: string; path?: string }; id?: string; path?: string }
          | undefined
        worktreeId = worktreeResult?.worktree?.id ?? worktreeResult?.id ?? worktreeId
        worktreePath = worktreeResult?.worktree?.path ?? worktreeResult?.path ?? worktreePath
      } catch {
        // Offline/dev mock fallback
      }
    }

    const session = await createStructuredSessionSafe({
      agent: underlyingAgent,
      cwd: worktreePath ?? detail.group.repoPath,
      worktreeId,
      title,
      model: profile?.defaultModel ?? null,
      effort: profile?.effort ?? 'high',
      envOverrides: profile?.envOverrides
    })

    const task = await api.createTask({
      groupId: detail.group.id,
      alias,
      agent: underlyingAgent,
      profileId: profile?.id ?? null,
      model: profile?.defaultModel ?? null,
      effort: profile?.effort ?? 'high',
      title,
      prompt: parsed.prompt,
      worktreeId,
      worktreePath,
      branchName,
      sessionId: session.sessionId,
      tabId,
      surface: session.surface,
      taskKind
    })
    store.upsertTask(task)

    const userMsg = await api.appendMessage({
      groupId: detail.group.id,
      senderKind: 'user',
      senderAlias: 'user',
      targetAlias: alias,
      content: params.rawInput.trim() || `@${alias} [图片]`,
      attachments: params.attachments,
      taskId: task.id
    })
    store.appendMessageLocal(userMsg)

    let composedSystemBlock = profile?.systemPrompt ? `[角色指令]\n${profile.systemPrompt}` : ''
    try {
      const layers = await api.resolvePromptLayers({
        worktreePath: worktreePath ?? detail.group.repoPath,
        groupId: detail.group.id,
        profileId: profile?.id ?? null
      })
      if (layers.composedSystemBlock) {
        composedSystemBlock = layers.composedSystemBlock
      }
    } catch {
      // Fall back to inline profile systemPrompt if IPC resolution is unavailable.
    }
    const refContext = buildCrossAgentReferenceContext(referencedTasks, readOnlyRef)
    const taskBody = parsed.prompt || '请结合附带图片完成任务。'
    const promptParts = [composedSystemBlock, refContext, `[当前任务]\n${taskBody}`].filter(Boolean)
    const fullPrompt = promptParts.join('\n\n---\n')

    if (session.sessionId) {
      const sent = await sendTurnToSessionSafe({
        sessionId: session.sessionId,
        text: fullPrompt,
        attachments: params.attachments,
        model: profile?.defaultModel ?? null,
        effort: profile?.effort ?? 'high'
      })
      if (!sent) {
        const updated = await api.updateTask({
          taskId: task.id,
          patch: { status: 'error', errorMessage: '无法向会话发送初始消息，请点击跳转检查。' }
        })
        if (updated) {
          store.upsertTask(updated)
        }
      }
    }
    return
  }

  // 2. Follow up on an existing numbered task (`@claude0001 ...` or `@claude1-0001 ...`)
  if (parsed.kind === 'followup') {
    const targetTask: TaskConsoleTask | undefined = detail.tasks.find(
      (t) => t.alias.toLowerCase() === parsed.alias.toLowerCase()
    )
    const userMsg = await api.appendMessage({
      groupId: detail.group.id,
      senderKind: 'user',
      senderAlias: 'user',
      targetAlias: targetTask?.alias ?? parsed.alias,
      content: params.rawInput.trim(),
      attachments: params.attachments,
      taskId: targetTask?.id ?? null
    })
    store.appendMessageLocal(userMsg)

    if (!targetTask) {
      const sysMsg = await api.appendMessage({
        groupId: detail.group.id,
        senderKind: 'system',
        senderAlias: 'system',
        targetAlias: null,
        content: `未找到编号为 @${parsed.alias} 的任务实例。如需新建任务，请直接输入 @${parsed.agent} + 任务描述。`
      })
      store.appendMessageLocal(sysMsg)
      return
    }

    const updatedRunning = await api.updateTask({
      taskId: targetTask.id,
      patch: { status: 'running', errorMessage: null }
    })
    if (updatedRunning) {
      store.upsertTask(updatedRunning)
    }

    const followupRefAliases = extractReferencedTaskAliases(parsed.prompt, existingAliases).filter(
      (a) => a !== targetTask.alias
    )
    const followupRefTasks = followupRefAliases
      .map((refAlias) => detail.tasks.find((t) => t.alias === refAlias))
      .filter((t): t is TaskConsoleTask => Boolean(t))
    const followupRefContext = buildCrossAgentReferenceContext(followupRefTasks, false)
    const followupBody = parsed.prompt || '请查看补充图片并继续。'
    const finalFollowupText = followupRefContext
      ? `${followupRefContext}\n\n---\n[补充指令]\n${followupBody}`
      : followupBody

    if (targetTask.sessionId) {
      await sendTurnToSessionSafe({
        sessionId: targetTask.sessionId,
        text: finalFollowupText,
        attachments: params.attachments,
        model: targetTask.model,
        effort: targetTask.effort
      })
    }
    return
  }

  // 3. No @mention -> send directly to the Master Console's own model
  const userMsg = await api.appendMessage({
    groupId: detail.group.id,
    senderKind: 'user',
    senderAlias: 'user',
    targetAlias: 'master',
    content: params.rawInput.trim() || '[图片]',
    attachments: params.attachments
  })
  store.appendMessageLocal(userMsg)

  const masterSessionId = await ensureMasterSession(detail.group, profiles)
  if (masterSessionId) {
    await sendTurnToSessionSafe({
      sessionId: masterSessionId,
      text: parsed.prompt || '请查看图片并协助处理。',
      attachments: params.attachments
    })
  }
}

/**
 * Switch model or Bot Profile inside an active task tab (e.g. escalating from a fast model
 * to a flagship model). If the target profile requires different process env overrides (like
 * switching CC Switch gateways), starts a handoff session inside the exact same worktree so
 * all existing code changes are preserved.
 */
export async function switchTaskModelOrProfile(params: {
  task: TaskConsoleTask
  profileId: string | null
  model: string | null
  effort: TaskConsoleEffortLevel
}): Promise<void> {
  const api = window.api?.taskConsole
  const store = useTaskConsoleStore.getState()
  if (!api) {
    return
  }

  const prevProfile = params.task.profileId
    ? store.profiles.find((p) => p.id === params.task.profileId) ?? null
    : null
  const nextProfile = params.profileId
    ? store.profiles.find((p) => p.id === params.profileId) ?? null
    : null

  const needsProcessRestart =
    Boolean(nextProfile && nextProfile.id !== prevProfile?.id) &&
    JSON.stringify(nextProfile?.envOverrides ?? {}) !==
      JSON.stringify(prevProfile?.envOverrides ?? {})

  let nextSessionId = params.task.sessionId
  let nextSurface = params.task.surface

  if (needsProcessRestart && nextProfile) {
    const handoffSession = await createStructuredSessionSafe({
      agent: nextProfile.baseAgent,
      cwd: params.task.worktreePath ?? store.detail?.group.repoPath ?? '',
      worktreeId: params.task.worktreeId,
      title: params.task.title,
      model: params.model ?? nextProfile.defaultModel,
      effort: params.effort,
      envOverrides: nextProfile.envOverrides
    })
    if (handoffSession.sessionId) {
      nextSessionId = handoffSession.sessionId
      nextSurface = handoffSession.surface
      await sendTurnToSessionSafe({
        sessionId: handoffSession.sessionId,
        text: `你已接手任务 @${params.task.alias}（当前目录与分支 \`${params.task.branchName ?? ''}\` 中已有之前模型的全部改动）。请先检查 \`git status\` 与 \`git diff\`，然后继续完成原任务：\n${params.task.prompt}`,
        attachments: [],
        model: params.model ?? nextProfile.defaultModel,
        effort: params.effort
      })
    }
  } else if (params.task.sessionId && (params.model || params.effort)) {
    // In-place model/effort switch preserving full conversation context
    try {
      await callStructuredAgentSession(LOCAL_RUNTIME_TARGET, 'agentSession.options', {
        sessionId: params.task.sessionId,
        ...(params.model ? { model: params.model } : {}),
        effort: params.effort
      })
    } catch {
      // Model/effort will also be applied on the next `agentSession.send` turn.
    }
  }

  const updated = await api.updateTask({
    taskId: params.task.id,
    patch: {
      profileId: params.profileId,
      model: params.model,
      effort: params.effort,
      sessionId: nextSessionId,
      surface: nextSurface
    }
  })
  if (updated) {
    store.upsertTask(updated)
  }

  const sysMsg = await api.appendMessage({
    groupId: params.task.groupId,
    senderKind: 'system',
    senderAlias: 'system',
    targetAlias: params.task.alias,
    taskId: params.task.id,
    content: `@${params.task.alias} 已切换模型为 ${params.model || nextProfile?.defaultModel || '默认模型'}（档位：${params.effort}${needsProcessRestart ? '，已在原 worktree 无缝接力新会话' : '，保留原会话上下文'}）。`
  })
  store.appendMessageLocal(sysMsg)
}

/**
 * Trigger one-click merge of all completed child worktree branches via the Master Console model.
 */
export async function triggerGroupWorktreeMerge(params: {
  groupId: string
  useIntegrationBranch: boolean
}): Promise<void> {
  const api = window.api?.taskConsole
  const store = useTaskConsoleStore.getState()
  const detail = store.detail
  if (!api || !detail || detail.group.id !== params.groupId) {
    return
  }

  const mergePlan = await api.prepareMerge({
    groupId: params.groupId,
    useIntegrationBranch: params.useIntegrationBranch
  })

  if (mergePlan.branchesToMerge.length === 0) {
    const sysMsg = await api.appendMessage({
      groupId: params.groupId,
      senderKind: 'system',
      senderAlias: 'system',
      content: '当前集合体没有可合并的子 worktree 分支。'
    })
    store.appendMessageLocal(sysMsg)
    return
  }

  const mergePrompt = buildGroupMergePrompt(detail.group.title, mergePlan)
  const sysMsg = await api.appendMessage({
    groupId: params.groupId,
    senderKind: 'system',
    senderAlias: 'system',
    targetAlias: 'master',
    content: `已发起一键合并（目标分支：${mergePlan.targetBranch}，共 ${mergePlan.branchesToMerge.length} 个子分支），交由主控模型 ${detail.group.masterAgent} 执行；若遇冲突将弹出提问卡片征求你的意见。`
  })
  store.appendMessageLocal(sysMsg)

  const masterSessionId = await ensureMasterSession(detail.group, store.profiles)
  if (masterSessionId) {
    await sendTurnToSessionSafe({
      sessionId: masterSessionId,
      text: mergePrompt,
      attachments: []
    })
  }
}

/**
 * Route an answer submitted from the Master Console's mirrored Question Card
 * directly back to the child agent (or master model) session.
 */
export async function submitMirroredPromptAnswer(
  prompt: TaskConsolePendingPrompt,
  response: AgentSessionPromptResponse
): Promise<void> {
  const store = useTaskConsoleStore.getState()
  const routeCtx = store.consumePendingRouteContext(prompt.id)
  if (routeCtx) {
    store.removePendingPrompt(prompt.id)
    const selectedHandle =
      response.kind === 'option'
        ? response.optionId
        : (response.answers?.[0]?.selectedOptionIds?.[0] ??
          response.answers?.[0]?.text?.trim().replace(/^@/, '') ??
          '')
    if (selectedHandle) {
      await dispatchTaskConsoleMessage({
        groupId: routeCtx.groupId,
        rawInput: `@${selectedHandle} ${routeCtx.prompt}`,
        attachments: routeCtx.attachments
      })
    }
    return
  }

  const method =
    prompt.kind === 'approval' ? 'agentSession.respondToApproval' : 'agentSession.respondToQuestion'
  const fields: Record<string, unknown> = {
    itemId: prompt.itemId,
    expectedRevision: prompt.revision,
    ...(response.kind === 'option'
      ? {
          optionId: response.optionId,
          ...(response.feedback !== undefined ? { feedback: response.feedback } : {})
        }
      : { answers: response.answers })
  }

  await callStructuredAgentSession(LOCAL_RUNTIME_TARGET, method, {
    sessionId: prompt.sessionId,
    ...fields
  })

  store.removePendingPrompt(prompt.id)

  const matchingTask = store.detail?.tasks.find((t) => t.sessionId === prompt.sessionId)
  if (matchingTask && window.api?.taskConsole) {
    const updated = await window.api.taskConsole.updateTask({
      taskId: matchingTask.id,
      patch: { status: 'running' }
    })
    if (updated) {
      store.upsertTask(updated)
    }
  }
}
