import { agentSessionSendSubmission } from '../../../../shared/agent-session/agent-session-wire'
import { structuredAgentSessionCreateParams } from '../../../../shared/agent-session/lifecycle/operations/structured-agent-session-create'
import {
  createStructuredAgentSessionOperationId,
  structuredAgentSessionPayloadFingerprint
} from '../../../../shared/agent-session/lifecycle/operations/structured-agent-session-mutation'
import type { AgentJournalCursor } from '../../../../shared/agent-session/journal/agent-session-journal-identity'
import {
  structuredAgentSessionMessageSendMutation,
  structuredAgentSessionSendBody
} from '../../../../shared/agent-session/requests/structured-agent-session-send-mutation'
import type {
  AgentSessionAttachResult,
  AgentSessionCancelResult,
  AgentSessionHistoryPage,
  AgentSessionHistoryResult,
  AgentSessionMutationResult,
  AgentSessionSendResult
} from '../../../../shared/agent-session/agent-session-wire'
import { AGENT_CHAT_PERMISSION_MODE_OPTION_ID } from '../../../../shared/agent-launch/permissions/agent-chat-permission-mode-option-id'
import { agentChatPermissionModes } from '../../../../shared/agent-launch/permissions/agent-chat-permission-support'
import { createNonSecureContextUuid } from '../../../../shared/identifiers/non-secure-context-uuid'
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { RpcMethodName } from '../../../../shared/rpc-contract/rpc-params-catalog.generated'
import {
  filterSupportedTaskConsoleEnvOverrides,
  TASK_CONSOLE_CC_SWITCH_SOURCE,
  TASK_CONSOLE_DSH_CC_SWITCH_SOURCE,
  validateTaskConsoleEnvOverrides
} from '../../../../shared/task-console/task-console-env-overrides'
import type {
  TaskConsoleAgentProfile,
  TaskConsoleAttachment,
  TaskConsoleEffortLevel,
  TaskConsoleGroup,
  TaskConsoleTask
} from '../../../../shared/task-console/task-console-types'
import { callStructuredAgentSession } from '@/runtime/native-chat/requests/structured-agent-session-call'
import { toRuntimeWorktreeSelector } from '@/runtime/rpc/targets/runtime-worktree-selector'
import { useTaskConsoleStore } from './task-console-store'
import { resolveTaskConsoleLaunchEffort } from './task-console-launch-effort'
import {
  resolveProfileByHandle,
  resolveTaskConsoleSessionPermission,
  taskConsoleSessionIdForOperation,
  wireTaskConsoleModel
} from './task-console-session-operation'

export { resolveProfileByHandle, wireTaskConsoleModel }

export const LOCAL_RUNTIME_TARGET: RuntimeClientTarget = { kind: 'local' }

function sessionOptions(model?: string | null, effort?: TaskConsoleEffortLevel) {
  return { ...(model ? { model } : {}), ...(effort && effort !== 'default' ? { effort } : {}) }
}

