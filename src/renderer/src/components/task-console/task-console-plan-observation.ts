import {
  taskConsolePlanDispatchKey,
  type TaskConsolePlan,
  type TaskConsolePlanEvent,
  type TaskConsolePlanRecord
} from '../../../../shared/task-console/task-console-plan'
import type { TaskConsoleTask } from '../../../../shared/task-console/task-console-types'
import { latestStructuredAgentSessionTurn } from '../../../../shared/agent-session/view/structured-agent-session-live-turn'
import { readAgentJournalTurnOutcome } from '../../../../shared/agent-session/lifecycle/records/agent-session-turn-record'
import { decideTaskConsolePlannedSend } from './task-console-planned-send'
import { readTaskConsoleHistory } from './task-console-session-runtime'

export async function findTaskConsolePlanTask(
  groupId: string,
  planId: string,
  rowId: string
): Promise<TaskConsoleTask | null> {
  return window.api.taskConsole.findPlannedTask({
    groupId,
    dispatchKey: taskConsolePlanDispatchKey(planId, rowId)
  })
}

export async function observeTaskConsolePlanLaunch(
  groupId: string,
  plan: TaskConsolePlan,
  rowId: string
): Promise<TaskConsolePlanEvent> {
  const record = plan.records[rowId]
  const task = await findTaskConsolePlanTask(groupId, plan.id, rowId)
  if (task?.sessionId && task.status !== 'error') {
    const page = await readTaskConsoleHistory(task.sessionId)
    try {
      if (decideTaskConsolePlannedSend(page, task, record.attempt).kind === 'already-sent') {
        return { type: 'running', taskId: task.id }
      }
    } catch (error) {
      throw new Error(
        `已找到任务 @${task.alias}，但暂不能确认该次派发：${error instanceof Error ? error.message : String(error)}`
      )
    }
  }
  return {
    type: 'failed',
    taskId: task?.id,
    error: task?.errorMessage ?? '上次启动中断；可单独重试。重试会先核对已有 Worktree 和会话。'
  }
}

export async function observeTaskConsolePlanCompletion(
  task: TaskConsoleTask,
  attempt: number,
  verifier?: TaskConsolePlanRecord['verifier']
): Promise<TaskConsolePlanEvent | null> {
  if (!task.sessionId || (task.status !== 'completed' && task.status !== 'error')) {
    return null
  }
  const page = await readTaskConsoleHistory(task.sessionId)
  if (page.working || page.actionablePromptIds?.length || page.queuedMessages?.length) {
    return null
  }
  const latest = page.latestTurn ?? latestStructuredAgentSessionTurn(page.items)
  if (!latest || latest.turn.state === 'running') {
    return null
  }
  const outcome = readAgentJournalTurnOutcome(latest.turn)
  if (verifier?.status === 'rejected' && verifier.fixSendKey) {
    const fixSubmission = page.submissions.find(
      (submission) => submission.clientMessageId === verifier.fixSendKey
    )
    const turnAdvanced =
      Boolean(fixSubmission?.answeredInTurn?.turnItemId) ||
      (verifier.baselineTurnId !== undefined && latest.itemId !== verifier.baselineTurnId)
    if (!turnAdvanced) {
      return null
    }
    if (outcome === 'success' && task.status === 'completed') {
      return { type: 'settled', taskId: task.id }
    }
    if (
      task.status === 'error' &&
      (outcome === 'failure' ||
        outcome === 'cancellation' ||
        latest.turn.state === 'interrupted' ||
        latest.turn.state === 'unverifiable')
    ) {
      return {
        type: 'failed',
        taskId: task.id,
        error: task.errorMessage ?? '验证打回修复的会话未成功完成。'
      }
    }
    return null
  }
  let knownDelivery = false
  try {
    knownDelivery = decideTaskConsolePlannedSend(page, task, attempt).kind === 'already-sent'
  } catch {
    // A manual model handoff uses a different journal; trust only its confirmed settled outcome.
    knownDelivery =
      !!task.tokenHistory?.previousSessionIds?.length &&
      !page.submissions.some(
        ({ dispatchState }) => dispatchState === 'pending' || dispatchState === 'unknown'
      )
  }
  if (!knownDelivery) {
    return null
  }
  if (outcome === 'success' && task.status === 'completed') {
    return { type: 'settled', taskId: task.id }
  }
  if (
    task.status === 'error' &&
    (outcome === 'failure' ||
      outcome === 'cancellation' ||
      latest.turn.state === 'interrupted' ||
      latest.turn.state === 'unverifiable')
  ) {
    return { type: 'failed', taskId: task.id, error: task.errorMessage ?? '任务会话未成功完成。' }
  }
  return null
}
