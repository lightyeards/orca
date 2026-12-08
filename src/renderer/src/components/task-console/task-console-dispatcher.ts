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
  createTaskConsoleSession,
  ensureMasterSession,
  resolveProfileByHandle,
  sendTaskConsoleTurn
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
export async function dispatchTaskConsoleMessage(
  params: Parameters<typeof dispatchMessage>[0]
): Promise<void> {
  try {
    await dispatchMessage(params)
  } catch (error) {
    useTaskConsoleStore.getState().setError(error instanceof Error ? error.message : String(error))
  }
}

async function dispatchMessage(params: {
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
      sessionId: 'master-router',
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
      await dispatchMessage({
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

    const task = await api.createTask({
      groupId: detail.group.id,
      alias,
      agent: underlyingAgent,
      profileId: profile?.id ?? null,
      model: profile?.defaultModel ?? null,
      effort: profile?.effort ?? 'high',
      title,
      prompt: parsed.prompt,
      tabId,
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

    try {
      if (readOnlyRef) {
        throw new Error('当前会话宿主未提供只读 Worktree 挂载，暂停派发此引用任务。')
      }
      const { worktree } = await window.api.worktrees.create({
        repoId: detail.group.repoId,
        name: `${detail.group.id.slice(-4)}-${alias}`,
        branchNameOverride: `tc/${detail.group.id.replace(/^tcg_/, '')}/${alias}`,
        branchIntent: 'create-exact',
        baseBranch: detail.group.baseBranch
      })
      const workspaceTask = await api.updateTask({
        taskId: task.id,
        patch: {
          worktreeId: worktree.id,
          worktreePath: worktree.path,
          branchName: worktree.branch.replace(/^refs\/heads\//, '')
        }
      })
      if (!workspaceTask) {
        return
      }
      store.upsertTask(workspaceTask)

      const layers = await api.resolvePromptLayers({
        worktreePath: worktree.path,
        groupId: detail.group.id,
        profileId: profile?.id ?? null
      })
      const refContext = buildCrossAgentReferenceContext(referencedTasks, false)
      const taskBody = parsed.prompt || '请结合附带图片完成任务。'
      const directoryInstructions =
        '当前任务的工作目录是此 Worktree。可按任务需要读取宿主允许访问的其他目录。' +
        '如需在 Worktree 外创建、修改、移动或删除任何文件，先通过原生审批请求说明目标路径、操作和原因，等待总控面板中的用户批准。'
      const fullPrompt = [
        directoryInstructions,
        layers.composedSystemBlock,
        refContext,
        `[当前任务]\n${taskBody}`
      ]
        .filter(Boolean)
        .join('\n\n---\n')

      const sessionId = await createTaskConsoleSession({
        agent: underlyingAgent,
        worktreeId: worktree.id,
        model: profile?.defaultModel,
        effort: profile?.effort,
        profile,
        requestWriteApproval: true
      })
      const sessionTask = await api.updateTask({
        taskId: task.id,
        patch: { sessionId, surface: 'native-chat' }
      })
      if (!sessionTask) {
        return
      }
      store.upsertTask(sessionTask)
      await sendTaskConsoleTurn({
        sessionId,
        text: fullPrompt,
        attachments: params.attachments,
        model: profile?.defaultModel,
        effort: profile?.effort
      })
    } catch (error) {
      const updated = await api.updateTask({
        taskId: task.id,
        patch: {
          status: 'error',
          errorMessage: error instanceof Error ? error.message : String(error)
        }
      })
      if (updated) {
        store.upsertTask(updated)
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

    if (!targetTask.sessionId) {
      throw new Error(`@${targetTask.alias} 尚未绑定可用会话。`)
    }
    await sendTaskConsoleTurn({
      sessionId: targetTask.sessionId,
      text: finalFollowupText,
      attachments: params.attachments,
      model: targetTask.model,
      effort: targetTask.effort
    })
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
  await sendTaskConsoleTurn({
    sessionId: masterSessionId,
    text: parsed.prompt || '请查看图片并协助处理。',
    attachments: params.attachments
  })
}
