import {
  TASK_CONSOLE_CC_SWITCH_SOURCE,
  TASK_CONSOLE_DSH_CC_SWITCH_SOURCE
} from './task-console-env-overrides'
import type {
  TaskConsoleAgentProfile,
  TaskConsoleCCSwitchEndpointGroup,
  TaskConsoleQuotaOverride,
  TaskConsoleQuotaTier,
  TaskConsoleRoutingConfig
} from './task-console-types'

export const DEFAULT_HIGH_QUOTA_MAX_ROUNDS = 5
export const DEFAULT_STANDARD_QUOTA_MAX_ROUNDS = 1

export function normalizeEndpointHost(raw: string): string | null {
  const trimmed = raw.trim().toLowerCase()
  if (!trimmed || trimmed.length > 253) {
    return null
  }
  try {
    const withScheme = trimmed.includes('://') ? trimmed : `https://${trimmed}`
    const parsed = new URL(withScheme)
    if (parsed.username || parsed.password || !parsed.hostname) {
      return null
    }
    return parsed.hostname.toLowerCase()
  } catch {
    return null
  }
}

export function resolveProfileEndpointHost(
  profile: Pick<TaskConsoleAgentProfile, 'baseAgent' | 'envOverrides'>,
  endpointGroups: readonly TaskConsoleCCSwitchEndpointGroup[]
): string | null {
  const claudeSource = profile.envOverrides[TASK_CONSOLE_CC_SWITCH_SOURCE]
  if (claudeSource) {
    for (const group of endpointGroups) {
      if (
        group.channels.some(
          (channel) => channel.appType === 'claude' && channel.providerId === claudeSource
        )
      ) {
        return group.endpointHost
      }
    }
  }
  const dshSource = profile.envOverrides[TASK_CONSOLE_DSH_CC_SWITCH_SOURCE]
  if (dshSource) {
    for (const group of endpointGroups) {
      if (
        group.channels.some(
          (channel) => channel.appType === 'dsh' && channel.providerId === dshSource
        )
      ) {
        return group.endpointHost
      }
    }
  }
  if (profile.envOverrides.ANTHROPIC_BASE_URL) {
    return normalizeEndpointHost(profile.envOverrides.ANTHROPIC_BASE_URL)
  }
  if (profile.baseAgent === 'opencode') {
    const openCodeGroup = endpointGroups.find((group) =>
      group.channels.some((channel) => channel.appType === 'opencode')
    )
    if (openCodeGroup) {
      return openCodeGroup.endpointHost
    }
  }
  return null
}

export type ResolvedTaskConsoleQuota = {
  tier: TaskConsoleQuotaTier
  source: 'override' | 'endpoint' | 'default'
  endpointHost: string | null
}

export function resolveProfileQuotaTier(
  profile: Pick<TaskConsoleAgentProfile, 'id' | 'baseAgent' | 'envOverrides'> | null | undefined,
  routingConfig: Pick<TaskConsoleRoutingConfig, 'highQuotaEndpoints' | 'profileQuotaOverrides'>,
  endpointGroups: readonly TaskConsoleCCSwitchEndpointGroup[]
): ResolvedTaskConsoleQuota {
  if (!profile) {
    return { tier: 'standard', source: 'default', endpointHost: null }
  }
  const endpointHost = resolveProfileEndpointHost(profile, endpointGroups)
  const override = routingConfig.profileQuotaOverrides?.[profile.id]
  if (override === 'high' || override === 'standard') {
    return { tier: override, source: 'override', endpointHost }
  }
  const highSet = new Set(
    (routingConfig.highQuotaEndpoints ?? [])
      .map((host) => normalizeEndpointHost(host))
      .filter((host): host is string => Boolean(host))
  )
  if (endpointHost && highSet.has(endpointHost)) {
    return { tier: 'high', source: 'endpoint', endpointHost }
  }
  if (profile.baseAgent === 'opencode') {
    const matched = endpointGroups.find(
      (group) =>
        highSet.has(group.endpointHost) &&
        group.channels.some((channel) => channel.appType === 'opencode')
    )
    if (matched) {
      return { tier: 'high', source: 'endpoint', endpointHost: matched.endpointHost }
    }
  }
  return { tier: 'standard', source: 'default', endpointHost }
}

export function resolveProfileQuotaOverride(
  profileId: string,
  routingConfig: Pick<TaskConsoleRoutingConfig, 'profileQuotaOverrides'>
): TaskConsoleQuotaOverride {
  return routingConfig.profileQuotaOverrides?.[profileId] ?? 'inherit'
}

export function clampHighQuotaMaxRounds(value?: number): number {
  return typeof value === 'number' && Number.isInteger(value)
    ? Math.max(1, Math.min(10, value))
    : DEFAULT_HIGH_QUOTA_MAX_ROUNDS
}

export function clampStandardQuotaMaxRounds(value?: number): number {
  return typeof value === 'number' && Number.isInteger(value)
    ? Math.max(0, Math.min(5, value))
    : DEFAULT_STANDARD_QUOTA_MAX_ROUNDS
}

export function resolveMaxCollaborationRounds(
  tier: TaskConsoleQuotaTier,
  routingConfig: Pick<TaskConsoleRoutingConfig, 'highQuotaMaxRounds' | 'standardMaxRounds'>
): number {
  return tier === 'high'
    ? clampHighQuotaMaxRounds(routingConfig.highQuotaMaxRounds)
    : clampStandardQuotaMaxRounds(routingConfig.standardMaxRounds)
}
