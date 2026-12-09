import { useState } from 'react'
import {
  Archive,
  ArchiveRestore,
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Ellipsis,
  Eye,
  Forward
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { useTranslate } from '@/i18n/use-translate'
import type {
  TaskConsoleAgentProfile,
  TaskConsoleTask,
  TaskConsoleTaskStatus
} from '../../../../shared/task-console/task-console-types'
import { TaskConsoleAgentAvatar } from './TaskConsoleAgentAvatar'
import { setTaskConsoleTaskArchived } from './task-console-task-actions'
import { useTaskConsoleStore } from './task-console-store'

const STATUS_BADGE: Record<TaskConsoleTaskStatus, { label: string; className: string }> = {
  pending: { label: '排队中', className: 'bg-muted text-muted-foreground' },
  running: { label: '执行中', className: 'bg-primary/15 text-primary' },
  waiting_input: { label: '待确认', className: 'bg-chat-warning/15 text-chat-warning' },
  completed: { label: '已完成', className: 'bg-chat-diff-added/15 text-chat-diff-added' },
  error: { label: '错误', className: 'bg-destructive/15 text-destructive' }
}

export function TaskConsoleTaskList({
  tasks,
  profiles,
  onPreview,
  onReference,
  onJump
}: {
  tasks: readonly TaskConsoleTask[]
  profiles: readonly TaskConsoleAgentProfile[]
  onPreview: (taskId: string) => void
  onReference: (alias: string) => void
  onJump: (task: TaskConsoleTask) => void
}): React.JSX.Element | null {
  const t = useTranslate()
  const modelSwitchTaskIds = useTaskConsoleStore((state) => state.modelSwitchTaskIds)
  const [expandedTaskIds, setExpandedTaskIds] = useState<Record<string, boolean>>({})
  const [pendingTaskIds, setPendingTaskIds] = useState<string[]>([])
  const [archiveError, setArchiveError] = useState<string | null>(null)

  if (tasks.length === 0) {
    return null
  }

  const toggleExpand = (taskId: string): void => {
    setExpandedTaskIds((prev) => ({ ...prev, [taskId]: !prev[taskId] }))
  }

  const changeArchive = async (task: TaskConsoleTask, archived: boolean): Promise<void> => {
    setArchiveError(null)
    setPendingTaskIds((ids) => [...ids, task.id])
    try {
      if (!(await setTaskConsoleTaskArchived(task, archived))) {
        setArchiveError(
          t(
            'settings.taskConsole.taskArchive.unavailable',
            'Could not update the task archive. Refresh the collection and try again.'
          )
        )
      }
    } catch (error) {
      setArchiveError(error instanceof Error ? error.message : String(error))
    }
    setPendingTaskIds((ids) => ids.filter((id) => id !== task.id))
  }

  const renderTask = (task: TaskConsoleTask): React.JSX.Element => {
    const profile = profiles.find((p) => p.id === task.profileId)
    const badge = STATUS_BADGE[task.status]
    const expanded = expandedTaskIds[task.id] === true
    const summary = task.errorMessage ?? task.lastSummary
    const running = task.status !== 'completed' && task.status !== 'error'
    const canArchive = !running && !modelSwitchTaskIds.includes(task.id)
    return (
      <div
        key={task.id}
        data-testid={`task-console-task-card-${task.alias}`}
        className="flex shrink-0 flex-col gap-1 rounded-lg border border-border bg-background p-2.5 text-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex min-w-0 items-center gap-1.5">
            {profile ? (
              <TaskConsoleAgentAvatar avatar={profile.avatar} className="size-5 shrink-0" />
            ) : null}
            <span className="truncate font-mono font-semibold text-primary">@{task.alias}</span>
            <span
              className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium ${badge.className}`}
            >
              {badge.label}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              data-testid={`task-console-preview-btn-${task.alias}`}
              type="button"
              title="在右侧侧边栏预览完整结论"
              onClick={() => onPreview(task.id)}
              className="flex items-center gap-0.5 rounded border border-border px-1.5 py-0.5 text-[11px] text-foreground hover:bg-accent"
            >
              <Eye className="size-3" />
              <span>预览</span>
            </button>
            <button
              data-testid={`task-console-ref-btn-${task.alias}`}
              type="button"
              title="引用给其他智能体评审或继续执行"
              onClick={() => onReference(task.alias)}
              className="flex items-center gap-0.5 rounded border border-border px-1.5 py-0.5 text-[11px] text-foreground hover:bg-accent"
            >
              <Forward className="size-3" />
              <span>引用</span>
            </button>
            <button
              data-testid={`task-console-jump-${task.alias}`}
              type="button"
              onClick={() => onJump(task)}
              className="flex items-center gap-0.5 rounded border border-border px-1.5 py-0.5 text-[11px] text-foreground hover:bg-accent"
            >
              <span>跳转</span>
              <ArrowUpRight className="size-3" />
            </button>
          </div>
        </div>
        <p className="line-clamp-2 text-muted-foreground">{task.prompt || task.title}</p>
        {task.branchName ? (
          <span className="truncate font-mono text-[10px] text-muted-foreground/80">
            分支: {task.branchName}
          </span>
        ) : null}
        <div className="mt-0.5 flex items-center justify-end gap-2 border-t border-border/60 pt-1">
          {summary ? (
            <button
              type="button"
              onClick={() => toggleExpand(task.id)}
              aria-expanded={expanded}
              className="mr-auto flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground"
            >
              {expanded ? <ChevronUp className="size-3" /> : <ChevronDown className="size-3" />}
              <span>{task.errorMessage ? '查看错误' : '查看回复摘要'}</span>
            </button>
          ) : null}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                disabled={pendingTaskIds.includes(task.id)}
                aria-label={t(
                  'settings.taskConsole.taskArchive.actions',
                  'Actions for @{{alias}}',
                  { alias: task.alias }
                )}
              >
                <Ellipsis />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {task.archived ? (
                <DropdownMenuItem onSelect={() => void changeArchive(task, false)}>
                  <ArchiveRestore />
                  {t('settings.taskConsole.taskArchive.restore', 'Restore task')}
                </DropdownMenuItem>
              ) : (
                <>
                  <DropdownMenuItem
                    disabled={!canArchive}
                    onSelect={() => void changeArchive(task, true)}
                  >
                    <Archive />
                    {t('settings.taskConsole.taskArchive.archive', 'Archive task')}
                  </DropdownMenuItem>
                  {!canArchive ? (
                    <DropdownMenuLabel>
                      {t(
                        'settings.taskConsole.taskArchive.busy',
                        'You can archive this task once it finishes.'
                      )}
                    </DropdownMenuLabel>
                  ) : null}
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        {summary && expanded ? (
          <p className="mt-1 whitespace-pre-wrap text-[11px] text-foreground">{summary}</p>
        ) : null}
      </div>
    )
  }

  const archivedTasks = tasks.filter((task) => task.archived)
  return (
    <aside
      data-testid="task-console-task-list"
      className="scrollbar-sleek flex h-full min-h-0 w-80 shrink-0 flex-col gap-2 overflow-y-auto border-r border-border bg-muted/20 p-2.5"
    >
      {tasks.filter((task) => !task.archived).map(renderTask)}
      {archivedTasks.length > 0 ? (
        <details className="group/archived shrink-0">
          <summary className="flex cursor-pointer list-none items-center gap-1.5 rounded-md px-2 py-1.5 text-xs text-muted-foreground hover:bg-accent [&::-webkit-details-marker]:hidden">
            <ChevronRight aria-hidden="true" className="size-3.5 group-open/archived:rotate-90" />
            {t('settings.taskConsole.taskArchive.archived', 'Archived ({{total}})', {
              total: archivedTasks.length
            })}
          </summary>
          <div className="mt-2 space-y-2">{archivedTasks.map(renderTask)}</div>
        </details>
      ) : null}
      {archiveError ? (
        <p role="alert" className="text-xs text-destructive">
          {archiveError}
        </p>
      ) : null}
    </aside>
  )
}
