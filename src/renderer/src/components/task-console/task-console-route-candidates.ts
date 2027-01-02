import { agentChatPermissionModes } from '../../../../shared/agent-launch/permissions/agent-chat-permission-support'
import { rankAgentsForTask } from '../../../../shared/task-console/task-console-auto-router'
import type { TaskConsoleAgentProfile } from '../../../../shared/task-console/task-console-types'
import type { SuggestionCandidate } from './task-console-suggestion-records'
import { resolveProfileByHandle } from './task-console-session-runtime'

export const DEFAULT_CONSOLE_AGENTS = [
  'claude',
  'codex',
  'antigravity',
  'dsh',
  'opencode',
  'gemini'
] as const

export function rankTaskConsolePermittedCandidates(
  prompt: string,
  profiles: readonly TaskConsoleAgentProfile[],
  reservedHandles: readonly string[] = profiles.map(({ handle }) => handle.toLowerCase())
): SuggestionCandidate[] {
  const authorized = profiles.filter((profile) =>
    agentChatPermissionModes(profile.baseAgent)?.modes.includes('ask')
  )
  const byHandle = new Map(authorized.map((profile) => [profile.handle.toLowerCase(), profile]))
  const fallback = DEFAULT_CONSOLE_AGENTS.filter(
    (handle) =>
      agentChatPermissionModes(handle)?.modes.includes('ask') && !reservedHandles.includes(handle)
  )
  const ranked = rankAgentsForTask(prompt, authorized, fallback)
  const candidates = ranked.map(({ handle, baseAgent, model, reason, recommended }) => {
    const profile = byHandle.get(handle)
    return {
      handle,
      displayName: profile?.displayName ?? handle,
      agent: baseAgent,
      model,
      reason,
      profileId: profile?.id ?? null,
      profileUpdatedAt: profile?.updatedAt ?? null,
      ...(profile?.planRouteRevision ? { routeRevision: profile.planRouteRevision } : {}),
      recommended
    }
  })
  for (const [handle, profile] of byHandle) {
    if (!candidates.some((entry) => entry.handle === handle)) {
      candidates.push({
        handle,
        displayName: profile.displayName,
        agent: profile.baseAgent,
        model: profile.defaultModel || '默认模型',
        reason: '具有所需人工审批能力的预设',
        profileId: profile.id,
        profileUpdatedAt: profile.updatedAt,
        ...(profile.planRouteRevision ? { routeRevision: profile.planRouteRevision } : {}),
        recommended: false
      })
    }
  }
  return candidates
}

export async function listTaskConsoleRouteCandidates(
  prompt: string
): Promise<SuggestionCandidate[]> {
  const api = window.api.taskConsole
  const [configured, verified] = await Promise.all([api.listProfiles(), api.listPlanProfiles()])
  return rankTaskConsolePermittedCandidates(
    prompt,
    verified,
    configured.map(({ handle }) => handle.toLowerCase())
  )
}

export function matchesTaskConsoleRoute(
  proposed: SuggestionCandidate,
  current: SuggestionCandidate | undefined
): boolean {
  return (
    current !== undefined &&
    current.profileId === proposed.profileId &&
    current.profileUpdatedAt === proposed.profileUpdatedAt &&
    current.agent === proposed.agent &&
    current.model === proposed.model &&
    current.routeRevision === proposed.routeRevision
  )
}

type ExpectedRoute = {
  handle: string
  profileId?: string | null
  expectedProfileUpdatedAt?: number | null
  confirmedRoute?: { revision?: string }
  plan?: { profileId: string; routeRevision?: string }
}
function verifyRequestedProfile(
  input: ExpectedRoute,
  profile: TaskConsoleAgentProfile | null
): void {
  const confirmed = input.plan?.profileId ?? input.profileId
  if (
    (confirmed !== undefined && confirmed !== (profile?.id ?? null)) ||
    (input.expectedProfileUpdatedAt !== undefined &&
      input.expectedProfileUpdatedAt !== (profile?.updatedAt ?? null)) ||
    (input.plan && input.plan.routeRevision !== profile?.planRouteRevision) ||
    (input.confirmedRoute && input.confirmedRoute.revision !== profile?.planRouteRevision)
  ) {
    throw new Error(`@${input.handle} 的预设已变化，请重新核对后确认。`)
  }
}

export async function readTaskConsoleDispatchProfile(
  input: ExpectedRoute
): Promise<TaskConsoleAgentProfile | null> {
  const api = window.api.taskConsole
  const strictRoute = input.plan || input.confirmedRoute
  const profiles = strictRoute ? await api.listPlanProfiles() : await api.listProfiles()
  const profile = resolveProfileByHandle(input.handle, profiles)
  if (
    strictRoute &&
    !profile &&
    input.profileId === null &&
    resolveProfileByHandle(input.handle, await api.listProfiles())
  ) {
    throw new Error(`@${input.handle} 的同名预设当前不可用，不会改用内置 Agent。`)
  }
  verifyRequestedProfile(input, profile)
  return profile
}
