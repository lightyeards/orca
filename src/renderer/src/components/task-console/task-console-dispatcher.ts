import {
  allocateNextAgentAlias,
  buildCrossAgentReferenceContext,
  deriveTaskTitle,
  extractReferencedTaskAliases,
  isReadOnlyReferenceIntent,
  parseTaskConsoleInput
} from '../../../../shared/task-console/task-console-mention-parser'
import {
  buildRouteSuggestionQuestion,
  rankAgentsForTask
} from '../../../../shared/task-console/task-console-auto-router'
import type {
  TaskConsoleAttachment,
  TaskConsoleTask
} from '../../../../shared/task-console/task-console-types'
import {
  createStructuredSessionSafe,
  ensureMasterSession,
  resolveProfileByHandle,
  sendTurnToSessionSafe
} from './task-console-session-runtime'
import { useTaskConsoleStore } from './task-console-store'

export const DEFAULT_CONSOLE_AGENTS = ['claude', 'codex', 'dsh', 'opencode', 'gemini'] as const

export { switchTaskModelOrProfile, triggerGroupWorktreeMerge } from './task-console-task-actions'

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
