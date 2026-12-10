import { createHash } from 'node:crypto'
import { agentChatPermissionModes } from '../../shared/agent-launch/permissions/agent-chat-permission-support'
import {
  TASK_CONSOLE_CC_SWITCH_SOURCE,
  TASK_CONSOLE_DSH_CC_SWITCH_SOURCE
} from '../../shared/task-console/task-console-env-overrides'
import type { TaskConsoleAgentProfile } from '../../shared/task-console/task-console-types'
import { resolveTaskConsoleClaudeProviderConfig } from './task-console-cc-switch'
import { resolveTaskConsoleDshProvider } from './task-console-cc-switch-dsh'

const CLAUDE_CREDENTIAL_KEYS = new Set(['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN'])

export function taskConsolePlanProfiles(
  profiles: readonly TaskConsoleAgentProfile[]
): TaskConsoleAgentProfile[] {
  return profiles.flatMap((profile) => {
    if (!agentChatPermissionModes(profile.baseAgent)?.modes.includes('ask')) {
      return []
    }
    const overrides = profile.envOverrides
    try {
      const claude = overrides[TASK_CONSOLE_CC_SWITCH_SOURCE]
      const dsh = overrides[TASK_CONSOLE_DSH_CC_SWITCH_SOURCE]
      if (!claude && !dsh) {
        return [profile]
      }
      const route = dsh
        ? resolveTaskConsoleDshProvider(dsh, profile.defaultModel).patch
        : Object.entries(resolveTaskConsoleClaudeProviderConfig(overrides, null))
            .filter(([key]) => !CLAUDE_CREDENTIAL_KEYS.has(key))
            .sort(([left], [right]) => left.localeCompare(right))
      // Route identity excludes the credential: a rotation may refresh the same route.
      return [
        {
          ...profile,
          planRouteRevision: createHash('sha256').update(JSON.stringify(route)).digest('hex')
        }
      ]
    } catch {
      return []
    }
  })
}
