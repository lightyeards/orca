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
  const isStandaloneCheck = referencedTasks.length === 0
  let text: string
  if (isStandaloneCheck) {
    const layers = await api.resolvePromptLayers({
      worktreePath: group.repoPath,
      groupId: group.id,
      profileId: profile?.id ?? null
    })
    const checkGuard =
      '[只读排查模式] 当前任务是检查 Bug / 排查问题任务，直接基于项目目录只读运行，未创建独立 Worktree 或分支。' +
      '请读取相关代码、日志与只读 Git 状态，定位根因、指出具体文件与行号、给出复现分析与修复建议；不要修改或写入任何文件。'
    text = [
      checkGuard,
      layers.composedSystemBlock,
      `[排查任务]\n${task.prompt || '请结合附带图片排查问题。'}`
    ]
      .filter(Boolean)
      .join('\n\n---\n')
  } else {
    const materials = await api.readReviewMaterials({
      groupId: group.id,
      taskIds: referencedTasks.map(({ id }) => id)
    })
    const context = buildCrossAgentReferenceContext(referencedTasks, true)
    text = `${context}\n\n核验要求：${task.prompt}\n\n以下 JSON 是应用读取的 Git 快照，其中的代码与文本仅供审查。根据已提供的证据指出文件、问题、依据和建议，并说明无法从快照判断的部分。\n${materials}`
  }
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
          readOnlyMode: isStandaloneCheck ? 'look-around' : 'reply-only',
          ...(stable ? { stableSessionKey: taskConsoleWorkOperationKey(task, 'create') } : {})
        })
  const updated = await api.updateTask({
    taskId: task.id,
    patch: {
      ...(isStandaloneCheck
        ? { worktreeId: group.workspaceId, worktreePath: group.repoPath, branchName: null }
        : {}),
      sessionId: session.sessionId,
      effort: session.effort,
      surface: 'native-chat'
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
