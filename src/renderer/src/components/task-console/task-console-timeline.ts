import { parseTaskConsoleInput } from '../../../../shared/task-console/task-console-mention-parser'
import type {
  TaskConsoleActivityKind,
  TaskConsoleMessage,
  TaskConsoleTask
} from '../../../../shared/task-console/task-console-types'

export type TaskConsoleTimelineEntry = {
  message: TaskConsoleMessage
  task: TaskConsoleTask | undefined
  kind: TaskConsoleActivityKind | 'task-event' | 'chat'
}

export function taskConsoleTimelineEntries(
  messages: readonly TaskConsoleMessage[],
  tasks: readonly TaskConsoleTask[]
): TaskConsoleTimelineEntry[] {
  const byId = new Map(tasks.map((task) => [task.id, task]))
  // Older rows stored only the link. The first linked user message was the dispatch.
  const dispatched = new Set<string>()
  return messages.map((message) => {
    const { taskId, senderKind, targetAlias, activityKind } = message
    const task = taskId ? byId.get(taskId) : undefined
    const targetsTask = targetAlias !== null && targetAlias !== 'master'
    let kind: TaskConsoleTimelineEntry['kind'] = activityKind ?? 'chat'
    if (senderKind === 'user' && taskId) {
      kind = activityKind ?? (dispatched.has(taskId) ? 'followup' : 'dispatch')
      dispatched.add(taskId)
    } else if (!activityKind && senderKind === 'user' && targetsTask) {
      kind = 'followup'
    } else if (!activityKind && (taskId || targetsTask || senderKind === 'agent')) {
      kind = 'task-event'
    } else if (
      !activityKind &&
      senderKind === 'user' &&
      message.content.trimStart().startsWith('@')
    ) {
      const parsed = parseTaskConsoleInput(message.content, [])
      if (parsed.kind === 'route_suggest' || parsed.kind === 'route_auto') {
        kind = 'routing'
      }
    }
    return { message, task, kind }
  })
}
