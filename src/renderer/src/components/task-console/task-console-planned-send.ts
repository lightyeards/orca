import type { AgentSessionHistoryPage } from '../../../../shared/agent-session/agent-session-wire'
import { agentJournalSubmissionKey } from '../../../../shared/agent-session/journal/agent-session-journal-item-key'
import { readAgentJournalTurnOutcome } from '../../../../shared/agent-session/lifecycle/records/agent-session-turn-record'
import type { TaskConsoleTask } from '../../../../shared/task-console/task-console-types'
import { stableHex } from './task-console-worktree-dispatch'

type TaskIdentity = Pick<TaskConsoleTask, 'id' | 'groupId' | 'createdAt'>
type SendHistory = Pick<
  AgentSessionHistoryPage,
  'working' | 'actionablePromptIds' | 'latestTurn' | 'queuedMessages' | 'submissions' | 'hasOlder'
>

export function taskConsoleWorkOperationKey(task: TaskIdentity, purpose: string): string {
  const identity = stableHex(JSON.stringify([task.groupId, task.id, purpose])).slice(0, 32)
  return `${task.createdAt}-${identity}`
}

export class TaskConsolePlannedSendBlocked extends Error {}

export function decideTaskConsolePlannedSend(
  history: SendHistory,
  task: TaskIdentity,
  attempt: number,
  options: { retryAcceptedFailure?: boolean } = {}
): { kind: 'already-sent' } | { kind: 'send'; key: string } {
  if (!Number.isSafeInteger(attempt) || attempt < 1 || attempt > 100) {
    throw new TaskConsolePlannedSendBlocked('无效的计划派发重试次数。')
  }
  const canOpenTurn = !(
    history.working ||
    history.actionablePromptIds?.length ||
    history.latestTurn?.turn.state === 'running' ||
    history.queuedMessages?.length ||
    history.submissions.some(
      ({ dispatchState }) => dispatchState === 'pending' || dispatchState === 'unknown'
    )
  )
  const byId = new Map(history.submissions.map((row) => [row.clientMessageId, row]))
  let knownWork = false
  const latest = history.latestTurn
  for (let index = 1; index <= attempt; index++) {
    const key = taskConsoleWorkOperationKey(task, `send:${index}`)
    const current = byId.get(key)
    const queued = history.queuedMessages?.find(({ messageId }) => messageId === key)
    if (queued?.state === 'waiting') {
      if (index === attempt || options.retryAcceptedFailure === false) {
        return { kind: 'already-sent' }
      }
      throw new TaskConsolePlannedSendBlocked('前次指令仍在队列中，不能启动重试。')
    }
    if (queued?.state === 'returned') {
      throw new TaskConsolePlannedSendBlocked('前次指令已退回队列，请先在原任务会话处理。')
    }
    if (current?.dispatchState === 'accepted') {
      if (index === attempt || options.retryAcceptedFailure === false) {
        return { kind: 'already-sent' }
      }
      const terminal = latest?.turn
      const attributable =
        terminal?.userItemId === agentJournalSubmissionKey(key) ||
        (!!terminal && terminal.userItemId === current.providerItemId) ||
        (!!latest && latest.itemId === current.answeredInTurn?.turnItemId)
      const outcome = terminal ? readAgentJournalTurnOutcome(terminal) : null
      if (attributable && (outcome === 'failure' || outcome === 'cancellation')) {
        knownWork = true
        continue
      }
      // If newer attempts already exist, they passed this gate before the latest turn moved on.
      const nextKey = taskConsoleWorkOperationKey(task, `send:${index + 1}`)
      if (
        byId.has(nextKey) ||
        history.queuedMessages?.some(({ messageId }) => messageId === nextKey)
      ) {
        knownWork = true
        continue
      }
      // A retry number may also be bumped after a pre-admission failure. Reconcile the earlier
      // accepted submission without opening a turn unless its failure/cancellation is proven.
      throw new TaskConsolePlannedSendBlocked(
        '前次指令已送达，但没有找到对应的失败或取消记录，不会自动重发。'
      )
    }
    if (current?.dispatchState === 'rejected') {
      if (index === attempt) {
        throw new TaskConsolePlannedSendBlocked(current.reason || 'Agent 拒绝了该次计划指令。')
      }
      knownWork = true
      continue
    }
    if (
      current ||
      !canOpenTurn ||
      history.hasOlder ||
      (!knownWork && (latest || history.submissions.length > 0))
    ) {
      throw new TaskConsolePlannedSendBlocked(
        '无法确认首次指令是否已送达，请先在原任务会话中核对，不会自动重发。'
      )
    }
    return { kind: 'send', key }
  }
  throw new TaskConsolePlannedSendBlocked('无法安全重试该条计划。')
}
