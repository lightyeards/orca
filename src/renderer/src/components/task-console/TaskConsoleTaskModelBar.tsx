import React, { useState } from 'react'
import { ArrowLeft, GitBranch, Sparkles } from 'lucide-react'
import type {
  TaskConsoleEffortLevel,
  TaskConsoleTask
} from '../../../../shared/task-console/task-console-types'
import { switchTaskModelOrProfile } from './task-console-dispatcher'
import { TaskConsoleAgentAvatar } from './TaskConsoleAgentAvatar'
import { MASTER_TAB_ID, useTaskConsoleStore } from './task-console-store'

const QUICK_FLAGSHIP_MODELS = [
  'claude-opus-4-6',
  'claude-sonnet-4-6',
  'gpt-5.4',
  'deepseek-v4.1-flash[1m]',
  'glm-4.7'
]

/**
 * Compact toolbar at the top of each dispatched task tab allowing live model or
 * Bot Profile switching (e.g. escalating from a fast/cheap model to a flagship model
 * while keeping the exact same worktree and code changes).
 */
export function TaskConsoleTaskModelBar({ task }: { task: TaskConsoleTask }): React.JSX.Element {
  const profiles = useTaskConsoleStore((s) => s.profiles)
  const activeProfile = profiles.find((p) => p.id === task.profileId)
  const setActiveConsoleTabId = useTaskConsoleStore((s) => s.setActiveConsoleTabId)
  const setError = useTaskConsoleStore((s) => s.setError)

  const [selectedProfileId, setSelectedProfileId] = useState<string>(task.profileId ?? '')
  const [modelInput, setModelInput] = useState<string>(task.model ?? '')
  const [effort, setEffort] = useState<TaskConsoleEffortLevel>(task.effort ?? 'high')
  const [switching, setSwitching] = useState(false)

  const handleApplySwitch = async (): Promise<void> => {
    if (switching) {
      return
    }
    setSwitching(true)
    try {
      await switchTaskModelOrProfile({
        task,
        profileId: selectedProfileId || null,
        model: modelInput.trim() || null,
        effort
      })
    } catch (error) {
      setError(error instanceof Error ? error.message : String(error))
    }
    setSwitching(false)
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
        {activeProfile ? (
          <TaskConsoleAgentAvatar avatar={activeProfile.avatar} className="size-4" />
        ) : null}
        <span className="font-mono font-semibold text-primary">@{task.alias}</span>
        {task.branchName ? (
          <span className="flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
            <GitBranch className="size-3" />
            {task.branchName}
          </span>
        ) : null}
      </div>
      {task.worktreePath ? (
        <p className="basis-full truncate text-muted-foreground" title={task.worktreePath}>
          工作目录 {task.worktreePath}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-1.5">
        <Sparkles className="size-3.5 text-amber-500" />
        {profiles.length > 0 ? (
          <select
            data-testid={`task-console-profile-switch-${task.alias}`}
            value={selectedProfileId}
            onChange={(e) => {
              const nextId = e.target.value
              setSelectedProfileId(nextId)
              const matched = profiles.find((p) => p.id === nextId)
              if (matched) {
                setModelInput(matched.defaultModel)
                setEffort(matched.effort)
              }
            }}
            className="rounded border border-border bg-background px-2 py-1 text-[11px] outline-none"
          >
            <option value="">预设：默认 ({task.agent})</option>
            {profiles.map((p) => (
              <option key={p.id} value={p.id}>
                @{p.handle} ({p.defaultModel})
              </option>
            ))}
          </select>
        ) : null}

        <input
          data-testid={`task-console-model-input-${task.alias}`}
          list={`task-console-models-${task.id}`}
          type="text"
          value={modelInput}
          onChange={(e) => setModelInput(e.target.value)}
          placeholder="输入或选择旗舰模型..."
          className="w-48 rounded border border-border bg-background px-2 py-1 text-[11px] outline-none focus:border-primary"
        />
        <datalist id={`task-console-models-${task.id}`}>
          {QUICK_FLAGSHIP_MODELS.map((m) => (
            <option key={m} value={m} />
          ))}
        </datalist>

        <select
          value={effort}
          onChange={(e) => setEffort(e.target.value as TaskConsoleEffortLevel)}
          className="rounded border border-border bg-background px-1.5 py-1 text-[11px] outline-none"
        >
          <option value="low">低</option>
          <option value="medium">中</option>
          <option value="high">高</option>
          <option value="max">Max</option>
        </select>

        <button
          data-testid={`task-console-apply-model-${task.alias}`}
          type="button"
          disabled={switching}
          onClick={() => void handleApplySwitch()}
          className="rounded bg-primary px-2.5 py-1 text-[11px] font-medium text-primary-foreground hover:opacity-90 disabled:opacity-40"
        >
          {switching ? '切换中...' : '切换模型'}
        </button>
      </div>
    </div>
  )
}
