import { buildGroupMergePrompt } from '../../../../shared/task-console/task-console-merge-prompt'
import type { TaskConsoleTask } from '../../../../shared/task-console/task-console-types'
import { ensureMasterSession, sendTaskConsoleTurn } from './task-console-session-runtime'
import { useTaskConsoleStore } from './task-console-store'

export async function setTaskConsoleTaskArchived(
  task: TaskConsoleTask,
  archived: boolean
): Promise<boolean> {
  const saved = await window.api?.taskConsole?.setTaskArchived({
    groupId: task.groupId,
    taskId: task.id,
    archived
  })
  if (!saved) {
    return false
  }
  useTaskConsoleStore.setState((state) => {
    const detail = state.detail
    if (detail?.group.id !== task.groupId) {
      return state
    }
    return {
      detail: {
        ...detail,
        tasks: detail.tasks.map((item) => (item.id === task.id ? { ...item, archived } : item))
      },
      previewTaskId: archived && state.previewTaskId === task.id ? null : state.previewTaskId
    }
  })
  if (archived) {
    useTaskConsoleStore.getState().closeTaskTab(task.tabId, task.groupId)
  }
  return true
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
