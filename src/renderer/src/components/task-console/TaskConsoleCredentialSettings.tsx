import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useTranslate } from '@/i18n/use-translate'
import { isTuiAgent } from '../../../../shared/agent-launch/catalog/tui-agent-config'
import type { TaskConsoleCCSwitchProvider } from '../../../../shared/task-console/task-console-types'
import { TASK_CONSOLE_CC_SWITCH_SOURCE } from '../../../../shared/task-console/task-console-env-overrides'
import {
  TaskConsoleLocalPresetModelSelect,
  TaskConsolePresetModelSelect
} from './TaskConsolePresetModelSelect'

export type TaskConsoleCredentialDraft = {
  credentialMode: 'cc-switch' | 'native' | 'manual'
  apiKey: string
  authToken: string
  baseUrl: string
  configDir: string
  ccSwitchProvider: string
}

export function taskConsoleCredentialDraft(
  env?: Record<string, string>
): TaskConsoleCredentialDraft {
  return {
    credentialMode: env?.[TASK_CONSOLE_CC_SWITCH_SOURCE]
      ? 'cc-switch'
      : env?.ANTHROPIC_BASE_URL || env?.ANTHROPIC_API_KEY || env?.ANTHROPIC_AUTH_TOKEN
        ? 'manual'
        : 'native',
    ccSwitchProvider:
      env?.[TASK_CONSOLE_CC_SWITCH_SOURCE] === 'claude-live-config'
        ? ''
        : (env?.[TASK_CONSOLE_CC_SWITCH_SOURCE] ?? ''),
    apiKey: env?.ANTHROPIC_API_KEY ?? '',
    authToken: env?.ANTHROPIC_AUTH_TOKEN ?? '',
    baseUrl: env?.ANTHROPIC_BASE_URL ?? '',
    configDir: env?.CLAUDE_CONFIG_DIR ?? ''
  }
}

export function taskConsoleCredentialOverrides(
  agent: string,
  model: string,
  {
    credentialMode,
    baseUrl,
    apiKey,
    authToken,
    configDir,
    ccSwitchProvider
  }: TaskConsoleCredentialDraft
): Record<string, string> {
  if (agent !== 'claude') {
    return {}
  }
  return {
    ...(credentialMode === 'cc-switch'
      ? { [TASK_CONSOLE_CC_SWITCH_SOURCE]: ccSwitchProvider.trim() }
      : {}),
    ...(credentialMode === 'manual' && baseUrl.trim()
      ? { ANTHROPIC_BASE_URL: baseUrl.trim() }
      : {}),
    ...(credentialMode === 'manual' && apiKey.trim() ? { ANTHROPIC_API_KEY: apiKey.trim() } : {}),
    ...(credentialMode === 'manual' && authToken.trim()
      ? { ANTHROPIC_AUTH_TOKEN: authToken.trim() }
      : {}),
    ...(configDir.trim() ? { CLAUDE_CONFIG_DIR: configDir.trim() } : {}),
    ...(model ? { ANTHROPIC_MODEL: model, CLAUDE_CODE_SUBAGENT_MODEL: model } : {})
  }
}