export async function createTaskConsoleSession(params: {
  agent: string
  worktreeId: string
  model?: string | null
  effort?: TaskConsoleEffortLevel
  profile?: TaskConsoleAgentProfile | null
  ccSwitchProviderId?: string
  requestWriteApproval?: boolean
  replyOnly?: boolean
  readOnlyMode?: 'reply-only' | 'look-around'
  permissionOverride?: 'ask' | 'auto' | 'full-access'
  discussion?: boolean
  stableSessionKey?: string
}): Promise<{ sessionId: string; effort: string }> {
  const { profile } = params
  const overrides = params.ccSwitchProviderId
    ? {
        [params.agent === 'dsh'
          ? TASK_CONSOLE_DSH_CC_SWITCH_SOURCE
          : TASK_CONSOLE_CC_SWITCH_SOURCE]: params.ccSwitchProviderId
      }
    : profile?.envOverrides
  const envError = validateTaskConsoleEnvOverrides(params.agent, overrides)
  if (envError) {
    throw new Error(envError)
  }
  if (
    params.requestWriteApproval &&
    !agentChatPermissionModes(params.agent)?.modes.includes('ask')
  ) {
    throw new Error(`${params.agent} 的 Structured Chat 不支持人工审批，无法派发此任务。`)
  }
  const effectiveReadOnly = params.readOnlyMode ?? (params.replyOnly ? 'reply-only' : undefined)
  const permission = resolveTaskConsoleSessionPermission({
    agent: params.agent,
    profile,
    requestWriteApproval: params.requestWriteApproval,
    effectiveReadOnly,
    permissionOverride: params.permissionOverride
  })
  const needsBinding = Object.keys(filterSupportedTaskConsoleEnvOverrides(overrides)).length > 0
  const accessKind = effectiveReadOnly ?? (params.discussion ? 'chat' : 'default')
  const sessionId = taskConsoleSessionIdForOperation(
    params.stableSessionKey,
    needsBinding,
    effectiveReadOnly === 'reply-only',
    params.discussion === true,
    accessKind
  )
  const effort = await resolveTaskConsoleLaunchEffort({ ...params, overrides })
  const options = {
    ...sessionOptions(wireTaskConsoleModel(params.agent, sessionId, params.model), effort),
    ...(permission ? { [AGENT_CHAT_PERMISSION_MODE_OPTION_ID]: permission } : {})
  }
  if (needsBinding) {
    if (!window.api?.taskConsole?.bindSessionEnv) {
      throw new Error('当前运行环境无法绑定预设环境变量，暂停派发以避免串用默认网关。')
    }
    await window.api.taskConsole.bindSessionEnv({
      sessionId,
      profileId: profile?.id ?? null,
      agent: params.agent,
      model: params.model ?? undefined,
      ...(params.ccSwitchProviderId ? { ccSwitchProviderId: params.ccSwitchProviderId } : {})
    })
  }
  const request = structuredAgentSessionCreateParams({
    sessionId,
    worktree: toRuntimeWorktreeSelector(params.worktreeId),
    agent: params.agent,
    ...(Object.keys(options).length ? { options } : {}),
    randomUuid: createNonSecureContextUuid
  })
  if (params.stableSessionKey) {
    request.envelope.clientOperationId = params.stableSessionKey
  }
  const result = await callStructuredAgentSession<
    AgentSessionMutationResult<AgentSessionAttachResult>
  >(LOCAL_RUNTIME_TARGET, 'agentSession.create', request)
  return { sessionId: acceptMutation(result).sessionId, effort }
}

function acceptMutation<T>(result: AgentSessionMutationResult<T>): T {
  if (!result.ok) {
    throw new Error(result.refusal.message || result.refusal.code)
  }
  return result.value
}

export async function readTaskConsoleHistory(
  sessionId: string,
  before?: AgentJournalCursor
): Promise<AgentSessionHistoryPage> {
  const result = await callStructuredAgentSession<AgentSessionHistoryResult>(
    LOCAL_RUNTIME_TARGET,
    'agentSession.history',
    before
      ? { sessionId, direction: 'before', cursor: before, limit: 200 }
      : { sessionId, direction: 'tail', limit: 200 }
  )
  if (!result.ok) {
    throw new Error('当前会话历史暂不可读，请稍后再切换模型。')
  }
  return result.page
}

async function readFence(sessionId: string): Promise<number> {
  const result = await callStructuredAgentSession<AgentSessionHistoryResult>(
    LOCAL_RUNTIME_TARGET,
    'agentSession.history',
    { sessionId, direction: 'tail', limit: 1 }
  )
  const fence = result.page.fence ?? (result.ok ? undefined : result.fence)
  if (!fence) {
    throw new Error('无法获取当前会话的写入凭据。')
  }
  return fence
}

export async function mutateTaskConsoleSession<T>(
  sessionId: string,
  method: RpcMethodName,
  fields: Record<string, unknown>,
  fingerprintMethod: string = method
): Promise<T> {
  const expectedRuntimeFence = await readFence(sessionId)
  return acceptMutation(
    await callStructuredAgentSession<AgentSessionMutationResult<T>>(LOCAL_RUNTIME_TARGET, method, {
      ...fields,
      envelope: {
        sessionId,
        expectedRuntimeFence,
        clientOperationId: createStructuredAgentSessionOperationId(createNonSecureContextUuid),
        payloadFingerprint: structuredAgentSessionPayloadFingerprint({
          method: fingerprintMethod,
          sessionId,
          fields
        })
      }
    })
  )
}

