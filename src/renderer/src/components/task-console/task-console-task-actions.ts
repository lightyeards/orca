import { callStructuredAgentSession } from '@/runtime/native-chat/requests/structured-agent-session-call'
import { buildGroupMergePrompt } from '../../../../shared/task-console/task-console-merge-prompt'
import type {
  TaskConsoleEffortLevel,
  TaskConsoleTask
} from '../../../../shared/task-console/task-console-types'
import {
  LOCAL_RUNTIME_TARGET,
  createStructuredSessionSafe,
  ensureMasterSession,
  sendTurnToSessionSafe
} from './task-console-session-runtime'
import { useTaskConsoleStore } from './task-console-store'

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
    ? (store.profiles.find((p) => p.id === params.task.profileId) ?? null)
    : null
  const nextProfile = params.profileId
    ? (store.profiles.find((p) => p.id === params.profileId) ?? null)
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