export function TaskConsoleCredentialSettings({
  agent,
  draft,
  change
}: {
  agent: string
  draft: TaskConsoleCredentialDraft & { defaultModel: string }
  change: (value: Partial<TaskConsoleCredentialDraft & { defaultModel: string }>) => void
}): React.JSX.Element {
  const t = useTranslate()
  const modelProps = {
    value: draft.defaultModel,
    change: (defaultModel: string) => change({ defaultModel })
  }
  if (agent !== 'claude') {
    const hint =
      agent === 'dsh'
        ? t(
            'settings.taskConsole.credentialsDsh',
            'Uses the DSH configuration on this computer. CC Switch is not read directly.'
          )
        : t(
            'settings.taskConsole.credentialsNativeHint',
            'Uses the local CLI account or provider configuration selected by Orca. If CC Switch manages it, make sure it writes to the same CLI configuration directory.'
          )
    return (
      <div className="grid items-start gap-3 sm:grid-cols-2">
        <p className="text-xs text-muted-foreground">{hint}</p>
        {isTuiAgent(agent) ? (
          <TaskConsoleLocalPresetModelSelect agent={agent} {...modelProps} />
        ) : (
          <TaskConsolePresetModelSelect models={[]} {...modelProps} />
        )}
      </div>
    )
  }
  return (
    <fieldset className="grid min-w-0 items-start gap-3 rounded-md border border-border p-3 sm:grid-cols-2 md:grid-cols-3">
      <legend className="px-1 text-sm">
        {t('settings.taskConsole.providerAndModel', 'Provider and model')}
      </legend>
      <label className="grid min-w-0 gap-1.5 text-sm">
        {t('settings.taskConsole.credentials', 'Credential source')}
        <select
          className="h-9 min-w-0 rounded-md border border-input bg-background px-2 text-sm"
          value={draft.credentialMode}
          onChange={(event) => {
            const value = event.target.value
            if (value === 'native' || value === 'manual' || value === 'cc-switch') {
              change({ credentialMode: value, defaultModel: '' })
            }
          }}
        >
          <option value="cc-switch">
            {t('settings.taskConsole.credentialsCcSwitch', 'CC Switch (direct provider)')}
          </option>
          <option value="native">
            {t('settings.taskConsole.credentialsNative', 'Orca / native CLI account')}
          </option>
          <option value="manual">{t('settings.taskConsole.gateway', 'Claude gateway')}</option>
        </select>
      </label>
      {draft.credentialMode === 'cc-switch' ? (
        <TaskConsoleCCSwitchSelect
          value={draft.ccSwitchProvider}
          onChange={(id) => change({ ccSwitchProvider: id, defaultModel: '' })}
          model={modelProps}
        />
      ) : null}
      {draft.credentialMode === 'manual' ? (
        <>
          <label className="grid gap-1.5 text-sm md:col-span-2">
            ANTHROPIC_BASE_URL
            <Input
              data-testid="profile-base-url-input"
              type="url"
              value={draft.baseUrl}
              onChange={(e) => change({ baseUrl: e.target.value, defaultModel: '' })}
            />
          </label>
          <label className="grid gap-1.5 text-sm">
            ANTHROPIC_API_KEY
            <Input
              data-testid="profile-api-key-input"
              type="password"
              autoComplete="off"
              value={draft.apiKey}
              onChange={(e) => change({ apiKey: e.target.value })}
            />
          </label>
          <label className="grid gap-1.5 text-sm">
            ANTHROPIC_AUTH_TOKEN
            <Input
              data-testid="profile-auth-token-input"
              type="password"
              autoComplete="off"
              value={draft.authToken}
              onChange={(e) => change({ authToken: e.target.value })}
            />
          </label>
        </>
      ) : null}
      {draft.credentialMode === 'native' ? (
        draft.configDir.trim() ? (
          <TaskConsolePresetModelSelect models={[]} {...modelProps} />
        ) : (
          <TaskConsoleLocalPresetModelSelect agent="claude" {...modelProps} />
        )
      ) : null}
      <label className="grid gap-1.5 text-sm">
        CLAUDE_CONFIG_DIR
        <Input
          value={draft.configDir}
          onChange={(e) =>
            change({
              configDir: e.target.value,
              ...(draft.credentialMode === 'native' && { defaultModel: '' })
            })
          }
          placeholder={
            draft.credentialMode === 'cc-switch'
              ? t('settings.taskConsole.credentialsDefaultDir', 'Optional; defaults to ~/.claude')
              : t(
                  'settings.taskConsole.configDirectory',
                  'Absolute path to a separate Claude configuration directory'
                )
          }
        />
      </label>
      {draft.credentialMode === 'manual' ? (
        <>
          <TaskConsolePresetModelSelect models={[]} {...modelProps} />
          <p className="self-end text-xs text-destructive md:col-span-2">
            {t(
              'settings.taskConsole.credentialsManualWarning',
              'Legacy mode stores the key unencrypted in the local preset database. Prefer CC Switch.'
            )}
          </p>
        </>
      ) : null}
    </fieldset>
  )
}

