import { translate } from '@/i18n/i18n'
import { structuredAgentSessionPayloadFingerprint } from '../../../../shared/agent-session/lifecycle/operations/structured-agent-session-mutation'
import {
  TASK_CONSOLE_CC_SWITCH_SOURCE,
  TASK_CONSOLE_DSH_CC_SWITCH_SOURCE,
  TASK_CONSOLE_DSH_CCSWITCH_ROUTE,
  taskConsoleDshModelId
} from '../../../../shared/task-console/task-console-env-overrides'
import type {
  TaskConsoleAgentProfile,
  TaskConsoleGroup
} from '../../../../shared/task-console/task-console-types'
import { useTaskConsoleMasterOptions } from './use-task-console-master-options'

export type DiscussionAccessMode = 'look-around' | 'reply-only' | 'ask' | 'full-access'

export const DEFAULT_DISCUSSION_ACCESS_MODE: DiscussionAccessMode = 'look-around'

export type DiscussionRoute = {
  profileId: string
  baseAgent: string
  model: string | null
  effort?: string | null
  accessMode?: DiscussionAccessMode
  revision: string
}

export function changedDiscussionRoute(): Error {
  return new Error(
    translate(
      'settings.taskConsole.discussionRouteChanged',
      'The discussion preset or provider changed. Select it again to start a new model session.'
    )
  )
}

export async function readDiscussionSelection(
  profileId: string,
  explicitModel?: string | null,
  explicitEffort?: string | null,
  accessMode: DiscussionAccessMode = DEFAULT_DISCUSSION_ACCESS_MODE
): Promise<{ route: DiscussionRoute; profile: TaskConsoleAgentProfile }> {
  const api = window.api.taskConsole
  const profile = (await api.listPlanProfiles()).find(({ id }) => id === profileId)
  if (!profile) {
    throw changedDiscussionRoute()
  }
  const dshProviderId = profile.envOverrides[TASK_CONSOLE_DSH_CC_SWITCH_SOURCE]
  const claudeProviderId = profile.envOverrides[TASK_CONSOLE_CC_SWITCH_SOURCE]
  const providerId = dshProviderId || claudeProviderId
  const provider = providerId
    ? (await api.listCCSwitchProviders(dshProviderId ? 'dsh' : 'claude')).find(
        ({ id }) => id === providerId
      )
    : undefined
  if (providerId && (!provider || !profile.planRouteRevision)) {
    throw changedDiscussionRoute()
  }
  const selected =
    explicitModel?.trim() ||
    profile.defaultModel ||
    provider?.defaultModel ||
    (profile.baseAgent === 'claude' ? profile.envOverrides.ANTHROPIC_MODEL : undefined) ||
    null
  const model = dshProviderId
    ? provider?.models.find(
        (id) =>
          selected === id ||
          selected === taskConsoleDshModelId(id) ||
          selected === `${TASK_CONSOLE_DSH_CCSWITCH_ROUTE}/${id}`
      )
    : selected
  if (model === undefined) {
    throw changedDiscussionRoute()
  }
  const effort = explicitEffort !== undefined ? explicitEffort : profile.effort || null
  return {
    profile,
    route: {
      profileId,
      baseAgent: profile.baseAgent,
      model,
      effort,
      accessMode,
      revision: structuredAgentSessionPayloadFingerprint({
        method: 'taskConsole.discussion.route',
        sessionId: profileId,
        fields: {
          agent: profile.baseAgent,
          defaultModel: profile.defaultModel,
          effort: effort ?? '',
          accessMode,
          providerId,
          providerDefault: provider?.defaultModel,
          providerRevision: profile.planRouteRevision,
          presetUpdatedAt: profile.updatedAt
        }
      })
    }
  }
}

export async function resolveDiscussionRoute(
  profileId: string,
  model?: string | null,
  effort?: string | null,
  accessMode?: DiscussionAccessMode
): Promise<DiscussionRoute> {
  return (await readDiscussionSelection(profileId, model, effort, accessMode)).route
}

export function discussionRouteMatches(a: DiscussionRoute, b: DiscussionRoute): boolean {
  return (
    a.profileId === b.profileId &&
    a.baseAgent === b.baseAgent &&
    a.model === b.model &&
    (a.effort ?? '') === (b.effort ?? '') &&
    (a.accessMode ?? 'reply-only') === (b.accessMode ?? 'reply-only') &&
    a.revision === b.revision
  )
}

export function useDiscussionModelOptions(
  group: TaskConsoleGroup,
  profile: TaskConsoleAgentProfile | null,
  model: string | null,
  effort: string | null = null
) {
  const options = useTaskConsoleMasterOptions(
    {
      ...group,
      masterAgent: profile?.handle ?? '',
      masterEffort: effort,
      masterModel: model
    },
    profile ? [profile] : []
  )
  return {
    ...options,
    providerDefaultModel: profile?.defaultModel || options.providerDefaultModel
  }
}
