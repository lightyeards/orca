import { useTranslate } from '@/i18n/use-translate'
import React, { useEffect, useState } from 'react'
import { ArrowLeft, GitBranch, Sparkles } from 'lucide-react'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { callStructuredAgentSession } from '@/runtime/native-chat/requests/structured-agent-session-call'
import type { AgentSessionOptionsResult } from '../../../../shared/agent-session/options/protocol/agent-session-options-result'
import { TaskConsoleEffortSelect } from './TaskConsoleEffortSelect'
import { LOCAL_RUNTIME_TARGET } from './task-console-session-runtime'
import {
  supportedTaskConsoleEffort,
  taskConsoleModelEfforts,
  taskConsoleProviderEfforts
} from './task-console-effort-catalog'
import {
  TASK_CONSOLE_CC_SWITCH_SOURCE,
  TASK_CONSOLE_DSH_CC_SWITCH_SOURCE
} from '../../../../shared/task-console/task-console-env-overrides'
import type {
  TaskConsoleCCSwitchProvider,
  TaskConsoleTask
} from '../../../../shared/task-console/task-console-types'
import { switchTaskConsoleModel } from './task-console-switch-model'
import { TaskConsoleAgentAvatar } from './TaskConsoleAgentAvatar'
import { MASTER_TAB_ID, useTaskConsoleStore } from './task-console-store'

