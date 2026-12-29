import { useEffect, useMemo, useState } from 'react'
import { Plus, RefreshCw, ShieldCheck, Zap } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { useTranslate } from '@/i18n/use-translate'
import {
  clampHighQuotaMaxRounds,
  clampStandardQuotaMaxRounds,
  normalizeEndpointHost,
  resolveProfileQuotaTier
} from '../../../../shared/task-console/task-console-quota'
import type { TaskConsolePlanAcceptanceMode } from '../../../../shared/task-console/task-console-types'
import { clampStallThresholdSec } from './task-console-stall-watchdog'
import { useTaskConsoleStore } from './task-console-store'

export function TaskConsoleCollaborationSettings(): React.JSX.Element {
  const t = useTranslate()
  const profiles = useTaskConsoleStore((state) => state.profiles)
  const routingConfig = useTaskConsoleStore((state) => state.routingConfig)
  const endpointGroups = useTaskConsoleStore((state) => state.ccSwitchEndpointGroups)
  const loadCCSwitchEndpointGroups = useTaskConsoleStore(
    (state) => state.loadCCSwitchEndpointGroups
  )
  const saveRoutingConfig = useTaskConsoleStore((state) => state.saveRoutingConfig)

  const [highQuotaEndpoints, setHighQuotaEndpoints] = useState<string[]>(
    routingConfig.highQuotaEndpoints ?? []
  )
  const [customHost, setCustomHost] = useState('')
  const [verifierProfileId, setVerifierProfileId] = useState(routingConfig.verifierProfileId ?? '')
  const [summarizerProfileId, setSummarizerProfileId] = useState(
    routingConfig.decisionSummarizerProfileId ?? ''
  )
  const [acceptanceMode, setAcceptanceMode] = useState<TaskConsolePlanAcceptanceMode>(
    routingConfig.planDefaultAcceptanceMode ?? 'manual'
  )
  const [highRounds, setHighRounds] = useState(
    String(clampHighQuotaMaxRounds(routingConfig.highQuotaMaxRounds))
  )
  const [standardRounds, setStandardRounds] = useState(
    String(clampStandardQuotaMaxRounds(routingConfig.standardMaxRounds))
  )
  const [stallSec, setStallSec] = useState(
    String(clampStallThresholdSec(routingConfig.stallThresholdSec))
  )
  const [refreshing, setRefreshing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    void loadCCSwitchEndpointGroups()
  }, [loadCCSwitchEndpointGroups])

  useEffect(() => {
    setHighQuotaEndpoints(routingConfig.highQuotaEndpoints ?? [])
    setVerifierProfileId(routingConfig.verifierProfileId ?? '')
    setSummarizerProfileId(routingConfig.decisionSummarizerProfileId ?? '')
    setAcceptanceMode(routingConfig.planDefaultAcceptanceMode ?? 'manual')
    setHighRounds(String(clampHighQuotaMaxRounds(routingConfig.highQuotaMaxRounds)))
    setStandardRounds(String(clampStandardQuotaMaxRounds(routingConfig.standardMaxRounds)))
    setStallSec(String(clampStallThresholdSec(routingConfig.stallThresholdSec)))
  }, [routingConfig])

  const highSet = useMemo(
    () =>
      new Set(
        highQuotaEndpoints
          .map((host) => normalizeEndpointHost(host))
          .filter((host): host is string => Boolean(host))
      ),
    [highQuotaEndpoints]
  )

  const allHosts = useMemo(() => {
    const known = new Set(endpointGroups.map((group) => group.endpointHost))
    const customOnly = [...highSet].filter((host) => !known.has(host))
    return {
      discovered: endpointGroups,
      customOnly
    }
  }, [endpointGroups, highSet])

  const previewConfig = useMemo(
    () => ({
      ...routingConfig,
      highQuotaEndpoints
    }),
    [highQuotaEndpoints, routingConfig]
  )

  const toggleHost = (host: string, enabled: boolean): void => {
    const normalized = normalizeEndpointHost(host)
    if (!normalized) {
      return
    }
    setHighQuotaEndpoints((current) => {
      const filtered = current.filter((item) => normalizeEndpointHost(item) !== normalized)
      return enabled ? [...filtered, normalized] : filtered
    })
  }

  const addCustomHost = (): void => {
    const normalized = normalizeEndpointHost(customHost)
    if (!normalized) {
      setError(
        t(
          'settings.taskConsole.collab.invalidHost',
          'Enter a valid endpoint domain, such as opencode.ai.'
        )
      )
      return
    }
    setError(null)
    toggleHost(normalized, true)
    setCustomHost('')
  }

  const validHighRounds = /^(?:[1-9]|10)$/.test(highRounds)
  const validStandardRounds = /^[0-5]$/.test(standardRounds)
  const parsedStallSec = Number(stallSec)
  const validStallSec = /^\d+$/.test(stallSec) && parsedStallSec >= 60 && parsedStallSec <= 1800

  const save = async (): Promise<void> => {
    if (!validHighRounds || !validStandardRounds || !validStallSec) {
      return
    }
    setError(null)
    setSaving(true)
    try {
      await saveRoutingConfig({
        highQuotaEndpoints,
        verifierProfileId: verifierProfileId || null,
        decisionSummarizerProfileId: summarizerProfileId || null,
        planDefaultAcceptanceMode: acceptanceMode,
        highQuotaMaxRounds: Number(highRounds),
        standardMaxRounds: Number(standardRounds),
        stallThresholdSec: parsedStallSec
      })
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    }
    setSaving(false)
  }

  return (
    <div data-testid="task-console-collab-settings" className="flex min-h-0 flex-1 flex-col">
      <div className="scrollbar-sleek min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
        <div className="space-y-3 rounded-lg border border-border bg-card p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-0.5">
              <h3 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                <Zap className="size-4 text-status-success" aria-hidden="true" />
                {t(
                  'settings.taskConsole.collab.title',
                  'High-quota endpoints & collaboration verification'
                )}
              </h3>
              <p className="text-xs text-muted-foreground">
                {t(
                  'settings.taskConsole.collab.description',
                  'Read-only aggregation from local CC Switch providers by endpoint domain. Enabling a domain automatically marks all matching presets for fuller collaboration and automated verification.'
                )}
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="xs"
              disabled={refreshing}
              onClick={async () => {
                setRefreshing(true)
                await loadCCSwitchEndpointGroups()
                setRefreshing(false)
              }}
            >
              <RefreshCw className="size-3" aria-hidden="true" />
              {t('settings.taskConsole.collab.refreshEndpoints', 'Refresh CC Switch')}
            </Button>
          </div>

          <div className="space-y-2 rounded-lg border border-border bg-muted/20 p-3">
            {allHosts.discovered.length === 0 && allHosts.customOnly.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                {t(
                  'settings.taskConsole.collab.noEndpoints',
                  'No CC Switch endpoints detected on this machine. You can add a domain manually below.'
                )}
              </p>
            ) : (
              <ul className="divide-y divide-border/70">
                {allHosts.discovered.map((group) => {
                  const checked = highSet.has(group.endpointHost)
                  const appTypes = [...new Set(group.channels.map((channel) => channel.appType))]
                  return (
                    <li
                      key={group.endpointHost}
                      data-testid={`collab-endpoint-${group.endpointHost}`}
                      className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-xs font-semibold text-foreground">
                            {group.endpointHost}
                          </span>
                          {checked ? (
                            <span className="rounded-full bg-status-success-background px-1.5 py-0.5 text-[10px] font-medium text-status-success">
                              {t('settings.taskConsole.collab.highQuotaBadge', 'High-quota')}
                            </span>
                          ) : null}
                          {appTypes.map((appType) => (
                            <span
                              key={appType}
                              className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground"
                            >
                              {appType}
                            </span>
                          ))}
                        </div>
                        <p className="truncate text-[11px] text-muted-foreground">
                          {t(
                            'settings.taskConsole.collab.endpointSummary',
                            'Providers: {{providers}} ({{count}} channel configs)',
                            {
                              providers: group.providerNames.join(', '),
                              count: group.channels.length
                            }
                          )}
                        </p>
                      </div>
                      <Switch
                        aria-label={t(
                          'settings.taskConsole.collab.toggleEndpoint',
                          'Mark {{host}} as high-quota',
                          { host: group.endpointHost }
                        )}
                        checked={checked}
                        onCheckedChange={(next) => toggleHost(group.endpointHost, next)}
                      />
                    </li>
                  )
                })}
                {allHosts.customOnly.map((host) => (
                  <li
                    key={host}
                    data-testid={`collab-endpoint-${host}`}
                    className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0"
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-xs font-semibold text-foreground">
                        {host}
                      </span>
                      <span className="rounded-full bg-status-success-background px-1.5 py-0.5 text-[10px] font-medium text-status-success">
                        {t('settings.taskConsole.collab.highQuotaBadge', 'High-quota')}
                      </span>
                    </div>
                    <Switch
                      aria-label={t(
                        'settings.taskConsole.collab.toggleEndpoint',
                        'Mark {{host}} as high-quota',
                        { host }
                      )}
                      checked
                      onCheckedChange={(next) => toggleHost(host, next)}
                    />
                  </li>
                ))}
              </ul>
            )}
            <div className="flex items-center gap-2 pt-1">
              <Input
                data-testid="collab-custom-host-input"
                value={customHost}
                onChange={(event) => setCustomHost(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    addCustomHost()
                  }
                }}
                placeholder={t(
                  'settings.taskConsole.collab.customHostPlaceholder',
                  'Add endpoint domain manually (e.g. opencode.ai)'
                )}
                className="flex-1"
              />
              <Button type="button" variant="outline" size="sm" onClick={addCustomHost}>
                <Plus className="size-3.5" aria-hidden="true" />
                {t('settings.taskConsole.collab.addHost', 'Add domain')}
              </Button>
            </div>
          </div>
        </div>

        <div className="space-y-3 rounded-lg border border-border bg-card p-4">
          <h3 className="text-sm font-semibold text-foreground">
            {t(
              'settings.taskConsole.settingsNav.verificationLimitsCard',
              'Auto-acceptance & collaboration limits'
            )}
          </h3>
          <div className="grid gap-3 sm:grid-cols-2">
            {(
              [
                [
                  'verifier',
                  t(
                    'settings.taskConsole.collab.verifierPreset',
                    'Independent Verifier preset (@plan auto-acceptance)'
                  ),
                  verifierProfileId,
                  setVerifierProfileId
                ],
                [
                  'summarizer',
                  t(
                    'settings.taskConsole.collab.summarizerPreset',
                    'Confirmation Ledger distillation preset'
                  ),
                  summarizerProfileId,
                  setSummarizerProfileId
                ]
              ] as const
            ).map(([key, label, value, setValue]) => (
              <div key={key} className="space-y-1.5">
                <div className="text-xs text-muted-foreground">{label}</div>
                <Select
                  value={value || 'auto'}
                  onValueChange={(next) => setValue(next === 'auto' ? '' : next)}
                >
                  <SelectTrigger
                    size="sm"
                    data-testid={`collab-${key}-select`}
                    aria-label={label}
                    className="w-full"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent position="popper">
                    <SelectItem value="auto">
                      {t(
                        'settings.taskConsole.collab.autoHighQuota',
                        'Auto (prefer high-quota preset)'
                      )}
                    </SelectItem>
                    {value && !profiles.some(({ id }) => id === value) ? (
                      <SelectItem value={value} disabled>
                        {t('settings.taskConsole.workflowMissingPreset', 'Preset deleted')}
                      </SelectItem>
                    ) : null}
                    {profiles.map((profile) => {
                      const quota = resolveProfileQuotaTier(profile, previewConfig, endpointGroups)
                      return (
                        <SelectItem key={profile.id} value={profile.id}>
                          @{profile.handle} · {profile.defaultModel || profile.baseAgent}
                          {quota.tier === 'high'
                            ? ` · ${t('settings.taskConsole.collab.highQuotaBadge', 'High-quota')}`
                            : ''}
                        </SelectItem>
                      )
                    })}
                  </SelectContent>
                </Select>
              </div>
            ))}

            <div className="space-y-1.5">
              <div className="text-xs text-muted-foreground">
                {t(
                  'settings.taskConsole.collab.defaultAcceptance',
                  'Default @plan acceptance mode'
                )}
              </div>
              <Select
                value={acceptanceMode}
                onValueChange={(value) => {
                  if (value === 'verifier' || value === 'manual') {
                    setAcceptanceMode(value)
                  }
                }}
              >
                <SelectTrigger
                  size="sm"
                  data-testid="collab-acceptance-mode-select"
                  aria-label={t(
                    'settings.taskConsole.collab.defaultAcceptance',
                    'Default @plan acceptance mode'
                  )}
                  className="w-full"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent position="popper">
                  <SelectItem value="verifier">
                    {t(
                      'settings.taskConsole.collab.modeVerifier',
                      'Independent Verifier auto-acceptance'
                    )}
                  </SelectItem>
                  <SelectItem value="manual">
                    {t('settings.taskConsole.collab.modeManual', 'Manual acceptance per task')}
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="collab-stall-threshold-input"
                className="block text-xs text-muted-foreground"
              >
                {t('settings.taskConsole.collab.stallThreshold', 'Silent stall alert (60–1800s)')}
              </label>
              <Input
                id="collab-stall-threshold-input"
                data-testid="collab-stall-threshold-input"
                type="number"
                min={60}
                max={1800}
                value={stallSec}
                onChange={(event) => setStallSec(event.target.value)}
                className="w-full"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="collab-high-rounds-input"
                className="block text-xs text-muted-foreground"
              >
                {t('settings.taskConsole.collab.highRounds', 'High-quota max auto rounds (1–10)')}
              </label>
              <Input
                id="collab-high-rounds-input"
                data-testid="collab-high-rounds-input"
                type="number"
                min={1}
                max={10}
                value={highRounds}
                onChange={(event) => setHighRounds(event.target.value)}
                className="w-full"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="collab-standard-rounds-input"
                className="block text-xs text-muted-foreground"
              >
                {t('settings.taskConsole.collab.standardRounds', 'Standard max auto rounds (0–5)')}
              </label>
              <Input
                id="collab-standard-rounds-input"
                data-testid="collab-standard-rounds-input"
                type="number"
                min={0}
                max={5}
                value={standardRounds}
                onChange={(event) => setStandardRounds(event.target.value)}
                className="w-full"
              />
            </div>
          </div>
        </div>

        {error ? (
          <p role="alert" className="text-xs text-destructive">
            {error}
          </p>
        ) : null}
      </div>

      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-border bg-muted/20 px-5 py-3">
        <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
          <ShieldCheck className="size-3.5 text-primary" aria-hidden="true" />
          {t(
            'settings.taskConsole.collab.readOnlyHint',
            'Task Console only reads CC Switch metadata and never modifies cc-switch.db.'
          )}
        </span>
        <Button
          data-testid="collab-config-save-btn"
          type="button"
          size="sm"
          disabled={saving || !validHighRounds || !validStandardRounds || !validStallSec}
          onClick={() => void save()}
        >
          {saving
            ? t('settings.taskConsole.workflowSaving', 'Saving…')
            : t('settings.taskConsole.collab.saveButton', 'Save collaboration settings')}
        </Button>
      </div>
    </div>
  )
}
