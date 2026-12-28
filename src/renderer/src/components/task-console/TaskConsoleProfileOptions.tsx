import { useEffect, useState } from 'react'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import type {
  TaskConsoleAgentProfile,
  TaskConsoleEffortLevel,
  TaskConsolePermissionMode
} from '../../../../shared/task-console/task-console-types'
import { DEFAULT_TASK_CONSOLE_AVATAR } from '../../../../shared/task-console/task-console-avatar'
import { DEFAULT_CONSOLE_AGENTS } from './task-console-route-candidates'
import { useTaskConsoleStore } from './task-console-store'
import { useTaskConsoleMasterOptions } from './use-task-console-master-options'
import {
  taskConsoleCredentialDraft,
  type TaskConsoleCredentialDraft
} from './TaskConsoleCredentialSettings'
import { TaskConsoleCollaborationSettings } from './TaskConsoleCollaborationSettings'

export type PresetDraft = TaskConsoleCredentialDraft & {
  id: string | null
  avatar: string
  handle: string
  displayName: string
  baseAgent: string
  defaultModel: string
  effort: TaskConsoleEffortLevel
  permissionMode: TaskConsolePermissionMode
  promptMdPath: string
  systemPrompt: string
}

export function presetDraft(profile?: TaskConsoleAgentProfile): PresetDraft {
  return {
    id: profile?.id ?? null,
    avatar: profile?.avatar ?? DEFAULT_TASK_CONSOLE_AVATAR,
    handle: profile?.handle ?? '',
    displayName: profile?.displayName ?? '',
    baseAgent: profile?.baseAgent ?? 'claude',
    defaultModel: profile?.defaultModel ?? '',
    effort: profile?.effort ?? '',
    permissionMode: profile?.permissionMode ?? 'default',
    ...taskConsoleCredentialDraft(profile?.envOverrides),
    promptMdPath: profile?.promptMdPath ?? '',
    systemPrompt: profile?.systemPrompt ?? ''
  }
}

