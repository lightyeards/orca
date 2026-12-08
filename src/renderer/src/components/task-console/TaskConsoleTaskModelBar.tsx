import React, { useEffect, useState } from 'react'
import { ArrowLeft, GitBranch, Sparkles } from 'lucide-react'
import { TASK_CONSOLE_CC_SWITCH_SOURCE } from '../../../../shared/task-console/task-console-env-overrides'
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
  const profiles = useTaskConsoleStore((s) => s.profiles)
  const owner = profiles.find((p) => p.id === task.profileId)
  const setActiveConsoleTabId = useTaskConsoleStore((s) => s.setActiveConsoleTabId)
  const setError = useTaskConsoleStore((s) => s.setError)
  const switching = useTaskConsoleStore((s) => s.modelSwitchTaskIds.includes(task.id))
  const [modelInput, setModelInput] = useState(task.model ?? '')
  const [effort, setEffort] = useState(task.effort)
  const [providers, setProviders] = useState<TaskConsoleCCSwitchProvider[]>([])
  const [providerListError, setProviderListError] = useState(false)
  const [provider, setProvider] = useState<{ sessionId: string; id: string } | null>(null)
  const [providerPick, setProviderPick] = useState<string | null>(null)
  const { sessionId, agent, model, effort: currentEffort } = task
  const activeProvider = provider?.sessionId === sessionId ? provider.id : ''
  const selectedProvider = providerPick ?? activeProvider
  const handoff = selectedProvider !== activeProvider
  const busy = task.status === 'running' || task.status === 'waiting_input'
  const disabled =
    switching ||
    busy ||
    !sessionId ||
    !task.worktreeId ||
    task.taskKind === 'reference' ||
    (agent === 'claude' && provider?.sessionId !== sessionId)

  useEffect(() => {
    setModelInput(model ?? '')
    setEffort(currentEffort)
    setProviderPick(null)
  }, [sessionId, model, currentEffort])

  useEffect(() => {
    if (!visible || agent !== 'claude' || !sessionId) {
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
          setError('无法读取当前任务的模型来源。')
        }
      }
    )
    void api.listCCSwitchProviders().then(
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
  }, [agent, sessionId, setError, visible])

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
        effort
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
          <span>总控</span>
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

      <fieldset disabled={disabled} className="flex flex-wrap items-center gap-1.5">
        <Sparkles className="size-3.5 text-muted-foreground" aria-hidden="true" />
        {agent === 'claude' && (activeProvider || providers.length > 0) ? (
          <select
            data-testid={`task-console-model-source-${task.alias}`}
            aria-label="模型来源（CC Switch）"
            value={selectedProvider}
            onChange={(event) => {
              const id = event.target.value
              const source = providers.find((candidate) => candidate.id === id)
              const configuredModel = profiles.find(
                (candidate) =>
                  candidate.baseAgent === 'claude' &&
                  candidate.envOverrides[TASK_CONSOLE_CC_SWITCH_SOURCE] === id &&
                  candidate.defaultModel
              )?.defaultModel
              setProviderPick(id === activeProvider ? null : id)
              setModelInput(
                id === activeProvider
                  ? (model ?? '')
                  : (source?.defaultModel ?? configuredModel ?? '')
              )
            }}
            className="rounded border border-border bg-background px-2 py-1 outline-none"
          >
            {!activeProvider ? (
              <option value="">当前模型来源</option>
            ) : !providers.some(({ id }) => id === activeProvider) ? (
              <option value={activeProvider}>当前 CC Switch 来源</option>
            ) : null}
            {providers.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        ) : null}
        <input
          data-testid={`task-console-model-input-${task.alias}`}
          aria-label="模型名称"
          type="text"
          value={modelInput}
          onChange={(event) => setModelInput(event.target.value)}
          placeholder={handoff ? '输入目标供应商的模型 ID' : '默认模型'}
          className="w-48 rounded border border-border bg-background px-2 py-1 outline-none focus-visible:border-primary"
        />
        <select
          aria-label="推理档位"
          value={effort}
          onChange={(event) => {
            const value = event.target.value
            if (value === 'low' || value === 'medium' || value === 'high' || value === 'max') {
              setEffort(value)
            }
          }}
          className="rounded border border-border bg-background px-1.5 py-1 outline-none"
        >
          <option value="low">低</option>
          <option value="medium">中</option>
          <option value="high">高</option>
          <option value="max">Max</option>
        </select>
        <button
          data-testid={`task-console-apply-model-${task.alias}`}
          type="button"
          disabled={disabled || (handoff && !modelInput.trim())}
          onClick={() => void handleApplySwitch()}
          className="rounded bg-primary px-2.5 py-1 font-medium text-primary-foreground hover:opacity-90 disabled:opacity-40"
        >
          {switching ? '切换中…' : '切换模型'}
        </button>
      </fieldset>

      {task.worktreePath ? (
        <p className="basis-full truncate text-muted-foreground" title={task.worktreePath}>
          工作目录 {task.worktreePath}
        </p>
      ) : null}
      {busy || handoff || providerListError ? (
        <p className="basis-full text-muted-foreground">
          {busy
            ? '当前回合进行中，结束或停止后可切换模型。'
            : handoff
              ? '切换来源会向新模型带入近期文字对话，附件不会自动重发；不改变原 Bot、任务名和工作目录。'
              : '暂时无法读取 CC Switch 提供商列表。'}
        </p>
      ) : null}
    </div>
  )
}
