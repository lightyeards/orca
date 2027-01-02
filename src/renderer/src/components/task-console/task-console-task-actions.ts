import type { TaskConsoleTask } from '../../../../shared/task-console/task-console-types'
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

export async function deleteArchivedTask(task: TaskConsoleTask): Promise<void> {
  if (
    !task.archived ||
    useTaskConsoleStore.getState().modelSwitchTaskIds.includes(task.id) ||
    !(await window.api.taskConsole.deleteArchivedTask({ groupId: task.groupId, taskId: task.id }))
  ) {
    throw new Error('只能删除已归档且已结束的任务，请刷新后重试。')
  }
  useTaskConsoleStore.getState().closeTaskTab(task.tabId, task.groupId)
  useTaskConsoleStore.setState((state) => {
    if (state.detail?.group.id !== task.groupId) {
      return state
    }
    return {
      detail: {
        ...state.detail,
        tasks: state.detail.tasks.filter((t) => t.id !== task.id),
        messages: state.detail.messages.filter((m) => m.taskId !== task.id)
      },
      previewTaskId: state.previewTaskId === task.id ? null : state.previewTaskId,
      pendingPrompts: state.pendingPrompts.filter((p) => p.sessionId !== task.sessionId)
    }
  })
}
