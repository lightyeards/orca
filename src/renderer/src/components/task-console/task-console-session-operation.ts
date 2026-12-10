import { createOrcaSessionId } from '../../../../shared/agent-session/identity/orca-session-address'
import { createNonSecureContextUuid } from '../../../../shared/identifiers/non-secure-context-uuid'
import {
  TASK_CONSOLE_ENV_SESSION_PREFIX,
  TASK_CONSOLE_REVIEW_SESSION_PREFIX
} from '../../../../shared/task-console/task-console-env-overrides'

export function taskConsoleSessionIdForOperation(
  stableSessionKey: string | undefined,
  envBound: boolean,
  replyOnly: boolean
): string {
  if (stableSessionKey !== undefined && !/^\d{13}-[0-9a-f]{32}$/.test(stableSessionKey)) {
    throw new Error('Invalid durable Task Console session operation ID.')
  }
  const envPrefix = envBound ? TASK_CONSOLE_ENV_SESSION_PREFIX : ''
  const reviewPrefix = replyOnly ? TASK_CONSOLE_REVIEW_SESSION_PREFIX : ''
  const entropy = stableSessionKey?.slice(14) ?? createNonSecureContextUuid()
  return createOrcaSessionId(() => `${envPrefix}${reviewPrefix}${entropy}`)
}