function TaskConsoleCCSwitchSelect({
  value,
  onChange,
  model
}: {
  value: string
  onChange: (id: string) => void
  model: { value: string; change: (value: string) => void }
}): React.JSX.Element {
  const t = useTranslate()
  const [providers, setProviders] = useState<TaskConsoleCCSwitchProvider[]>([])
  const [loading, setLoading] = useState(true)
  const [unavailable, setUnavailable] = useState(false)
  const [refresh, setRefresh] = useState(0)
  const [catalog, setCatalog] = useState<{ id: string; refresh: number; models: string[] }>()
  useEffect(() => {
    let canceled = false
    const api = window.api?.taskConsole?.listCCSwitchProviders
    if (!api) {
      setUnavailable(true)
      setLoading(false)
      return
    }
    void api().then(
      (rows) => {
        if (!canceled) {
          setProviders(rows)
          setUnavailable(false)
          setLoading(false)
        }
      },
      () => {
        if (!canceled) {
          setProviders([])
          setUnavailable(true)
          setLoading(false)
        }
      }
    )
    return () => {
      canceled = true
    }
  }, [refresh])
  const provider = providers.find((row) => row.id === value)
  const providerId = provider?.id
  useEffect(() => {
    const listModels = window.api?.taskConsole?.listCCSwitchCatalogModels
    if (!providerId || !listModels || loading) {
      return
    }
    let canceled = false
    const finish = (models: string[]): void => {
      if (!canceled) {
        setCatalog({ id: providerId, refresh, models })
      }
    }
    void listModels(providerId).then(finish, () => finish([]))
    return () => {
      canceled = true
    }
  }, [providerId, loading, refresh])
  const listed = catalog?.id === providerId && catalog?.refresh === refresh ? catalog : undefined
  const models = [...new Set([...(provider?.models ?? []), ...(listed?.models ?? [])])]
  return (
    <>
      <label className="grid min-w-0 gap-1.5 text-sm">
        {t('settings.taskConsole.credentialsProvider', 'CC Switch provider')}
        <select
          className="h-9 min-w-0 rounded-md border border-input bg-background px-2 text-sm"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          required
          disabled={loading}
        >
          <option value="">
            {t('settings.taskConsole.credentialsPickProvider', 'Select a provider')}
          </option>
          {value && !provider ? <option value={value}>{value}</option> : null}
          {providers.map((provider) => (
            <option value={provider.id} key={provider.id}>
              {provider.name}
            </option>
          ))}
        </select>
      </label>
      <TaskConsolePresetModelSelect
        {...model}
        models={models.map((id) => ({ id }))}
        providerDefault={provider?.defaultModel}
        disabled={loading || !provider}
        loading={Boolean(provider && !listed && window.api?.taskConsole?.listCCSwitchCatalogModels)}
      />
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 sm:col-span-2 md:col-start-2 md:row-start-2">
        <Button
          type="button"
          size="inlineText"
          variant="link"
          disabled={loading}
          onClick={() => {
            setLoading(true)
            setRefresh((version) => version + 1)
          }}
        >
          {t('settings.taskConsole.credentialsRefresh', 'Refresh providers')}
        </Button>
        <p className="text-xs text-muted-foreground">
          {unavailable
            ? t(
                'settings.taskConsole.credentialsUnavailable',
                'Cannot read the local CC Switch database.'
              )
            : t(
                'settings.taskConsole.credentialsCcHint',
                'Reads the selected provider directly from CC Switch at launch. No switching, sync or copied credentials. Direct Anthropic-compatible providers only.'
              )}
        </p>
      </div>
    </>
  )
}
