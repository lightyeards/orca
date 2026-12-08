import { closeStructuredAgentSession } from '@/runtime/native-chat/requests/structured-agent-session-close'
import type {
  TaskConsoleAgentProfile,
  TaskConsoleEffortLevel,
  TaskConsoleGroup
} from '../../../../shared/task-console/task-console-types'
import {
  LOCAL_RUNTIME_TARGET,
  mutateTaskConsoleSession,
  resolveProfileByHandle,
  wireTaskConsoleModel
} from './task-console-session-runtime'
import { useTaskConsoleStore } from './task-console-store'

export type ResolvedMasterSelection = {
  profile: TaskConsoleAgentProfile | null
  baseAgent: string
  model: string
  effort: TaskConsoleEffortLevel
}

export function resolveMasterSelection(
  group: Pick<TaskConsoleGroup, 'masterAgent' | 'masterModel' | 'masterEffort'>,
  profiles: readonly TaskConsoleAgentProfile[]
): ResolvedMasterSelection {
  const profile = resolveProfileByHandle(group.masterAgent, profiles)
  const baseAgent = profile?.baseAgent ?? group.masterAgent
  const model =
    group.masterModel !== undefined && group.masterModel !== null
      ? group.masterModel
      : (profile?.defaultModel ?? '')
  const effort =
    group.masterEffort !== undefined && group.masterEffort !== null
      ? group.masterEffort
      : (profile?.effort ?? '')
  return { profile, baseAgent, model, effort }
}

export async function updateMasterConfig(params: {
  group: TaskConsoleGroup
  profiles: readonly TaskConsoleAgentProfile[]
  masterAgent?: string
  masterModel?: string | null
  masterEffort?: TaskConsoleEffortLevel | null
}): Promise<TaskConsoleGroup | null> {
  const { group, profiles } = params
  const api = window.api?.taskConsole
  if (!api) {
    return null
  }
  const nextAgent = params.masterAgent ?? group.masterAgent
  const agentChanged = nextAgent !== group.masterAgent
  const nextMasterModel =
    params.masterModel !== undefined
      ? params.masterModel
      : agentChanged
        ? null
        : (group.masterModel ?? null)
  const nextMasterEffort =
    params.masterEffort !== undefined
      ? params.masterEffort
      : agentChanged
        ? null
        : (group.masterEffort ?? null)

  if (agentChanged) {
    if (group.masterSessionId) {
      await closeStructuredAgentSession(LOCAL_RUNTIME_TARGET, group.masterSessionId).catch(() => {})
    }
    const updated = await api.updateGroup({
      groupId: group.id,
      patch: {
        masterAgent: nextAgent,
        masterModel: nextMasterModel,
        masterEffort: nextMasterEffort,
        masterSessionId: null
      }
    })
    if (updated) {
      useTaskConsoleStore.getState().upsertGroup(updated)
    }
    return updated
  }

  const prev = resolveMasterSelection(group, profiles)
  const next = resolveMasterSelection(
    { masterAgent: nextAgent, masterModel: nextMasterModel, masterEffort: nextMasterEffort },
    profiles
  )

  if (group.masterSessionId) {
    const modelChanged = next.model !== prev.model
    const effortChanged = next.effort !== prev.effort
    if (modelChanged && (next.model || next.baseAgent === 'claude')) {
      await mutateTaskConsoleSession(group.masterSessionId, 'agentSession.setOption', {
        key: 'model',
        value: wireTaskConsoleModel(next.baseAgent, group.masterSessionId, next.model) ?? ''
      })
    }
    const effortWire = next.baseAgent === 'dsh' ? next.effort || 'default' : next.effort
    if (effortWire && (effortChanged || (modelChanged && next.effort))) {
      await mutateTaskConsoleSession(group.masterSessionId, 'agentSession.setOption', {
        key: 'effort',
        value: effortWire
      })
    }
  }

  const updated = await api.updateGroup({
    groupId: group.id,
    patch: {
      masterModel: nextMasterModel,
      masterEffort: nextMasterEffort
    }
  })
  if (updated) {
    useTaskConsoleStore.getState().upsertGroup(updated)
  }
  return updated
}
