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
