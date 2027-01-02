import { useEffect, useState } from 'react'
import { useAgentSettingsModelCatalog } from '@/components/agent/launch-settings/use-agent-settings-model-catalog'
import { isTuiAgent } from '../../../../shared/agent-launch/catalog/tui-agent-config'
import type { AgentSessionOptionChoice } from '../../../../shared/agent-session/agent-session-wire'
import { getAgentSessionOptionLaunchCatalog } from '../../../../shared/agent-session/options/agent-session-option-catalog'
import {
  TASK_CONSOLE_CC_SWITCH_SOURCE,
  TASK_CONSOLE_DSH_CC_SWITCH_SOURCE
} from '../../../../shared/task-console/task-console-env-overrides'
import type {
  TaskConsoleAgentProfile,
  TaskConsoleCCSwitchProvider,
  TaskConsoleGroup
} from '../../../../shared/task-console/task-console-types'
import { taskConsoleModelEfforts, taskConsoleProviderEfforts } from './task-console-effort-catalog'
import { resolveMasterSelection } from './task-console-master-config'
import { LOCAL_RUNTIME_TARGET } from './task-console-session-runtime'

export type TaskConsoleMasterModelItem = {
  id: string
  label: string
}

export function useTaskConsoleMasterOptions(
  group: Pick<TaskConsoleGroup, 'masterAgent' | 'masterModel' | 'masterEffort'>,
  profiles: readonly TaskConsoleAgentProfile[]
) {
  const selection = resolveMasterSelection(group, profiles)
  const { profile, baseAgent, model } = selection
  const overrides = profile?.envOverrides
  const dshProviderId =
    baseAgent === 'dsh' ? overrides?.[TASK_CONSOLE_DSH_CC_SWITCH_SOURCE] : undefined
  const claudeProviderId =
    baseAgent === 'claude' ? overrides?.[TASK_CONSOLE_CC_SWITCH_SOURCE] : undefined
  const customClaude =
    baseAgent === 'claude' &&
    !claudeProviderId &&
    Boolean(
      overrides?.ANTHROPIC_BASE_URL ||
      overrides?.ANTHROPIC_API_KEY ||
      overrides?.ANTHROPIC_AUTH_TOKEN ||
      overrides?.CLAUDE_CONFIG_DIR
    )
  const useNativeCatalog =
    isTuiAgent(baseAgent) && !dshProviderId && !claudeProviderId && !customClaude

  const { catalog, usesSeedModels } = useAgentSettingsModelCatalog(
    isTuiAgent(baseAgent) ? baseAgent : 'claude',
    useNativeCatalog ? LOCAL_TARGET : null
  )

  const [dshProviders, setDshProviders] = useState<TaskConsoleCCSwitchProvider[]>([])
  const [claudeProviders, setClaudeProviders] = useState<TaskConsoleCCSwitchProvider[]>([])
  const [claudeCatalogState, setClaudeCatalogState] = useState<{
    providerId: string
    models: string[]
  }>({ providerId: '', models: [] })

  useEffect(() => {
    const api = window.api?.taskConsole
    if (!api || !dshProviderId) {
      return
    }
    let active = true
    void api.listCCSwitchProviders('dsh').then(
      (rows) => {
        if (active) {
          setDshProviders(rows)
        }
      },
      () => {
        if (active) {
          setDshProviders([])
        }
      }
    )
    return () => {
      active = false
    }
  }, [dshProviderId])

  useEffect(() => {
    const api = window.api?.taskConsole
    if (!api || !claudeProviderId) {
      return
    }
    let active = true
    void api.listCCSwitchProviders('claude').then(
      (rows) => {
        if (active) {
          setClaudeProviders(rows)
        }
      },
      () => {
        if (active) {
          setClaudeProviders([])
        }
      }
    )
    void api.listCCSwitchCatalogModels(claudeProviderId).then(
      (rows) => {
        if (active) {
          setClaudeCatalogState({ providerId: claudeProviderId, models: rows })
        }
      },
      () => {
        if (active) {
          setClaudeCatalogState({ providerId: claudeProviderId, models: [] })
        }
      }
    )
    return () => {
      active = false
    }
  }, [claudeProviderId])

  const dshProvider = dshProviderId
    ? dshProviders.find((item) => item.id === dshProviderId)
    : undefined
  const claudeProvider = claudeProviderId
    ? claudeProviders.find((item) => item.id === claudeProviderId)
    : undefined
  const nativeModels =
    useNativeCatalog && catalog && catalog.origin !== 'unknown' && catalog.models.length
      ? catalog.models
      : useNativeCatalog && isTuiAgent(baseAgent)
        ? (getAgentSessionOptionLaunchCatalog(baseAgent)?.models ?? [])
        : []

  const claudeCatalog =
    claudeProviderId && claudeCatalogState.providerId === claudeProviderId
      ? claudeCatalogState.models
      : []

  const rawModels: TaskConsoleMasterModelItem[] = dshProviderId
    ? (dshProvider?.models ?? []).map((id) => ({ id, label: id }))
    : claudeProviderId
      ? Array.from(new Set([...(claudeProvider?.models ?? []), ...claudeCatalog])).map((id) => ({
          id,
          label: id
        }))
      : useNativeCatalog
        ? nativeModels.map((entry) => ({ id: entry.id, label: entry.label || entry.id }))
        : []

  const models: TaskConsoleMasterModelItem[] =
    model && !rawModels.some((entry) => entry.id === model)
      ? [{ id: model, label: model }, ...rawModels]
      : rawModels

  const effortsForModel = (modelId: string): AgentSessionOptionChoice[] => {
    if (dshProviderId) {
      return taskConsoleProviderEfforts(dshProvider, modelId)
    }
    if (useNativeCatalog && catalog && catalog.origin !== 'unknown') {
      return taskConsoleModelEfforts(catalog.models, modelId, true)
    }
    return []
  }

  const effortChoices = effortsForModel(model)
  const loadingModels = Boolean(
    (useNativeCatalog && catalog?.listingInProgress && !usesSeedModels) ||
    (claudeProviderId && claudeCatalogState.providerId !== claudeProviderId)
  )
  const providerDefaultModel =
    dshProvider?.defaultModel || claudeProvider?.defaultModel || profile?.defaultModel || ''

  return {
    selection,
    models,
    effortChoices,
    effortsForModel,
    loadingModels,
    providerDefaultModel
  }
}

const LOCAL_TARGET = LOCAL_RUNTIME_TARGET
