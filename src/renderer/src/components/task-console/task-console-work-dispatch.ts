import { agentSessionSendSubmission } from '../../../../shared/agent-session/agent-session-wire'
import { agentChatPermissionModes } from '../../../../shared/agent-launch/permissions/agent-chat-permission-support'
import {
  buildTaskConsoleCollaborationContext,
  matchPendingMailboxMessages,
  type TaskConsolePlannedSibling
} from '../../../../shared/task-console/task-console-mailbox'
import {
  resolveMaxCollaborationRounds,
  resolveProfileQuotaTier
} from '../../../../shared/task-console/task-console-quota'
import {
  allocateNextAgentAlias,
  buildCrossAgentReferenceContext,
  deriveTaskTitle,
  extractReferencedTaskAliases,
  isReadOnlyReferenceIntent
} from '../../../../shared/task-console/task-console-mention-parser'
import type {
  TaskConsoleAgentProfile,
  TaskConsoleAttachment,
  TaskConsoleGroup,
  TaskConsoleTask,
  UpdateTaskConsoleTaskPatch
} from '../../../../shared/task-console/task-console-types'
import { readTaskConsoleDecisions } from './task-console-decision-service'
import {
  markTaskConsoleMailboxDelivered,
  readTaskConsoleMailbox
} from './task-console-mailbox-service'
import { dispatchTaskConsoleReference } from './task-console-reference-session'
import {
  createTaskConsoleSession,
  readTaskConsoleHistory,
  sendTaskConsoleTurn
} from './task-console-session-runtime'
import { useTaskConsoleStore } from './task-console-store'
import { readTaskConsoleDispatchProfile } from './task-console-route-candidates'
import { worktreeBranch, worktreeForTask } from './task-console-worktree-dispatch'
import {
  decideTaskConsolePlannedSend,
  taskConsoleWorkOperationKey,
  TaskConsolePlannedSendBlocked
} from './task-console-planned-send'

type WorkDispatchInput = {
  groupId: string
  handle: string
  prompt: string
  attachments: TaskConsoleAttachment[]
  rawInput?: string
  taskMode?: 'work' | 'check'
  useSharedWorkspace?: boolean
  profileId?: string | null
  expectedProfileUpdatedAt?: number | null
  confirmedRoute?: { revision?: string }
  suggestion?: { dispatchKey: string; retryAttempt: number; expectedTaskId?: string }
  plan?: {
    rowId?: string
    dispatchKey: string
    profileId: string
    handoff: string
    plannedSiblings?: readonly TaskConsolePlannedSibling[]
    retryAttempt?: number
    routeRevision?: string
  }
}

export class TaskConsoleWorkPreflightFailed extends Error {}

const groupLaunches = new Map<string, Promise<TaskConsoleTask>>()

