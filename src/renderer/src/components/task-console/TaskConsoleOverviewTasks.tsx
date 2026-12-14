import React, { useMemo, useState } from 'react'
import { ArrowUpRight, GitBranch } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import type {
  TaskConsoleAgentProfile,
  TaskConsoleTask
} from '../../../../shared/task-console/task-console-types'
import { TaskConsoleAgentAvatar } from './TaskConsoleAgentAvatar'
import { TaskConsoleStatusBadge } from './TaskConsoleStatusBadge'
import { TaskConsoleTaskMetrics } from './TaskConsoleTaskMetrics'
import type { TaskConsoleOverviewStats } from './task-console-overview-board'

export function TaskConsoleOverviewTasks({
  tasks,
  profiles,
  stats,
  visible,
  onOpenTask
}: {
  tasks: readonly TaskConsoleTask[]
  profiles: readonly TaskConsoleAgentProfile[]
  stats: TaskConsoleOverviewStats
  visible: boolean
  onOpenTask: (task: TaskConsoleTask) => void
}): React.JSX.Element {
  const t = useTranslate()
  const [showArchived, setShowArchived] = useState(false)

  const displayedTasks = useMemo(
    () => (showArchived ? tasks : tasks.filter((task) => !task.archived)),
    [showArchived, tasks]
  )

  const summaryCards = [
    { label: t('settings.taskConsole.overview.activeTasks', '活跃任务'), value: stats.active },
    {
      label: t('settings.taskConsole.workspaceStatusRunning', 'Running'),
      value: stats.counts.running,
      tone: stats.counts.running > 0 ? 'text-callout-note' : undefined
    },
    {
      label: t('settings.taskConsole.workspaceStatusWaiting', 'Waiting for input'),
      value: stats.counts.waiting_input,
      tone: stats.counts.waiting_input > 0 ? 'text-status-warning-text' : undefined
    },
    {
      label: t('settings.taskConsole.workspaceStatusCompleted', 'Completed'),
      value: stats.counts.completed,
      tone: stats.counts.completed > 0 ? 'text-status-success' : undefined
    },
    {
      label: t('settings.taskConsole.workspaceStatusError', 'Error'),
      value: stats.counts.error,
      tone: stats.counts.error > 0 ? 'text-destructive' : undefined
    }
  ]

  return (
    <section
      className="space-y-3"
      aria-label={t('settings.taskConsole.overview.facts', '实时任务状态')}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
          {t('settings.taskConsole.overview.facts', '实时任务状态（0 Token）')}
        </h3>
        {stats.archived > 0 ? (
          <label className="flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(event) => setShowArchived(event.target.checked)}
              className="size-3.5 rounded border-border accent-primary"
            />
            {t('settings.taskConsole.overview.showArchived', '显示已归档 ({{count}})', {
              count: stats.archived
            })}
          </label>
        ) : null}
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {summaryCards.map((card) => (
          <div key={card.label} className="rounded-lg border border-border bg-card/60 px-3 py-2">
            <div className="text-[11px] text-muted-foreground">{card.label}</div>
            <div className={`mt-0.5 text-lg font-semibold tabular-nums ${card.tone ?? ''}`}>
              {card.value}
            </div>
          </div>
        ))}
      </div>

      {displayedTasks.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-xs text-muted-foreground">
          {t(
            'settings.taskConsole.overview.noTasks',
            '当前任务集还没有子任务，可在 Master console 中派发。'
          )}
        </div>
      ) : (
        <div className="grid gap-2.5 md:grid-cols-2">
          {displayedTasks.map((task) => {
            const profile = profiles.find((item) => item.id === task.profileId)
            const preview = task.errorMessage || task.lastSummary || task.prompt
            return (
              <button
                key={task.id}
                type="button"
                onClick={() => onOpenTask(task)}
                className="group flex flex-col gap-1.5 rounded-lg border border-border bg-card/50 p-3 text-left transition-colors hover:border-primary/40 hover:bg-accent/40"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <TaskConsoleAgentAvatar avatar={profile?.avatar} className="size-5 shrink-0" />
                    <div className="min-w-0">
                      <div className="truncate text-xs font-medium text-foreground">
                        {task.title}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                        <span>@{task.alias}</span>
                        <span>·</span>
                        <span>{task.model || task.agent}</span>
                        {task.archived ? (
                          <span className="rounded bg-muted px-1 py-0.2 text-[10px]">
                            {t('settings.taskConsole.overview.archived', '已归档')}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <TaskConsoleStatusBadge status={task.status} />
                    <ArrowUpRight className="size-3.5 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
                  </div>
                </div>

                {task.branchName ? (
                  <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
                    <GitBranch className="size-3 shrink-0" />
                    <span className="truncate font-mono">{task.branchName}</span>
                  </div>
                ) : null}

                {preview ? (
                  <p
                    className={`line-clamp-2 text-[11px] leading-relaxed ${
                      task.errorMessage ? 'text-destructive' : 'text-muted-foreground'
                    }`}
                  >
                    {preview}
                  </p>
                ) : null}

                <TaskConsoleTaskMetrics task={task} visible={visible} />
              </button>
            )
          })}
        </div>
      )}
    </section>
  )
}
