import { useId } from 'react'
import { useAgentSettingsModelCatalog } from '@/components/agent/launch-settings/use-agent-settings-model-catalog'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { useTranslate } from '@/i18n/use-translate'
import type { TuiAgent } from '../../../../shared/agent-launch/catalog/tui-agent'
import { getAgentSessionOptionLaunchCatalog } from '../../../../shared/agent-session/options/agent-session-option-catalog'

const LOCAL_TARGET = { kind: 'local' } as const
const FOLLOW_DEFAULT = 'default'
const MODEL_PREFIX = 'model:'

type ModelProps = {
  value: string
  change: (value: string) => void
}

export function TaskConsoleLocalPresetModelSelect({
  agent,
  ...props
}: ModelProps & { agent: TuiAgent }): React.JSX.Element {
  const { catalog, usesSeedModels } = useAgentSettingsModelCatalog(agent, LOCAL_TARGET)
  const models =
    catalog && catalog.origin !== 'unknown' && catalog.models.length
      ? catalog.models
      : (getAgentSessionOptionLaunchCatalog(agent)?.models ?? [])
  return (
    <TaskConsolePresetModelSelect
      {...props}
      models={models}
      loading={Boolean(catalog?.listingInProgress && !usesSeedModels)}
    />
  )
}

export function TaskConsolePresetModelSelect({
  value,
  change,
  models,
  providerDefault,
  disabled,
  loading
}: ModelProps & {
  models: readonly { id: string; label?: string }[]
  providerDefault?: string
  disabled?: boolean
  loading?: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const id = useId()
  const helpId = `${id}-help`
  const defaultLabel = providerDefault
    ? t('settings.taskConsole.providerDefaultModel', 'Provider default ({{model}})', {
        model: providerDefault
      })
    : t('settings.taskConsole.followDefaultModel', 'Use provider or CLI default')
  const showHint = !disabled && !models.length
  return (
    <div className="min-w-0 space-y-1.5">
      <Label htmlFor={id} variant="control">
        {t('settings.taskConsole.model', 'Default model')}
      </Label>
      <Select
        disabled={disabled}
        value={disabled && !value ? '' : value ? `${MODEL_PREFIX}${value}` : FOLLOW_DEFAULT}
        onValueChange={(selected) =>
          change(selected === FOLLOW_DEFAULT ? '' : selected.slice(MODEL_PREFIX.length))
        }
      >
        <SelectTrigger
          id={id}
          data-testid="profile-model-select"
          aria-describedby={showHint ? helpId : undefined}
          className="w-full min-w-0"
        >
          <SelectValue
            placeholder={t('settings.taskConsole.credentialsPickProvider', 'Select a provider')}
          />
        </SelectTrigger>
        <SelectContent position="popper" align="start">
          <SelectItem value={FOLLOW_DEFAULT}>{defaultLabel}</SelectItem>
          {value && !models.some((model) => model.id === value) ? (
            <SelectItem value={`${MODEL_PREFIX}${value}`}>{value}</SelectItem>
          ) : null}
          {models.map((model) => (
            <SelectItem key={model.id} value={`${MODEL_PREFIX}${model.id}`}>
              {model.label || model.id}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {showHint ? (
        <p id={helpId} role="status" className="text-xs text-muted-foreground">
          {loading
            ? t('settings.taskConsole.loadingModels', 'Loading models…')
            : t(
                'settings.taskConsole.noListedModels',
                'This source did not list additional models.'
              )}
        </p>
      ) : null}
    </div>
  )
}
