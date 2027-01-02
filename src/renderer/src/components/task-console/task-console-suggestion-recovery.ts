import {
  decideTaskConsolePlannedSend,
  taskConsoleWorkOperationKey
} from './task-console-planned-send'
import { readTaskConsoleHistory } from './task-console-session-runtime'

import type { TaskConsoleSuggestionCard } from './task-console-suggestion-records'
import {
  nextSuggestionVersion,
  readSuggestionVersion,
  writeSuggestionVersion
} from './task-console-suggestion-storage'

export const taskConsoleSuggestionKey = (cardId: string): string => `suggestion:${cardId}`

type SuggestionRecovery =
  | { kind: 'already-sent'; taskAlias: string }
  | { kind: 'editable' }
  | { kind: 'retry-bound'; taskAlias: string; taskId: string }
  | { kind: 'locked'; taskAlias?: string }

export async function inspectSuggestionFailure(
  groupId: string,
  dispatchKey: string,
  attempt: number,
  failedBeforeReservation: boolean
): Promise<SuggestionRecovery> {
  let taskAlias: string | undefined
  try {
    const task = await window.api.taskConsole.findPlannedTask({ groupId, dispatchKey })
    if (!task) {
      return { kind: failedBeforeReservation ? 'editable' : 'locked' }
    }
    taskAlias = task.alias
    if (task.archived) {
      return { kind: 'locked', taskAlias }
    }
    if (!task.sessionId) {
      return { kind: 'retry-bound', taskAlias, taskId: task.id }
    }
    const history = await readTaskConsoleHistory(task.sessionId)
    const next = decideTaskConsolePlannedSend(history, task, attempt + 1, {
      retryAcceptedFailure: false
    })
    return next.kind === 'already-sent'
      ? { kind: 'already-sent', taskAlias }
      : { kind: 'retry-bound', taskAlias, taskId: task.id }
  } catch {
    // A failed lookup is not evidence that no previous task exists.
    return { kind: 'locked', taskAlias }
  }
}

export async function reconcileTaskConsoleSuggestion(
  card: TaskConsoleSuggestionCard
): Promise<boolean> {
  const { card: current } = await readSuggestionVersion(card.groupId, card.id)
  const attempt = current.launch?.attempt
  if (
    !attempt ||
    current.nonce !== card.nonce ||
    (current.status !== 'dispatched' &&
      current.status !== 'dispatching' &&
      !(current.status === 'failed' && current.launch?.recovery === 'locked'))
  ) {
    return false
  }
  const dispatchKey = taskConsoleSuggestionKey(current.id)
  const task = await window.api.taskConsole.findPlannedTask({
    groupId: current.groupId,
    dispatchKey
  })
  if (!task?.sessionId || task.archived) {
    return false
  }
  const history = await readTaskConsoleHistory(task.sessionId)
  const submissions = new Map(history.submissions.map((row) => [row.clientMessageId, row]))
  let previous
  for (let index = attempt; index >= 1 && attempt - index < 100; index--) {
    const key = taskConsoleWorkOperationKey(task, `send:${index}`)
    previous = submissions.get(key)
    if (previous || history.queuedMessages?.some(({ messageId }) => messageId === key)) {
      break
    }
  }
  if (previous?.dispatchState === 'accepted' && current.status !== 'dispatched') {
    await writeSuggestionVersion(
      current.groupId,
      {
        ...nextSuggestionVersion(current),
        status: 'dispatched',
        taskAlias: task.alias,
        error: undefined
      },
      current.attachments
    )
    return true
  }
  if (previous?.dispatchState !== 'rejected') {
    return false
  }
  const ready = decideTaskConsolePlannedSend(history, task, attempt + 1, {
    retryAcceptedFailure: false
  })
  if (ready.kind !== 'send') {
    return false
  }
  await writeSuggestionVersion(
    current.groupId,
    {
      ...nextSuggestionVersion(current),
      status: 'failed',
      taskAlias: task.alias,
      error: previous.reason ?? undefined,
      launch: { attempt, taskId: task.id, recovery: 'retry-bound' }
    },
    current.attachments
  )
  return true
}