export async function sendWork(
  task: TaskConsoleTask,
  input: WorkDispatchInput,
  group: TaskConsoleGroup,
  profile: TaskConsoleAgentProfile | null,
  tasks: readonly TaskConsoleTask[],
  patch: (fields: UpdateTaskConsoleTaskPatch) => Promise<TaskConsoleTask>
): Promise<TaskConsoleTask> {
  const referencedAliases = extractReferencedTaskAliases(
    input.prompt,
    tasks.map((item) => item.alias)
  )
  const referenced = tasks.filter((item) => referencedAliases.includes(item.alias))
  if (task.taskKind === 'reference') {
    await dispatchTaskConsoleReference({
      task: { ...task, prompt: input.prompt },
      group,
      referencedTasks: referenced,
      profile: input.confirmedRoute ? await readTaskConsoleDispatchProfile(input) : profile,
      attachments: input.attachments,
      suggestionAttempt: input.suggestion?.retryAttempt
    })
    const fresh = await window.api.taskConsole.getGroupDetail({ groupId: group.id })
    return fresh?.tasks.find(({ id }) => id === task.id) ?? task
  }

  const reservation = input.plan ?? input.suggestion
  let current = task
  if (current.worktreeId === null || reservation) {
    if (input.useSharedWorkspace && !input.plan && !reservation && current.worktreeId === null) {
      if (!group.workspaceId || !group.repoPath) {
        throw new Error('项目原目录工作区不可用，无法以共享目录继续。')
      }
      current = await patch({
        worktreeId: group.workspaceId,
        worktreePath: group.repoPath,
        branchName: null
      })
    } else {
      const tree = await worktreeForTask(
        group,
        current,
        reservation?.dispatchKey,
        Boolean(input.plan),
        !input.suggestion?.expectedTaskId
      )
      if (current.worktreeId === null) {
        current = await patch({
          worktreeId: tree.id,
          worktreePath: tree.path,
          branchName: group.baseBranch ? worktreeBranch(tree.branch) : null
        })
      }
    }
  }
  const { worktreeId, worktreePath } = current
  if (!worktreeId || !worktreePath) {
    throw new Error('任务工作区记录不完整。')
  }
  let sessionId = current.sessionId
  if (!sessionId) {
    const freshProfile =
      reservation || input.profileId !== undefined || input.confirmedRoute
        ? await readTaskConsoleDispatchProfile(input)
        : profile
    const session = await createTaskConsoleSession({
      agent: task.agent,
      worktreeId,
      model: task.model ?? freshProfile?.defaultModel,
      effort: task.effort || freshProfile?.effort,
      profile: freshProfile,
      requestWriteApproval: true,
      ...(reservation ? { stableSessionKey: taskConsoleWorkOperationKey(task, 'create') } : {})
    })
    sessionId = session.sessionId
    current = await patch({ sessionId, effort: session.effort, surface: 'native-chat' })
  }
  if (reservation && current.sessionId === task.sessionId) {
    await readTaskConsoleDispatchProfile(input)
  }
  const send = reservation
    ? decideTaskConsolePlannedSend(
        await readTaskConsoleHistory(sessionId),
        task,
        reservation.retryAttempt ?? 1,
        { retryAcceptedFailure: !input.suggestion }
      )
    : null
  if (send?.kind === 'already-sent') {
    return current
  }
  const [layers, mailboxRead, decisionsRead] = await Promise.all([
    window.api.taskConsole.resolvePromptLayers({
      worktreePath,
      groupId: group.id,
      profileId: profile?.id ?? null
    }),
    readTaskConsoleMailbox(group.id).catch(() => ({
      state: { messages: [], contracts: [] },
      revision: 0
    })),
    readTaskConsoleDecisions(group.id).catch(() => ({
      ledger: { items: [] },
      revision: 0
    }))
  ])
  const storeState = useTaskConsoleStore.getState()
  const quota = resolveProfileQuotaTier(
    profile,
    storeState.routingConfig,
    storeState.ccSwitchEndpointGroups
  )
  const pendingMessages = matchPendingMailboxMessages(mailboxRead.state.messages, [
    current.alias,
    input.plan?.rowId
  ])
  const collaborationContext = buildTaskConsoleCollaborationContext({
    currentAlias: current.alias,
    currentPlanRowId: input.plan?.rowId ?? null,
    contracts: mailboxRead.state.contracts,
    decisions: decisionsRead.ledger.items,
    siblingTasks: tasks.filter((item) => !item.archived),
    plannedSiblings: input.plan?.plannedSiblings,
    pendingMessages,
    maxRounds: resolveMaxCollaborationRounds(quota.tier, storeState.routingConfig)
  })
  const directoryInstructions =
    '当前任务的工作目录是 Orca 分配的工作区目录。可按任务需要读取宿主允许访问的其他目录。' +
    '如需在工作目录外创建、修改、移动或删除任何文件，先通过原生审批请求说明目标路径、操作和原因，等待总控面板中的用户批准。'
  const text = [
    directoryInstructions,
    layers.composedSystemBlock,
    collaborationContext,
    input.plan?.handoff,
    buildCrossAgentReferenceContext(referenced, false),
    `[当前任务]\n${input.prompt || '请结合附带图片完成任务。'}`
  ]
    .filter(Boolean)
    .join('\n\n---\n')
  if (current.status === 'error') {
    current = await patch({ status: 'running', errorMessage: null })
  }
  const result = await sendTaskConsoleTurn({
    sessionId,
    agent: task.agent,
    text,
    attachments: input.attachments,
    ...(!reservation && task.model ? { model: task.model } : {}),
    ...(send?.kind === 'send' ? { stableSendKey: send.key } : {})
  })
  const submission = agentSessionSendSubmission(result)
  if (reservation && submission?.dispatchState === 'unknown') {
    throw new TaskConsolePlannedSendBlocked(
      submission.reason || '任务发送结果未确认，不会自动重发。'
    )
  }
  if (submission?.dispatchState === 'rejected' || submission?.dispatchState === 'unknown') {
    throw new Error(submission.reason || '无法确认任务已被 Agent 接收。')
  }
  if (pendingMessages.length > 0) {
    await markTaskConsoleMailboxDelivered(
      group.id,
      pendingMessages.map((msg) => msg.id),
      current.alias
    ).catch(() => {})
  }
  return current
}

