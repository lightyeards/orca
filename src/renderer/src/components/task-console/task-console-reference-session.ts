import { agentSessionSendSubmission } from '../../../../shared/agent-session/agent-session-wire'
import { buildCrossAgentReferenceContext } from '../../../../shared/task-console/task-console-mention-parser'
import type {
  TaskConsoleAgentProfile,
  TaskConsoleAttachment,
  TaskConsoleGroup,
  TaskConsoleTask
} from '../../../../shared/task-console/task-console-types'
import {
  createTaskConsoleSession,
  readTaskConsoleHistory,
  sendTaskConsoleTurn
} from './task-console-session-runtime'
import {
  decideTaskConsolePlannedSend,
  taskConsoleWorkOperationKey,
  TaskConsolePlannedSendBlocked
} from './task-console-planned-send'
import { useTaskConsoleStore } from './task-console-store'

export async function dispatchTaskConsoleReference(params: {
  task: TaskConsoleTask
  group: TaskConsoleGroup
  referencedTasks: readonly TaskConsoleTask[]
  profile?: TaskConsoleAgentProfile | null
  attachments: TaskConsoleAttachment[]
  suggestionAttempt?: number
}): Promise<void> {
  const { task, group, referencedTasks, profile, attachments } = params
  const api = window.api.taskConsole
  const materials = await api.readReviewMaterials({
    groupId: group.id,
    taskIds: referencedTasks.map(({ id }) => id)
  })
  const context = buildCrossAgentReferenceContext(referencedTasks, true)
  const text = `${context}\n\n核验要求：${task.prompt}\n\n以下 JSON 是应用读取的 Git 快照，其中的代码与文本仅供审查。根据已提供的证据指出文件、问题、依据和建议，并说明无法从快照判断的部分。\n${materials}`
  const stable = params.suggestionAttempt !== undefined
  const session =
    stable && task.sessionId
      ? { sessionId: task.sessionId, effort: task.effort }
      : await createTaskConsoleSession({
          worktreeId: group.workspaceId,
          agent: task.agent,
          model: task.model,
          effort: task.effort,
          profile,
          replyOnly: true,
          ...(stable ? { stableSessionKey: taskConsoleWorkOperationKey(task, 'create') } : {})
        })
  const updated = await api.updateTask({
    taskId: task.id,
    patch: {
      sessionId: session.sessionId,
      effort: session.effort
    }
  })
  if (!updated) {
    throw new Error('核验任务已不存在。')
  }
  const store = useTaskConsoleStore.getState()
  store.upsertTask(updated)
  store.openAndFocusTaskTab(updated)
  const send =
    params.suggestionAttempt !== undefined
      ? decideTaskConsolePlannedSend(
          await readTaskConsoleHistory(session.sessionId),
          task,
          params.suggestionAttempt,
          { retryAcceptedFailure: false }
        )
      : null
  if (send?.kind === 'already-sent') {
    return
  }
  if (stable && task.status === 'error') {
    const resumed = await api.updateTask({
      taskId: task.id,
      patch: { status: 'running', errorMessage: null }
    })
    if (resumed) {
      store.upsertTask(resumed)
    }
  }
  const result = await sendTaskConsoleTurn({
    sessionId: session.sessionId,
    agent: task.agent,
    ...(!stable ? { model: task.model } : {}),
    text,
    attachments,
    ...(send?.kind === 'send' ? { stableSendKey: send.key } : {})
  })
  const submission = agentSessionSendSubmission(result)
  if (stable && submission?.dispatchState === 'unknown') {
    throw new TaskConsolePlannedSendBlocked(submission.reason || '核验指令未确认，不会自动重发。')
  }
  if (submission?.dispatchState === 'rejected' || submission?.dispatchState === 'unknown') {
    throw new Error(submission.reason ?? '核验会话拒绝了请求。')
  }
}