export function TaskConsoleProfileOptions(): React.JSX.Element {
  const t = useTranslate()
  const profiles = useTaskConsoleStore((state) => state.profiles)
  const routingConfig = useTaskConsoleStore((state) => state.routingConfig)
  const saveRoutingConfig = useTaskConsoleStore((state) => state.saveRoutingConfig)
  const [globalPromptContent, setGlobalPromptContent] = useState('')
  const [globalPromptPath, setGlobalPromptPath] = useState('')
  const [balancedProfileId, setBalancedProfileId] = useState(routingConfig.balancedProfileId ?? '')
  const [flagshipProfileId, setFlagshipProfileId] = useState(routingConfig.flagshipProfileId ?? '')
  const [aiGitInitAgent, setAiGitInitAgent] = useState(routingConfig.aiGitInitAgent ?? '')
  const [aiGitInitModel, setAiGitInitModel] = useState(routingConfig.aiGitInitModel ?? '')
  const [concurrency, setConcurrency] = useState(String(routingConfig.planConcurrency ?? 2))
  const [savingRouting, setSavingRouting] = useState(false)
  const [savingGlobal, setSavingGlobal] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const aiGitInitOptions = useTaskConsoleMasterOptions(
    {
      masterAgent: aiGitInitAgent || 'claude',
      masterModel: aiGitInitAgent ? aiGitInitModel || null : null,
      masterEffort: null
    },
    profiles
  )
  const aiGitInitDefaultModel =
    aiGitInitOptions.selection.profile?.defaultModel || aiGitInitOptions.providerDefaultModel
  const aiGitInitAgentMissing = Boolean(
    aiGitInitAgent &&
    !profiles.some(({ handle }) => handle.toLowerCase() === aiGitInitAgent.toLowerCase()) &&
    !DEFAULT_CONSOLE_AGENTS.some((agent) => agent === aiGitInitAgent.toLowerCase())
  )

  useEffect(() => {
    const api = window.api?.taskConsole
    if (!api) {
      return
    }
    const onError = (reason: unknown): void => {
      setError(reason instanceof Error ? reason.message : String(reason))
    }
    void api.getGlobalPrompt().then((config) => {
      setGlobalPromptPath(config.globalPromptMdPath)
      setGlobalPromptContent(config.globalPromptContent)
    }, onError)
    void api.getRoutingConfig().then((config) => {
      setBalancedProfileId(config.balancedProfileId ?? '')
      setFlagshipProfileId(config.flagshipProfileId ?? '')
      setAiGitInitAgent(config.aiGitInitAgent ?? '')
      setAiGitInitModel(config.aiGitInitModel ?? '')
      setConcurrency(String(config.planConcurrency ?? 2))
    }, onError)
  }, [])

  return (
    <>
      <div
        data-testid="routing-model-config-section"
        className="space-y-3 border-t border-border pt-4"
      >
        <h3 className="text-sm font-medium">
          {t('settings.taskConsole.workflowPresets', 'Master presets')}
        </h3>
        <div className="grid gap-3 sm:grid-cols-2">
          {(
            [
              [
                t(
                  'settings.taskConsole.workflowBalanced',
                  'Balanced preset (master for new collections)'
                ),
                balancedProfileId,
                setBalancedProfileId
              ],
              [
                t(
                  'settings.taskConsole.workflowFlagship',
                  'Flagship preset (planning and discussion)'
                ),
                flagshipProfileId,
                setFlagshipProfileId
              ]
            ] as const
          ).map(([label, value, setValue]) => (
            <div key={label} className="space-y-1">
              <div className="text-xs text-muted-foreground">{label}</div>
              <Select
                value={value || 'unset'}
                onValueChange={(id) => setValue(id === 'unset' ? '' : id)}
              >
                <SelectTrigger size="sm" aria-label={label} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent position="popper">
                  <SelectItem value="unset">
                    {t('settings.taskConsole.workflowUnset', 'Not selected')}
                  </SelectItem>
                  {value && !profiles.some(({ id }) => id === value) ? (
                    <SelectItem value={value} disabled>
                      {t('settings.taskConsole.workflowMissingPreset', 'Preset deleted')}
                    </SelectItem>
                  ) : null}
                  {profiles.map(({ id, handle, baseAgent, defaultModel }) => (
                    <SelectItem key={id} value={id}>
                      @{handle} · {baseAgent} ·{' '}
                      {defaultModel ||
                        t('settings.taskConsole.workflowProviderDefault', 'Provider default')}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <div className="text-xs text-muted-foreground">
              {t('settings.taskConsole.env.aiSettingsAgent', 'AI Git setup Agent or preset')}
            </div>
            <Select
              value={aiGitInitAgent || 'unset'}
              onValueChange={(value) => {
                setAiGitInitAgent(value === 'unset' ? '' : value)
                setAiGitInitModel('')
              }}
            >
              <SelectTrigger
                size="sm"
                data-testid="routing-ai-git-init-agent-select"
                aria-label={t(
                  'settings.taskConsole.env.aiSettingsAgent',
                  'AI Git setup Agent or preset'
                )}
                className="w-full"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent position="popper">
                <SelectItem value="unset">
                  {t('settings.taskConsole.env.aiFollowMaster', 'Follow current master')}
                </SelectItem>
                {aiGitInitAgentMissing ? (
                  <SelectItem value={aiGitInitAgent} disabled>
                    {t('settings.taskConsole.workflowMissingPreset', 'Preset deleted')}
                  </SelectItem>
                ) : null}
                {profiles.length > 0 ? (
                  <SelectGroup>
                    <SelectLabel>
                      {t('settings.taskConsole.groupForm.masterPreset', 'Master preset')}
                    </SelectLabel>
                    {profiles.map(({ id, handle, baseAgent, defaultModel }) => (
                      <SelectItem key={id} value={handle}>
                        @{handle} · {baseAgent} ·{' '}
                        {defaultModel ||
                          t('settings.taskConsole.workflowProviderDefault', 'Provider default')}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                ) : null}
                <SelectGroup>
                  <SelectLabel>
                    {t('settings.taskConsole.groupForm.masterAgentList', 'Master Agent')}
                  </SelectLabel>
                  {DEFAULT_CONSOLE_AGENTS.map((agent) => (
                    <SelectItem key={agent} value={agent}>
                      {agent}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <div className="text-xs text-muted-foreground">
              {t('settings.taskConsole.env.aiSettingsModel', 'AI Git setup model')}
            </div>
            <Select
              disabled={!aiGitInitAgent}
              value={aiGitInitAgent && aiGitInitModel ? `model:${aiGitInitModel}` : 'default'}
              onValueChange={(value) =>
                setAiGitInitModel(value === 'default' ? '' : value.slice('model:'.length))
              }
            >
              <SelectTrigger
                size="sm"
                data-testid="routing-ai-git-init-model-select"
                aria-label={t('settings.taskConsole.env.aiSettingsModel', 'AI Git setup model')}
                className="w-full"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent position="popper">
                <SelectItem value="default">
                  {!aiGitInitAgent
                    ? t('settings.taskConsole.env.aiFollowMaster', 'Follow current master')
                    : aiGitInitDefaultModel
                      ? t(
                          'settings.taskConsole.env.aiDefaultModelWithHint',
                          'Default ({{model}})',
                          {
                            model: aiGitInitDefaultModel
                          }
                        )
                      : t('settings.taskConsole.env.aiDefaultModel', 'Default model')}
                </SelectItem>
                {aiGitInitAgent
                  ? aiGitInitOptions.models.map((item) => (
                      <SelectItem key={item.id} value={`model:${item.id}`}>
                        {item.label}
                      </SelectItem>
                    ))
                  : null}
                {aiGitInitAgent && aiGitInitOptions.loadingModels ? (
                  <div className="px-2 py-1 text-[11px] text-muted-foreground">
                    {t('settings.taskConsole.loadingModels', 'Loading models…')}
                  </div>
                ) : null}
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <label className="space-y-1 text-xs text-muted-foreground">
            {t('settings.taskConsole.workflowConcurrency', 'Concurrent tasks per collection (1–8)')}
            <Input
              type="number"
              min={1}
              max={8}
              value={concurrency}
              className="w-24"
              onChange={(event) => setConcurrency(event.target.value)}
            />
          </label>
          <Button
            data-testid="routing-config-save-btn"
            type="button"
            variant="outline"
            size="sm"
            disabled={savingRouting || !/^[1-8]$/.test(concurrency)}
            onClick={async () => {
              setError(null)
              setSavingRouting(true)
              try {
                await saveRoutingConfig({
                  balancedProfileId: balancedProfileId || null,
                  flagshipProfileId: flagshipProfileId || null,
                  aiGitInitAgent: aiGitInitAgent || null,
                  aiGitInitModel: aiGitInitAgent ? aiGitInitModel || null : null,
                  planConcurrency: Number(concurrency)
                })
              } catch (reason) {
                setError(reason instanceof Error ? reason.message : String(reason))
              }
              setSavingRouting(false)
            }}
          >
            {savingRouting
              ? t('settings.taskConsole.workflowSaving', 'Saving…')
              : t('settings.taskConsole.workflowSavePresets', 'Save master presets')}
          </Button>
        </div>
      </div>

      <TaskConsoleCollaborationSettings />

      {/* Tier 3: Global fallback GLOBAL_AGENTS.md editor */}
      <div className="mt-5 border-t border-border pt-4 text-xs">
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <span className="font-medium text-foreground">
            {t(
              'settings.taskConsole.globalPrompt',
              'Global fallback instructions (GLOBAL_AGENTS.md)'
            )}
          </span>
          <span className="truncate font-mono text-[10px] text-muted-foreground">
            {globalPromptPath}
          </span>
        </div>
        <textarea
          data-testid="global-prompt-md-textarea"
          rows={3}
          value={globalPromptContent}
          onChange={(e) => setGlobalPromptContent(e.target.value)}
          placeholder={t(
            'settings.taskConsole.globalPromptPlaceholder',
            'Example: Run tests before completing a task.'
          )}
          className="w-full rounded-lg border border-border bg-background p-2.5 text-xs outline-none focus:border-primary"
        />
        <div className="mt-1.5 flex justify-end">
          <button
            data-testid="global-prompt-save-btn"
            type="button"
            disabled={savingGlobal}
            onClick={async () => {
              if (!window.api?.taskConsole) {
                return
              }
              setSavingGlobal(true)
              try {
                await window.api.taskConsole.saveGlobalPrompt({ content: globalPromptContent })
              } catch (reason) {
                setError(reason instanceof Error ? reason.message : String(reason))
              }
              setSavingGlobal(false)
            }}
            className="rounded-md border border-border bg-background px-3 py-1 text-xs font-medium text-foreground hover:bg-accent disabled:opacity-40"
          >
            {savingGlobal
              ? t('settings.taskConsole.saving', 'Saving…')
              : t('settings.taskConsole.saveGlobal', 'Save global instructions')}
          </button>
        </div>
      </div>

      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </>
  )
}
