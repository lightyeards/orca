import { useEffect, useState } from 'react'
import { Input } from '@/components/ui/input'
import { useTranslate } from '@/i18n/use-translate'
import type { TaskConsoleCCSwitchProvider } from '../../../../shared/task-console/task-console-types'
import { TASK_CONSOLE_CC_SWITCH_SOURCE } from '../../../../shared/task-console/task-console-env-overrides'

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
  draft: TaskConsoleCredentialDraft
  change: (value: Partial<TaskConsoleCredentialDraft>) => void
}): React.JSX.Element {
  const t = useTranslate()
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
    return <p className="text-xs text-muted-foreground">{hint}</p>
  }
  return (
    <fieldset className="grid gap-3 rounded-md border border-border p-3 sm:grid-cols-2">
      <legend className="px-1 text-sm">
        {t('settings.taskConsole.credentials', 'Credential source')}
      </legend>
      <label className="grid gap-1.5 text-sm sm:col-span-2">
        {t('settings.taskConsole.credentials', 'Credential source')}
        <select
          className="h-9 rounded-md border border-input bg-background px-2 text-sm"
          value={draft.credentialMode}
          onChange={(event) => {
            const value = event.target.value
            if (value === 'native' || value === 'manual' || value === 'cc-switch') {
              change({ credentialMode: value })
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
          onChange={(id) => change({ ccSwitchProvider: id })}
        />
      ) : null}
      {draft.credentialMode === 'manual' ? (
        <>
          <p className="text-xs text-destructive sm:col-span-2">
            {t(
              'settings.taskConsole.credentialsManualWarning',
              'Legacy mode stores the key unencrypted in the local preset database. Prefer CC Switch.'
            )}
          </p>
          <label className="grid gap-1.5 text-sm sm:col-span-2">
            ANTHROPIC_BASE_URL
            <Input
              data-testid="profile-base-url-input"
              type="url"
              value={draft.baseUrl}
              onChange={(e) => change({ baseUrl: e.target.value })}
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
      <label className="grid gap-1.5 text-sm sm:col-span-2">
        CLAUDE_CONFIG_DIR
        <Input
          value={draft.configDir}
          onChange={(e) => change({ configDir: e.target.value })}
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
    </fieldset>
  )
}

function TaskConsoleCCSwitchSelect({
  value,
  onChange
}: {
  value: string
  onChange: (id: string) => void
}): React.JSX.Element {
  const t = useTranslate()
  const [providers, setProviders] = useState<TaskConsoleCCSwitchProvider[]>([])
  const [loading, setLoading] = useState(true)
  const [unavailable, setUnavailable] = useState(false)
  const [refresh, setRefresh] = useState(0)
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
  const missing = value && !providers.some((provider) => provider.id === value)
  return (
    <div className="space-y-2 sm:col-span-2">
      <label className="grid gap-1.5 text-sm">
        {t('settings.taskConsole.credentialsProvider', 'Claude provider saved in CC Switch')}
        <select
          className="h-9 rounded-md border border-input bg-background px-2 text-sm"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          required
          disabled={loading}
        >
          <option value="">
            {t('settings.taskConsole.credentialsPickProvider', 'Select a provider')}
          </option>
          {missing ? <option value={value}>{value}</option> : null}
          {providers.map((provider) => (
            <option value={provider.id} key={provider.id}>
              {provider.name}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        className="text-xs text-primary underline-offset-2 hover:underline"
        disabled={loading}
        onClick={() => {
          setLoading(true)
          setRefresh((version) => version + 1)
        }}
      >
        {t('settings.taskConsole.credentialsRefresh', 'Refresh providers')}
      </button>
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
  )
}
