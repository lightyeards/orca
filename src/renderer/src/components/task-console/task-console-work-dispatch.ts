import { agentSessionSendSubmission } from '../../../../shared/agent-session/agent-session-wire'
import { agentChatPermissionModes } from '../../../../shared/agent-launch/permissions/agent-chat-permission-support'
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
import { dispatchTaskConsoleReference } from './task-console-reference-session'
import {
  createTaskConsoleSession,
  readTaskConsoleHistory,
  resolveProfileByHandle,
  sendTaskConsoleTurn
} from './task-console-session-runtime'
import { useTaskConsoleStore } from './task-console-store'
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
  profileId?: string | null
  expectedProfileUpdatedAt?: number | null
  plan?: {
    dispatchKey: string
    profileId: string
    handoff: string
    retryAttempt?: number
    routeRevision?: string
  }
}

const groupLaunches = new Map<string, Promise<TaskConsoleTask>>()

function verifyRequestedProfile(
  input: WorkDispatchInput,
  profile: TaskConsoleAgentProfile | null
): void {
  const confirmed = input.plan?.profileId ?? input.profileId
  if (
    (confirmed !== undefined && confirmed !== (profile?.id ?? null)) ||
    (input.expectedProfileUpdatedAt !== undefined &&
      input.expectedProfileUpdatedAt !== (profile?.updatedAt ?? null)) ||
    (input.plan && input.plan.routeRevision !== profile?.planRouteRevision)
  ) {
    throw new Error(`@${input.handle} 的预设已变化，请重新核对后确认。`)
  }
}

async function readDispatchProfile(
  input: WorkDispatchInput
): Promise<TaskConsoleAgentProfile | null> {
  const api = window.api.taskConsole
  const profiles = input.plan ? await api.listPlanProfiles() : await api.listProfiles()
  const profile = resolveProfileByHandle(input.handle, profiles)
  verifyRequestedProfile(input, profile)
  return profile
}

async function sendWork(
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
      task,
      group,
      referencedTasks: referenced,
      profile,
      attachments: input.attachments
    })
    const fresh = await window.api.taskConsole.getGroupDetail({ groupId: group.id })
    return fresh?.tasks.find(({ id }) => id === task.id) ?? task
  }

  let current = task
  if (current.worktreeId === null || input.plan) {
    const tree = await worktreeForTask(group, current, input.plan?.dispatchKey)
    if (current.worktreeId === null) {
      current = await patch({
        worktreeId: tree.id,
        worktreePath: tree.path,
        branchName: group.baseBranch ? worktreeBranch(tree.branch) : null
      })
    }
  }
  const { worktreeId, worktreePath } = current
  if (!worktreeId || !worktreePath) {
    throw new Error('任务工作区记录不完整。')
  }
  let sessionId = current.sessionId
  if (!sessionId) {
    const freshProfile =
      input.plan || input.profileId !== undefined ? await readDispatchProfile(input) : profile
    const session = await createTaskConsoleSession({
      agent: task.agent,
      worktreeId,
      model: freshProfile?.defaultModel,
      effort: freshProfile?.effort,
      profile: freshProfile,
      requestWriteApproval: true,
      ...(input.plan ? { stableSessionKey: taskConsoleWorkOperationKey(task, 'create') } : {})
    })
    sessionId = session.sessionId
    current = await patch({ sessionId, effort: session.effort, surface: 'native-chat' })
  }
  const send = input.plan
    ? decideTaskConsolePlannedSend(
        await readTaskConsoleHistory(sessionId),
        task,
        input.plan.retryAttempt ?? 1
      )
    : null
  if (send?.kind === 'already-sent') {
    return current
  }
  const layers = await window.api.taskConsole.resolvePromptLayers({
    worktreePath,
    groupId: group.id,
    profileId: profile?.id ?? null
  })
  const directoryInstructions =
    '当前任务的工作目录是 Orca 分配的工作区目录。可按任务需要读取宿主允许访问的其他目录。' +
    '如需在工作目录外创建、修改、移动或删除任何文件，先通过原生审批请求说明目标路径、操作和原因，等待总控面板中的用户批准。'
  const text = [
    directoryInstructions,
    layers.composedSystemBlock,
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
    ...(!input.plan && profile?.defaultModel ? { model: profile.defaultModel } : {}),
    ...(send?.kind === 'send' ? { stableSendKey: send.key } : {})
  })
  const submission = agentSessionSendSubmission(result)
  if (submission?.dispatchState === 'rejected' || submission?.dispatchState === 'unknown') {
    throw new Error(submission.reason || '无法确认任务已被 Agent 接收。')
  }
  return current
}

async function launchWork(input: WorkDispatchInput): Promise<TaskConsoleTask> {
  const api = window.api.taskConsole
  const store = useTaskConsoleStore.getState()
  const [detail, profile] = await Promise.all([
    api.getGroupDetail({ groupId: input.groupId }),
    readDispatchProfile(input)
  ])
  if (!detail) {
    throw new Error('任务集合体已不存在。')
  }
  const { group, tasks } = detail
  const agent = profile?.baseAgent ?? input.handle
  if (!agentChatPermissionModes(agent)?.modes.includes('ask')) {
    throw new Error(`@${input.handle} 不支持任务所需的人工审批，已停止派发。`)
  }

  const aliases = tasks.map(({ alias }) => alias)
  const alias = allocateNextAgentAlias(input.handle, aliases)
  const referenceAliases = extractReferencedTaskAliases(input.prompt, aliases)
  const taskKind =
    !input.plan && isReadOnlyReferenceIntent(input.prompt, referenceAliases) ? 'reference' : 'work'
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
    taskKind,
    ...(input.plan ? { dispatchKey: input.plan.dispatchKey, plannedAliasHandle: input.handle } : {})
  })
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
      ...(input.plan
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
