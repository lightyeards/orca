import { useEffect, useState } from 'react'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { useTranslate } from '@/i18n/use-translate'
import type {
  TaskConsoleAgentProfile,
  TaskConsoleEffortLevel,
  TaskConsolePermissionMode
} from '../../../../shared/task-console/task-console-types'
import { DEFAULT_TASK_CONSOLE_AVATAR } from '../../../../shared/task-console/task-console-avatar'
import { DEFAULT_CONSOLE_AGENTS } from './task-console-dispatcher'
import { useTaskConsoleStore } from './task-console-store'
import {
  taskConsoleCredentialDraft,
  type TaskConsoleCredentialDraft
} from './TaskConsoleCredentialSettings'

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
  const [suggestAgent, setSuggestAgent] = useState(routingConfig.suggestAgent)
  const [suggestModel, setSuggestModel] = useState(routingConfig.suggestModel)
  const [autoAgent, setAutoAgent] = useState(routingConfig.autoAgent)
  const [autoModel, setAutoModel] = useState(routingConfig.autoModel)
  const [savingRouting, setSavingRouting] = useState(false)
  const [savingGlobal, setSavingGlobal] = useState(false)
  const [error, setError] = useState<string | null>(null)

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
      setSuggestAgent(config.suggestAgent)
      setSuggestModel(config.suggestModel)
      setAutoAgent(config.autoAgent)
      setAutoModel(config.autoModel)
    }, onError)
  }, [])

  return (
    <>
      {/* Separate model configuration for @suggest (flagship) vs @auto (fast/cheap) */}
      <div
        data-testid="routing-model-config-section"
        className="mt-5 space-y-2.5 border-t border-border pt-4 text-xs"
      >
        <div className="font-medium text-foreground">
          {t('settings.taskConsole.routing', 'Routing model settings')}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5 rounded-lg border border-border bg-muted/20 p-2.5">
            <div className="text-[11px] font-medium text-foreground">
              {t('settings.taskConsole.suggest', '@suggest suggestions')}
            </div>
            <Select value={suggestAgent} onValueChange={setSuggestAgent}>
              <SelectTrigger
                size="sm"
                className="w-full min-w-0"
                data-testid="routing-suggest-agent-select"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent align="start" position="popper">
                <SelectItem value="master">
                  {t('settings.taskConsole.master', 'Use the collection’s master model')}
                </SelectItem>
                {profiles.map((p) => (
                  <SelectItem key={p.id} value={p.handle}>
                    @{p.handle} ({p.defaultModel})
                  </SelectItem>
                ))}
                {DEFAULT_CONSOLE_AGENTS.map((a) => (
                  <SelectItem key={a} value={a}>
                    {a}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <input
              data-testid="routing-suggest-model-input"
              type="text"
              value={suggestModel}
              onChange={(e) => setSuggestModel(e.target.value)}
              placeholder={t(
                'settings.taskConsole.suggestModel',
                'Optional model ID for suggestions'
              )}
              className="w-full rounded border border-border bg-background px-2 py-1 text-xs outline-none focus:border-primary"
            />
          </div>

          <div className="space-y-1.5 rounded-lg border border-border bg-muted/20 p-2.5">
            <div className="text-[11px] font-medium text-foreground">
              {t('settings.taskConsole.auto', '@auto automatic routing')}
            </div>
            <Select value={autoAgent} onValueChange={setAutoAgent}>
              <SelectTrigger
                size="sm"
                className="w-full min-w-0"
                data-testid="routing-auto-agent-select"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent align="start" position="popper">
                <SelectItem value="local-rules">
                  {t('settings.taskConsole.localRules', 'Local rules')}
                </SelectItem>
                {profiles.map((p) => (
                  <SelectItem key={p.id} value={p.handle}>
                    @{p.handle} ({p.defaultModel})
                  </SelectItem>
                ))}
                {DEFAULT_CONSOLE_AGENTS.map((a) => (
                  <SelectItem key={a} value={a}>
                    {a}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <input
              data-testid="routing-auto-model-input"
              type="text"
              value={autoModel}
              onChange={(e) => setAutoModel(e.target.value)}
              placeholder={t(
                'settings.taskConsole.autoModel',
                'Optional model ID for automatic routing'
              )}
              className="w-full rounded border border-border bg-background px-2 py-1 text-xs outline-none focus:border-primary"
            />
          </div>
        </div>
        <div className="flex justify-end">
          <button
            data-testid="routing-config-save-btn"
            type="button"
            disabled={savingRouting}
            onClick={async () => {
              setSavingRouting(true)
              try {
                await saveRoutingConfig({
                  suggestAgent,
                  suggestModel: suggestModel.trim(),
                  autoAgent,
                  autoModel: autoModel.trim()
                })
              } catch (reason) {
                setError(reason instanceof Error ? reason.message : String(reason))
              }
              setSavingRouting(false)
            }}
            className="rounded-md border border-border bg-background px-3 py-1 text-xs font-medium text-foreground hover:bg-accent disabled:opacity-40"
          >
            {savingRouting
              ? t('settings.taskConsole.saving', 'Saving…')
              : t('settings.taskConsole.saveRouting', 'Save routing settings')}
          </button>
        </div>
      </div>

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
