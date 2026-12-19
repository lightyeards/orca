import type { ReactNode } from 'react'
import { Archive, ArrowUpRight, GitBranch, Network, Plus } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import type {
  TaskConsoleAgentProfile,
  TaskConsoleTask
} from '../../../../shared/task-console/task-console-types'
import { TaskConsoleAgentAvatar } from './TaskConsoleAgentAvatar'
import { TaskConsoleStatusBadge } from './TaskConsoleStatusBadge'
import { TaskConsoleTaskMetrics } from './TaskConsoleTaskMetrics'
import { TaskConsoleOverviewBranch } from './TaskConsoleOverviewBranch'
import type { TaskConsoleOverviewStats } from './task-console-overview-board'
import './task-console-overview-map.css'

const branches = ['running', 'waiting_input', 'error', 'pending', 'completed', 'archived'] as const

export function TaskConsoleOverviewTasks({
  title,
  tasks,
  profiles,
  stats,
  visible,
  onOpenTask,
  onOpenMaster,
  children
}: {
  title: string
  tasks: readonly TaskConsoleTask[]
  profiles: readonly TaskConsoleAgentProfile[]
  stats: TaskConsoleOverviewStats
  visible: boolean
  onOpenTask: (task: TaskConsoleTask) => void
  onOpenMaster: () => void
  children?: ReactNode
}): React.JSX.Element {
  const t = useTranslate()
  const archived = t('settings.taskConsole.overview.archived', 'Archived')
  return (
    <section
      data-overview-canvas=""
      className="flex flex-1 flex-col"
      aria-label={t('settings.taskConsole.overview.facts', 'Live task status')}
    >
      <div data-overview-map="">
        <div
          data-overview-root=""
          className="space-y-3 rounded-2xl bg-primary p-4 text-primary-foreground shadow-md"
        >
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <Network className="size-4 shrink-0" />
            <span className="wrap-anywhere">{title}</span>
          </h3>
          {stats.active > 0 ? (
            <div className="space-y-2">
              <div className="flex justify-between text-xs">
                <span>{t('settings.taskConsole.workspaceStatusCompleted', 'Completed')}</span>
                <span className="tabular-nums">
                  {stats.counts.completed} / {stats.active}
                </span>
              </div>
              <div className="h-1 overflow-hidden rounded-full bg-primary-foreground/25">
                <div
                  className="h-full rounded-full bg-primary-foreground"
                  style={{ width: `${(100 * stats.counts.completed) / stats.active}%` }}
                />
              </div>
            </div>
          ) : null}
        </div>
        <ul>
          {stats.total === 0 && (
            <li>
              <button
                type="button"
                onClick={onOpenMaster}
                className="flex items-center gap-2 rounded-xl border border-dashed bg-card p-4 text-xs hover:bg-accent"
              >
                <Plus className="size-4" />
                {t(
                  'settings.taskConsole.overview.dispatch',
                  'Open master console to dispatch a task'
                )}
              </button>
            </li>
          )}
          {branches.map((status) => {
            const group = tasks.filter(
              (task) => (task.archived ? 'archived' : task.status) === status
            )
            if (!group.length) {
              return null
            }
            return (
              <TaskConsoleOverviewBranch
                key={status}
                count={group.length}
                defaultOpen={status !== 'archived' || stats.active === 0}
                label={
                  status === 'archived' ? (
                    <>
                      <Archive className="size-4 text-muted-foreground" />
                      {archived}
                    </>
                  ) : (
                    <TaskConsoleStatusBadge status={status} />
                  )
                }
              >
                {group.map((task) => {
                  const profile = profiles.find((item) => item.id === task.profileId)
                  return (
                    <li key={task.id}>
                      <button
                        type="button"
                        onClick={() => onOpenTask(task)}
                        title={task.errorMessage || task.lastSummary || task.prompt}
                        className="group flex w-full min-w-0 flex-col gap-1.5 rounded-xl border bg-card px-4 py-3 text-left shadow-xs transition-colors hover:border-primary/40 hover:bg-accent"
                      >
                        <div className="flex w-full items-center gap-2">
                          <TaskConsoleAgentAvatar
                            avatar={profile?.avatar}
                            className="size-5 shrink-0"
                          />
                          <span className="line-clamp-2 flex-1 text-xs font-semibold wrap-anywhere">
                            {task.title}
                          </span>
                          {task.archived && <TaskConsoleStatusBadge status={task.status} />}
                          <ArrowUpRight className="size-3.5 shrink-0 text-muted-foreground group-hover:text-foreground" />
                        </div>
                        <div className="flex w-full items-center gap-2 text-[11px] text-muted-foreground">
                          <span className="truncate">
                            @{task.alias} · {task.model || task.agent}
                          </span>
                          {task.branchName && (
                            <span className="flex min-w-0 items-center gap-1">
                              <GitBranch className="size-3 shrink-0" />
                              <span className="truncate font-mono">{task.branchName}</span>
                            </span>
                          )}
                        </div>
                        {task.errorMessage && (
                          <span className="line-clamp-2 text-xs wrap-anywhere text-destructive">
                            {task.errorMessage}
                          </span>
                        )}
                        <TaskConsoleTaskMetrics task={task} visible={visible} />
                      </button>
                    </li>
                  )
                })}
              </TaskConsoleOverviewBranch>
            )
          })}
          {children}
        </ul>
      </div>
    </section>
  )
}
