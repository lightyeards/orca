import { agentChatPermissionModes } from '../../../../shared/agent-launch/permissions/agent-chat-permission-support'
import { createOrcaSessionId } from '../../../../shared/agent-session/identity/orca-session-address'
import { createNonSecureContextUuid } from '../../../../shared/identifiers/non-secure-context-uuid'
import {
  isTaskConsoleEnvSessionId,
  TASK_CONSOLE_CHAT_DISCUSSION_SESSION_PREFIX,
  TASK_CONSOLE_DISCUSSION_SESSION_PREFIX,
  TASK_CONSOLE_ENV_SESSION_PREFIX,
  TASK_CONSOLE_INSPECT_DISCUSSION_SESSION_PREFIX,
  TASK_CONSOLE_INSPECT_SESSION_PREFIX,
  TASK_CONSOLE_REVIEW_SESSION_PREFIX,
  taskConsoleDshModelId
} from '../../../../shared/task-console/task-console-env-overrides'
import type { TaskConsoleAgentProfile } from '../../../../shared/task-console/task-console-types'

export function resolveProfileByHandle(
  handle: string,
  profiles: readonly TaskConsoleAgentProfile[]
): TaskConsoleAgentProfile | null {
  const lower = handle.trim().toLowerCase()
  return profiles.find((profile) => profile.handle.toLowerCase() === lower) ?? null
}

export function wireTaskConsoleModel(
  agent: string | undefined,
  sessionId: string,
  model?: string | null
): string | null | undefined {
  return agent === 'dsh' && isTaskConsoleEnvSessionId(sessionId) && model
    ? taskConsoleDshModelId(model)
    : model
}

export type TaskConsoleSessionAccessKind = 'default' | 'reply-only' | 'look-around' | 'chat'

export function resolveTaskConsoleSessionPermission(params: {
  agent: string
  profile?: TaskConsoleAgentProfile | null
  requestWriteApproval?: boolean
  effectiveReadOnly?: 'reply-only' | 'look-around'
  permissionOverride?: 'ask' | 'auto' | 'full-access'
}): string | undefined {
  if (params.requestWriteApproval || params.effectiveReadOnly) {
    return 'ask'
  }
  const supported = agentChatPermissionModes(params.agent)?.modes
  if (params.permissionOverride) {
    return supported?.includes(params.permissionOverride) ? params.permissionOverride : 'ask'
  }
  if (params.profile?.permissionMode === 'full') {
    return 'full-access'
  }
  return params.profile?.permissionMode === 'auto' ? 'auto' : undefined
}

export function taskConsoleSessionIdForOperation(
  stableSessionKey: string | undefined,
  envBound: boolean,
  replyOnly: boolean,
  discussion = false,
  accessKind?: TaskConsoleSessionAccessKind
): string {
  if (stableSessionKey !== undefined && !/^\d{13}-[0-9a-f]{32}$/.test(stableSessionKey)) {
    throw new Error('Invalid durable Task Console session operation ID.')
  }
  const envPrefix = envBound ? TASK_CONSOLE_ENV_SESSION_PREFIX : ''
  const kind = accessKind ?? (replyOnly ? 'reply-only' : 'default')
  const modePrefix = discussion
    ? kind === 'look-around'
      ? TASK_CONSOLE_INSPECT_DISCUSSION_SESSION_PREFIX
      : kind === 'chat'
        ? TASK_CONSOLE_CHAT_DISCUSSION_SESSION_PREFIX
        : TASK_CONSOLE_DISCUSSION_SESSION_PREFIX
    : kind === 'look-around'
      ? TASK_CONSOLE_INSPECT_SESSION_PREFIX
      : kind === 'reply-only'
        ? TASK_CONSOLE_REVIEW_SESSION_PREFIX
        : ''
  const entropy = stableSessionKey?.slice(14) ?? createNonSecureContextUuid()
  return createOrcaSessionId(() => `${envPrefix}${modePrefix}${entropy}`)
}

export function matchesDiscussionSessionOperation(
  sessionId: string,
  operationKey: string
): boolean {
  if (!/^\d{13}-[0-9a-f]{32}$/.test(operationKey)) {
    return false
  }
  const envBound = sessionId.startsWith(TASK_CONSOLE_ENV_SESSION_PREFIX)
  return (
    sessionId ===
      taskConsoleSessionIdForOperation(operationKey, envBound, true, true, 'reply-only') ||
    sessionId ===
      taskConsoleSessionIdForOperation(operationKey, envBound, false, true, 'look-around') ||
    sessionId === taskConsoleSessionIdForOperation(operationKey, envBound, false, true, 'chat')
  )
}
