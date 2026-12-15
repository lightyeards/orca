import { useEffect, useState } from 'react'
import { useAgentSettingsModelCatalog } from '@/components/agent/launch-settings/use-agent-settings-model-catalog'
import { isTuiAgent } from '../../../../shared/agent-launch/catalog/tui-agent-config'
import type { AgentSessionOptionChoice } from '../../../../shared/agent-session/agent-session-wire'
import { taskConsoleModelEfforts, taskConsoleProviderEfforts } from './task-console-effort-catalog'
import type { PresetDraft } from './TaskConsoleProfileOptions'
import type { TaskConsoleCCSwitchProvider } from '../../../../shared/task-console/task-console-types'

const LOCAL_TARGET = { kind: 'local' } as const

export function useTaskConsolePresetEfforts(
  open: boolean,
  { baseAgent, credentialMode, configDir, ccSwitchProvider, defaultModel }: PresetDraft
): AgentSessionOptionChoice[] {
  const useDshSource = open && baseAgent === 'dsh' && credentialMode === 'cc-switch'
  const useNativeCatalog =
    open &&
    isTuiAgent(baseAgent) &&
    (baseAgent !== 'claude' || (credentialMode === 'native' && !configDir.trim())) &&
    !useDshSource
  const { catalog } = useAgentSettingsModelCatalog(
    isTuiAgent(baseAgent) ? baseAgent : 'claude',
    useNativeCatalog ? LOCAL_TARGET : null
  )
  const [dshProviders, setDshProviders] = useState<TaskConsoleCCSwitchProvider[]>([])
  useEffect(() => {
    if (!useDshSource) {
      return
    }
    let active = true
    void window.api.taskConsole.listCCSwitchProviders('dsh').then(
      (providers) => {
        if (active) {
          setDshProviders(providers)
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
  }, [useDshSource, ccSwitchProvider])
  if (useDshSource) {
    return taskConsoleProviderEfforts(
      dshProviders.find(({ id }) => id === ccSwitchProvider),
      defaultModel
    )
  }
  return useNativeCatalog && catalog && catalog.origin !== 'unknown'
    ? taskConsoleModelEfforts(catalog.models, defaultModel)
    : []
}
