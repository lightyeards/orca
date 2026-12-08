import { buildGroupMergePrompt } from '../../../../shared/task-console/task-console-merge-prompt'
import type {
  TaskConsoleEffortLevel,
  TaskConsoleTask
} from '../../../../shared/task-console/task-console-types'
import {
  createTaskConsoleSession,
  ensureMasterSession,
  mutateTaskConsoleSession,
  sendTaskConsoleTurn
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

  const nextProfile = params.profileId
    ? (store.profiles.find((p) => p.id === params.profileId) ?? null)
    : null

  const { task } = params
  if (task.taskKind === 'reference' || !task.worktreeId || !task.sessionId) {
    throw new Error('任务尚未绑定可切换模型的会话。')
  }
  const model = params.model || nextProfile?.defaultModel || null
  const nextAgent = nextProfile?.baseAgent ?? task.agent
  const handoff = params.profileId !== task.profileId
  let nextSessionId = task.sessionId

  if (handoff) {
    if (task.status === 'running' || task.status === 'waiting_input') {
      throw new Error('请等当前回合结束后再切换预设。')
    }
    nextSessionId = await createTaskConsoleSession({
      agent: nextAgent,
      worktreeId: task.worktreeId,
      model,
      effort: params.effort,
      profile: nextProfile,
      requestWriteApproval: true
    })
    const layers = await api.resolvePromptLayers({
      worktreePath: task.worktreePath,
      groupId: task.groupId,
      profileId: params.profileId
    })
    const text = [
      '可读取宿主允许访问的其他目录。若需写入当前 Worktree 以外的路径，请发出原生审批并等待总控面板中的用户确认。',
      layers.composedSystemBlock,
      `你已接手 @${task.alias}。请查看当前 worktree 的改动并继续原任务。\n${task.prompt}`,
      task.lastSummary ? `上一会话的结论\n${task.lastSummary}` : ''
    ]
      .filter(Boolean)
      .join('\n\n')
    await sendTaskConsoleTurn({ sessionId: nextSessionId, text, attachments: [] })
  } else {
    if (model !== task.model) {
      await mutateTaskConsoleSession(task.sessionId, 'agentSession.setOption', {
        key: 'model',
        value: model ?? ''
      })
    }
    if (params.effort !== task.effort) {
      await mutateTaskConsoleSession(task.sessionId, 'agentSession.setOption', {
        key: 'effort',
        value: params.effort
      })
    }
  }

  const updated = await api.updateTask({
    taskId: params.task.id,
    patch: {
      profileId: params.profileId,
      agent: nextAgent,
      model,
      effort: params.effort,
      sessionId: nextSessionId,
      ...(handoff ? { status: 'running', errorMessage: null } : {})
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
    content: `@${task.alias} 已切换模型为 ${model || '默认模型'}（档位：${params.effort}${handoff ? '，已在原 Worktree 启动接力会话' : '，保留原会话上下文'}）。`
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
  try {
    await mergeGroupWorktrees(params)
  } catch (error) {
    useTaskConsoleStore.getState().setError(error instanceof Error ? error.message : String(error))
  }
}

async function mergeGroupWorktrees(params: {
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
  const masterSessionId = await ensureMasterSession(detail.group, store.profiles)
  await sendTaskConsoleTurn({
    sessionId: masterSessionId,
    text: mergePrompt,
    attachments: []
  })
  const sysMsg = await api.appendMessage({
    groupId: params.groupId,
    senderKind: 'system',
    senderAlias: 'system',
    targetAlias: 'master',
    content: `已发起一键合并（目标分支：${mergePlan.targetBranch}，共 ${mergePlan.branchesToMerge.length} 个子分支），交由主控模型 ${detail.group.masterAgent} 执行；若遇冲突将弹出提问卡片征求你的意见。`
  })
  store.appendMessageLocal(sysMsg)
}