export function assertTaskConsoleFollowupSession(task: TaskConsoleTask): void {
  const state = useTaskConsoleStore.getState()
  if (
    state.modelSwitchTaskIds.includes(task.id) ||
    state.detail?.tasks.find((item) => item.id === task.id)?.sessionId !== task.sessionId
  ) {
    throw new Error(`@${task.alias} 的模型正在切换或会话已变更，请重试。`)
  }
}

export async function cancelTaskConsoleTurn(sessionId: string, turnId?: string): Promise<boolean> {
  const result = await mutateTaskConsoleSession<AgentSessionCancelResult>(
    sessionId,
    'agentSession.cancel',
    turnId ? { turnId } : {}
  )
  return result.cancelled
}

export async function sendTaskConsoleFollowup(
  task: TaskConsoleTask,
  text: string,
  attachments: TaskConsoleAttachment[]
): Promise<void> {
  if (!task.sessionId) {
    throw new Error(`@${task.alias} 尚未绑定可用会话。`)
  }
  assertTaskConsoleFollowupSession(task)
  const result = await sendTaskConsoleTurn({
    sessionId: task.sessionId,
    text,
    attachments
  })
  const submission = agentSessionSendSubmission(result)
  if (submission?.dispatchState === 'rejected' || submission?.dispatchState === 'unknown') {
    throw new Error(submission.reason || '未确认任务收到补充指令，请核对原会话。')
  }
}

export async function sendTaskConsoleTurn(params: {
  sessionId: string
  agent?: string
  text: string
  attachments: TaskConsoleAttachment[]
  model?: string | null
  stableSendKey?: string
}): Promise<AgentSessionSendResult> {
  const { sessionId } = params
  const body = structuredAgentSessionSendBody(
    params.text,
    params.attachments.map((attachment) => ({
      path: attachment.localPath,
      previewUri: ''
    }))
  )
  const options = sessionOptions(wireTaskConsoleModel(params.agent, sessionId, params.model))
  const request = structuredAgentSessionMessageSendMutation({
    sessionId,
    expectedRuntimeFence: await readFence(sessionId),
    clientOperationId:
      params.stableSendKey ?? createStructuredAgentSessionOperationId(createNonSecureContextUuid),
    body,
    delivery: 'queue-if-active',
    ...(Object.keys(options).length ? { options } : {})
  })
  return acceptMutation(
    await callStructuredAgentSession<AgentSessionMutationResult<AgentSessionSendResult>>(
      LOCAL_RUNTIME_TARGET,
      'agentSession.send',
      request
    )
  )
}

const creatingMaster = new Map<string, Promise<string>>()

export async function ensureMasterSession(
  group: TaskConsoleGroup,
  profiles: readonly TaskConsoleAgentProfile[]
): Promise<string> {
  const store = useTaskConsoleStore.getState()
  const current = store.detail?.group
  const existing = current?.id === group.id ? current.masterSessionId : group.masterSessionId
  if (existing) {
    return existing
  }
  const inFlight = creatingMaster.get(group.id)
  if (inFlight) {
    return inFlight
  }
  const profile = resolveProfileByHandle(group.masterAgent, profiles)
  const model = (group.masterModel ?? profile?.defaultModel) || undefined
  const effort = (group.masterEffort ?? profile?.effort) || undefined
  const creation = (async () => {
    const { sessionId } = await createTaskConsoleSession({
      agent: profile?.baseAgent ?? group.masterAgent,
      worktreeId: group.workspaceId,
      model,
      effort,
      profile
    })
    const updated = await window.api.taskConsole.updateGroup({
      groupId: group.id,
      patch: { masterSessionId: sessionId }
    })
    if (!updated) {
      throw new Error('任务集合体已不存在。')
    }
    store.upsertGroup(updated)
    return sessionId
  })()
  creatingMaster.set(group.id, creation)
  try {
    return await creation
  } finally {
    creatingMaster.delete(group.id)
  }
}
