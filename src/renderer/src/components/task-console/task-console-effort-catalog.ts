import type { AgentSessionOptionChoice } from '../../../../shared/agent-session/agent-session-wire'
import type { TaskConsoleCCSwitchProvider } from '../../../../shared/task-console/task-console-types'
import type { AgentSessionModelOption } from '../../../../shared/agent-session/options/model-catalog/agent-session-model-option'

export function taskConsoleModelEfforts(
  models: readonly AgentSessionModelOption[],
  model: string,
  chat = false
): AgentSessionOptionChoice[] {
  const selected = model
    ? (models.find((entry) => entry.id === model) ??
      models.find((entry) => entry.resolvedModel === model))
    : models.find((entry) => entry.isDefault)
  if (!selected || selected.effortsKnown === false) {
    return []
  }
  const seen = new Set<string>()
  return [...selected.efforts, ...(chat ? (selected.chatEfforts ?? []) : [])].filter(
    ({ value }) => {
      if (!value || value === 'default' || seen.has(value)) {
        return false
      }
      seen.add(value)
      return true
    }
  )
}

export function supportedTaskConsoleEffort(
  value: string,
  choices: readonly AgentSessionOptionChoice[]
): string {
  return choices.some((choice) => choice.value === value) ? value : ''
}

export function taskConsoleProviderEfforts(
  provider: TaskConsoleCCSwitchProvider | undefined,
  model: string
): AgentSessionOptionChoice[] {
  const levels = provider?.modelEfforts?.[model || provider.defaultModel || ''] ?? []
  return Array.from(new Set(levels))
    .filter((value) => value && value !== 'default')
    .map((value) => ({ value, label: value }))
}