export function TaskConsoleTaskModelBar({
  task,
  visible
}: {
  task: TaskConsoleTask
  visible: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const profiles = useTaskConsoleStore((s) => s.profiles)
  const owner = profiles.find((p) => p.id === task.profileId)
  const setActiveConsoleTabId = useTaskConsoleStore((s) => s.setActiveConsoleTabId)
  const setError = useTaskConsoleStore((s) => s.setError)
  const switching = useTaskConsoleStore((s) => s.modelSwitchTaskIds.includes(task.id))
  const [modelInput, setModelInput] = useState(task.model ?? '')
  const [effort, setEffort] = useState(task.effort)
  const [sessionOptions, setSessionOptions] = useState<{
    id: string
    options: AgentSessionOptionsResult
  }>()

  const [providers, setProviders] = useState<TaskConsoleCCSwitchProvider[]>([])
  const [providerListError, setProviderListError] = useState(false)
  const [provider, setProvider] = useState<{ sessionId: string; id: string } | null>(null)
  const [providerPick, setProviderPick] = useState<string | null>(null)
  const { sessionId, agent, model, effort: currentEffort } = task
  const activeProvider = provider?.sessionId === sessionId ? provider.id : ''
  const selectedProvider = providerPick ?? activeProvider
  const handoff = selectedProvider !== activeProvider
  const usesCCSwitch = agent === 'claude' || agent === 'dsh'
  const usesNativeAccountModels = agent === 'codex' || agent === 'antigravity'
  const busy = task.status === 'running' || task.status === 'waiting_input'
  const live = sessionOptions?.id === sessionId ? sessionOptions.options : undefined
  const modelForEffort = modelInput.trim() || live?.current.model || ''
  const activeModelIds = live?.models.flatMap(({ id, resolvedModel }) =>
    resolvedModel ? [id, resolvedModel] : [id]
  )
  const useSessionEfforts =
    !handoff && live && live.modelsKnown !== false && activeModelIds?.includes(modelForEffort)
  const effortChoices = useSessionEfforts
    ? taskConsoleModelEfforts(live.models, modelForEffort, true)
    : agent === 'dsh' && selectedProvider
      ? taskConsoleProviderEfforts(
          providers.find(({ id }) => id === selectedProvider),
          modelInput.trim()
        )
      : []
  const disabled =
    switching ||
    busy ||
    !sessionId ||
    !task.worktreeId ||
    task.taskKind === 'reference' ||
    (usesCCSwitch && provider?.sessionId !== sessionId)

  useEffect(() => {
    setModelInput(model ?? '')
    setEffort(currentEffort)
    setProviderPick(null)
  }, [sessionId, model, currentEffort])

  useEffect(() => {
    if (!visible || !usesCCSwitch || !sessionId) {
      return
    }
    let active = true
    const api = window.api.taskConsole
    void api.getSessionCCSwitchProvider(sessionId).then(
      (id) => {
        if (active) {
          setProvider({ sessionId, id: id ?? '' })
        }
      },
      () => {
        if (active) {
          setProvider(null)
          setError(
            t(
              'settings.taskConsole.workspaceModelSourceUnreadable',
              'Could not read the model source for this task.'
            )
          )
        }
      }
    )
    void api.listCCSwitchProviders(agent === 'dsh' ? 'dsh' : 'claude').then(
      (rows) => {
        if (active) {
          setProviders(rows)
          setProviderListError(false)
        }
      },
      () => {
        if (active) {
          setProviders([])
          setProviderListError(true)
        }
      }
    )
    return () => {
      active = false
    }
  }, [agent, sessionId, setError, t, visible, usesCCSwitch])

  useEffect(() => {
    if (!visible || usesNativeAccountModels || !sessionId || busy || switching) {
      return
    }
    let active = true
    void callStructuredAgentSession<AgentSessionOptionsResult>(
      LOCAL_RUNTIME_TARGET,
      'agentSession.options',
      { sessionId }
    ).then(
      (options) => {
        if (active) {
          setSessionOptions({ id: sessionId, options })
        }
      },
      () => {
        if (active) {
          setSessionOptions(undefined)
        }
      }
    )
    return () => {
      active = false
    }
  }, [sessionId, visible, busy, switching, usesNativeAccountModels])

  const handleApplySwitch = async (): Promise<void> => {
    if (disabled || (handoff && !modelInput.trim())) {
      return
    }
    setError(null)
    try {
      await switchTaskConsoleModel({
        task,
        ccSwitchProviderId: selectedProvider || null,
        model: modelInput.trim() || null,
        effort: supportedTaskConsoleEffort(effort, effortChoices)
      })
    } catch (error) {
      setError(error instanceof Error ? error.message : String(error))
    }
  }

  return (
    <div
      data-testid={`task-console-model-bar-${task.alias}`}
      className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/30 px-3 py-1.5 text-xs"
    >
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setActiveConsoleTabId(MASTER_TAB_ID)}
          className="flex items-center gap-1 rounded px-1.5 py-0.5 text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          <ArrowLeft className="size-3.5" />
          <span>{t('settings.taskConsole.workspaceMasterBack', 'Master')}</span>
        </button>
        {owner ? <TaskConsoleAgentAvatar avatar={owner.avatar} className="size-4" /> : null}
        <span className="font-mono font-semibold text-primary">@{task.alias}</span>
        {task.branchName ? (
          <span className="flex items-center gap-1 rounded bg-muted px-1.5 py-1 text-muted-foreground">
            <GitBranch className="size-3" />
            {task.branchName}
          </span>
        ) : null}
      </div>

      {usesNativeAccountModels ? null : (
        <fieldset disabled={disabled} className="flex flex-wrap items-center gap-1.5">
          <Sparkles className="size-3.5 text-muted-foreground" aria-hidden="true" />
          {usesCCSwitch && (activeProvider || providers.length > 0) ? (
            <Select
              disabled={disabled}
              value={selectedProvider ? `provider:${selectedProvider}` : 'current'}
              onValueChange={(option) => {
                const id = option === 'current' ? '' : option.slice('provider:'.length)
                const source = providers.find((candidate) => candidate.id === id)
                const configuredModel = profiles.find(
                  (candidate) =>
                    candidate.baseAgent === agent &&
                    candidate.envOverrides[
                      agent === 'dsh'
                        ? TASK_CONSOLE_DSH_CC_SWITCH_SOURCE
                        : TASK_CONSOLE_CC_SWITCH_SOURCE
                    ] === id &&
                    candidate.defaultModel
                )?.defaultModel
                setProviderPick(id === activeProvider ? null : id)
                setModelInput(
                  id === activeProvider
                    ? (model ?? '')
                    : (source?.defaultModel ?? configuredModel ?? '')
                )
                setEffort(id === activeProvider ? currentEffort : '')
              }}
            >
              <SelectTrigger
                size="xs"
                data-testid={`task-console-model-source-${task.alias}`}
                aria-label={t(
                  'settings.taskConsole.workspaceModelSource',
                  'Model source (CC Switch)'
                )}
                className="min-w-0 max-w-52"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent align="start" position="popper">
                {!activeProvider ? (
                  <SelectItem value="current">
                    {t('settings.taskConsole.workspaceCurrentModelSource', 'Current model source')}
                  </SelectItem>
                ) : !providers.some(({ id }) => id === activeProvider) ? (
                  <SelectItem value={`provider:${activeProvider}`}>
                    {t(
                      'settings.taskConsole.workspaceCurrentCCSwitchSource',
                      'Current CC Switch source'
                    )}
                  </SelectItem>
                ) : null}
                {providers.map(({ id, name }) => (
                  <SelectItem key={id} value={`provider:${id}`}>
                    {name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : null}
          <Input
            data-testid={`task-console-model-input-${task.alias}`}
            aria-label={t('settings.taskConsole.workspaceModelName', 'Model name')}
            type="text"
            value={modelInput}
            onChange={(event) => {
              setModelInput(event.target.value)
              setEffort('')
            }}
            placeholder={
              handoff
                ? t(
                    'settings.taskConsole.workspaceTargetModelId',
                    'Enter the ID of the model from the new provider'
                  )
                : t('settings.taskConsole.workspaceDefaultModel', 'Default model')
            }
            className="h-7 w-48 text-xs"
          />
          <TaskConsoleEffortSelect
            choices={effortChoices}
            value={effort}
            onChange={setEffort}
            disabled={disabled}
            compact
            sessionDefault={!handoff}
          />
          <button
            data-testid={`task-console-apply-model-${task.alias}`}
            type="button"
            disabled={disabled || (handoff && !modelInput.trim())}
            onClick={() => void handleApplySwitch()}
            className="rounded bg-primary px-2.5 py-1 font-medium text-primary-foreground hover:opacity-90 disabled:opacity-40"
          >
            {switching
              ? t('settings.taskConsole.workspaceModelSwitching', 'Switching…')
              : t('settings.taskConsole.workspaceSwitchModel', 'Switch model')}
          </button>
        </fieldset>
      )}

      {task.worktreePath ? (
        <p className="basis-full truncate text-muted-foreground" title={task.worktreePath}>
          {t('settings.taskConsole.workspaceWorkingDirectory', 'Working directory: {{path}}', {
            path: task.worktreePath
          })}
        </p>
      ) : null}
      {!usesNativeAccountModels && (busy || handoff || providerListError) ? (
        <p className="basis-full text-muted-foreground">
          {busy
            ? t(
                'settings.taskConsole.workspaceTurnInProgress',
                'Finish or stop the current turn before switching models.'
              )
            : handoff
              ? t(
                  'settings.taskConsole.workspaceModelSwitchHandoff',
                  'Switching sources sends recent conversation text to the new model, but does not resend attachments or change the bot, task name, or working directory.'
                )
              : t(
                  'settings.taskConsole.workspaceModelSourcesUnavailable',
                  'Could not load the CC Switch provider list.'
                )}
        </p>
      ) : null}
    </div>
  )
}