async function launchWork(input: WorkDispatchInput): Promise<TaskConsoleTask> {
  const api = window.api.taskConsole
  const store = useTaskConsoleStore.getState()
  const { group, tasks, profile, agent } = await (async () => {
    const [detail, profile] = await Promise.all([
      api.getGroupDetail({ groupId: input.groupId }),
      readTaskConsoleDispatchProfile(input)
    ])
    if (!detail) {
      throw new Error('任务集合体已不存在。')
    }
    const agent = profile?.baseAgent ?? input.handle
    if (!agentChatPermissionModes(agent)?.modes.includes('ask')) {
      throw new Error(`@${input.handle} 不支持任务所需的人工审批，已停止派发。`)
    }

    return { group: detail.group, tasks: detail.tasks, profile, agent }
  })().catch((error: unknown) => {
    throw new TaskConsoleWorkPreflightFailed(error instanceof Error ? error.message : String(error))
  })
  const reservation = input.plan ?? input.suggestion
  if (input.suggestion?.expectedTaskId) {
    const prior = await api.findPlannedTask({
      groupId: group.id,
      dispatchKey: input.suggestion.dispatchKey
    })
    if (!prior || prior.id !== input.suggestion.expectedTaskId || prior.archived) {
      throw new Error('原任务无法核对或已归档，不会为同一建议重新创建任务。')
    }
  }
  const aliases = tasks.map(({ alias }) => alias)
  const alias = allocateNextAgentAlias(input.handle, aliases)
  const referenceAliases = extractReferencedTaskAliases(input.prompt, aliases)
  const taskKind =
    !input.plan &&
    (input.taskMode === 'check' || isReadOnlyReferenceIntent(input.prompt, referenceAliases))
      ? 'reference'
      : 'work'
  const task = await api.createTask({
    groupId: group.id,
    alias,
    agent,
    profileId: profile?.id ?? null,
    model: profile?.defaultModel ?? null,
    effort: profile?.effort ?? '',
    title: deriveTaskTitle(alias, input.prompt || '图片任务'),
    prompt: input.prompt,
    tabId: `tc_tab_${group.id}_${alias}`,
    plannedAliasHandle: input.handle,
    taskKind,
    ...(reservation ? { dispatchKey: reservation.dispatchKey } : {})
  })
  if (reservation && task.archived) {
    throw new Error('该建议或编排任务已归档，不会重新派发。')
  }
  store.upsertTask(task)

  const patch = async (fields: UpdateTaskConsoleTaskPatch): Promise<TaskConsoleTask> => {
    const next = await api.updateTask({ taskId: task.id, patch: fields })
    if (!next) {
      throw new Error('任务已不存在。')
    }
    store.upsertTask(next)
    return next
  }

  try {
    const message = await api.appendMessage({
      groupId: group.id,
      senderKind: 'user',
      senderAlias: 'user',
      targetAlias: task.alias,
      activityKind: 'dispatch',
      content: input.rawInput?.trim() || `@${task.alias} ${input.prompt || '[图片]'}`,
      attachments: input.attachments,
      taskId: task.id,
      ...(reservation
        ? {
            source: {
              sessionId: 'task-console-plan-dispatch',
              itemId: task.id,
              observedAt: task.createdAt
            }
          }
        : {})
    })
    store.appendMessageLocal(message)
    return await sendWork(task, input, group, profile, tasks, patch)
  } catch (error) {
    if (error instanceof TaskConsolePlannedSendBlocked) {
      throw error
    }
    await patch({
      status: 'error',
      errorMessage: error instanceof Error ? error.message : String(error)
    })
    throw error
  }
}

export function dispatchTaskConsoleWork(input: WorkDispatchInput): Promise<TaskConsoleTask> {
  const previous = groupLaunches.get(input.groupId)
  // Serializing creation keeps manual and plan alias allocations in the same lane.
  const next = (previous ? previous.catch(() => undefined) : Promise.resolve()).then(() =>
    launchWork(input)
  )
  groupLaunches.set(input.groupId, next)
  const release = (): void => {
    if (groupLaunches.get(input.groupId) === next) {
      groupLaunches.delete(input.groupId)
    }
  }
  void next.then(release, release)
  return next
}
