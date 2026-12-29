import { useState } from 'react'
import {
  Archive,
  ArchiveRestore,
  ArrowUpRight,
  ChevronRight,
  Ellipsis,
  Eye,
  Forward,
  PanelLeftClose,
  Square,
  Trash2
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
  TaskConsoleTask
} from '../../../../shared/task-console/task-console-types'
import { TaskConsoleAgentAvatar } from './TaskConsoleAgentAvatar'
import { TaskConsoleStatusBadge } from './TaskConsoleStatusBadge'
import { TaskConsoleTaskMetrics } from './TaskConsoleTaskMetrics'
import { openTaskConsoleChanges } from './task-console-open-changes'
import { TaskConsoleRecoveryActions } from './TaskConsoleRecoveryActions'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter
} from '@/components/ui/dialog'
import { deleteArchivedTask, setTaskConsoleTaskArchived } from './task-console-task-actions'
import {
  stopTaskConsoleSessionTurn,
  useTaskConsoleStallWatchdogStore
} from './task-console-stall-watchdog'
import { TASK_CONSOLE_TASK_LIST_BOUNDS, TaskConsoleResizeHandle } from './TaskConsoleResizeHandle'
import { useTaskConsoleStore } from './task-console-store'

export function TaskConsoleTaskList({
  tasks,
  visible,
  profiles,
  onPreview,
  onReference,
  onJump
}: {
  tasks: readonly TaskConsoleTask[]
  visible: boolean
  profiles: readonly TaskConsoleAgentProfile[]
  onPreview: (taskId: string) => void
  onReference: (alias: string) => void
  onJump: (task: TaskConsoleTask) => void
}): React.JSX.Element | null {
  const t = useTranslate()
  const taskListCollapsed = useTaskConsoleStore((state) => state.taskListCollapsed)
  const toggleTaskListCollapsed = useTaskConsoleStore((state) => state.toggleTaskListCollapsed)
  const taskListWidth = useTaskConsoleStore((state) => state.taskListWidth)
  const setTaskListWidth = useTaskConsoleStore((state) => state.setTaskListWidth)
  const resetTaskListWidth = useTaskConsoleStore((state) => state.resetTaskListWidth)
  const modelSwitchTaskIds = useTaskConsoleStore((state) => state.modelSwitchTaskIds)
  const stalledSessionIds = useTaskConsoleStallWatchdogStore((state) => state.stalledSessionIds)
  const [pendingTaskIds, setPendingTaskIds] = useState<string[]>([])
  const [stoppingTaskIds, setStoppingTaskIds] = useState<string[]>([])
  const [deleting, setDeleting] = useState<TaskConsoleTask | null>(null)
  const [archiveError, setArchiveError] = useState<string | null>(null)

  const stopTask = async (task: TaskConsoleTask): Promise<void> => {
    if (!task.sessionId || stoppingTaskIds.includes(task.id)) {
      return
    }
    setArchiveError(null)
    setStoppingTaskIds((ids) => [...ids, task.id])
    try {
      await stopTaskConsoleSessionTurn(task.sessionId)
    } catch (error) {
      setArchiveError(error instanceof Error ? error.message : String(error))
    }
    setStoppingTaskIds((ids) => ids.filter((id) => id !== task.id))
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

  const remove = async (task: TaskConsoleTask) => {
    setPendingTaskIds((ids) => [...ids, task.id])
    setArchiveError(null)
    try {
      await deleteArchivedTask(task)
    } catch (error) {
      setArchiveError(error instanceof Error ? error.message : String(error))
    }
    setPendingTaskIds((ids) => ids.filter((id) => id !== task.id))
    setDeleting(null)
  }
  const renderTask = (task: TaskConsoleTask): React.JSX.Element => {
    const profile = profiles.find((p) => p.id === task.profileId)
    const running = task.status !== 'completed' && task.status !== 'error'
    const isStalled = Boolean(
      task.status === 'running' && task.sessionId && stalledSessionIds[task.sessionId] !== undefined
    )
    const canStop = task.status === 'running' && Boolean(task.sessionId)
    const stopping = stoppingTaskIds.includes(task.id)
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
            <TaskConsoleStatusBadge status={task.status} />
            {isStalled ? (
              <span
                data-testid={`task-console-stalled-badge-${task.alias}`}
                className="rounded-md bg-status-warning-background px-1.5 py-0.5 text-[10px] font-medium text-status-warning-text"
              >
                {t('settings.taskConsole.dock.stalledBadge', 'Stalled')}
              </span>
            ) : null}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {canStop ? (
              <button
                data-testid={`task-console-stop-btn-${task.alias}`}
                type="button"
                disabled={stopping}
                title={t('settings.taskConsole.dock.stopTask', 'Stop current turn')}
                onClick={() => void stopTask(task)}
                className="flex items-center gap-0.5 rounded border border-destructive/40 px-1.5 py-0.5 text-[11px] text-destructive hover:bg-destructive/10 disabled:opacity-40"
              >
                <Square className="size-2.5" />
                <span>
                  {stopping
                    ? t('settings.taskConsole.dock.stopping', 'Stopping…')
                    : t('settings.taskConsole.overview.stop', 'Stop')}
                </span>
              </button>
            ) : null}
            <button
              data-testid={`task-console-preview-btn-${task.alias}`}
              type="button"
              title={t(
                'settings.taskConsole.workspacePreviewHelp',
                'Preview the full result in the right sidebar'
              )}
              onClick={() => onPreview(task.id)}
              className="flex items-center gap-0.5 rounded border border-border px-1.5 py-0.5 text-[11px] text-foreground hover:bg-accent"
            >
              <Eye className="size-3" />
              <span>{t('settings.taskConsole.workspacePreview', 'Preview')}</span>
            </button>
            {task.worktreeId && task.branchName ? (
              <button
                type="button"
                onClick={() => void openTaskConsoleChanges(task)}
                className="rounded border border-border px-1.5 py-0.5 text-[11px] text-foreground hover:bg-accent"
              >
                {t('settings.taskConsole.review.changes', 'View changes')}
              </button>
            ) : null}
            <button
              data-testid={`task-console-ref-btn-${task.alias}`}
              type="button"
              title={t(
                'settings.taskConsole.workspaceReferenceHelp',
                'Reference this task for another agent to review or continue'
              )}
              onClick={() => onReference(task.alias)}
              className="flex items-center gap-0.5 rounded border border-border px-1.5 py-0.5 text-[11px] text-foreground hover:bg-accent"
            >
              <Forward className="size-3" />
              <span>{t('settings.taskConsole.workspaceReference', 'Reference')}</span>
            </button>
            <button
              data-testid={`task-console-jump-${task.alias}`}
              type="button"
              onClick={() => onJump(task)}
              className="flex items-center gap-0.5 rounded border border-border px-1.5 py-0.5 text-[11px] text-foreground hover:bg-accent"
            >
              <span>{t('settings.taskConsole.workspaceOpenTask', 'Open')}</span>
              <ArrowUpRight className="size-3" />
            </button>
          </div>
        </div>
        <p className="line-clamp-2 text-muted-foreground">{task.prompt || task.title}</p>
        <TaskConsoleRecoveryActions task={task} />
        {task.branchName ? (
          <span className="truncate font-mono text-[10px] text-muted-foreground/80">
            {t('settings.taskConsole.workspaceBranch', 'Branch: {{name}}', {
              name: task.branchName
            })}
          </span>
        ) : task.taskKind === 'reference' ? (
          <span className="w-fit rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
            {t('settings.taskConsole.taskMode.checkBadge', 'Read-only check · No worktree')}
          </span>
        ) : null}
        <div className="mt-0.5 flex items-center justify-between gap-2 border-t border-border/60 pt-1">
          <TaskConsoleTaskMetrics task={task} visible={visible} />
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
                <>
                  <DropdownMenuItem onSelect={() => void changeArchive(task, false)}>
                    <ArchiveRestore />
                    {t('settings.taskConsole.taskArchive.restore', 'Restore task')}
                  </DropdownMenuItem>
                  <DropdownMenuItem disabled={!canArchive} onSelect={() => setDeleting(task)}>
                    <Trash2 />
                    {t('settings.taskConsole.taskRecovery.remove', 'Delete archived task')}
                  </DropdownMenuItem>
                </>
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
      </div>
    )
  }

  const archivedTasks = tasks.filter((task) => task.archived)
  if (taskListCollapsed) {
    return null
  }
  return (
    <div className="relative h-full shrink-0" style={{ width: taskListWidth }}>
      <aside
        data-testid="task-console-task-list"
        className="flex h-full min-h-0 flex-col border-r border-border bg-muted/20"
      >
        <div className="flex h-9 shrink-0 items-center justify-between gap-2 border-b px-2.5">
          <span className="text-xs font-medium text-muted-foreground">
            {t('settings.taskConsole.subtasks', 'Subtasks')} · {tasks.length - archivedTasks.length}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            data-testid="task-console-tasklist-collapse-btn"
            aria-label={t('settings.taskConsole.layout.collapseSubtasks', 'Hide subtasks panel')}
            title={t('settings.taskConsole.layout.collapseSubtasks', 'Hide subtasks panel')}
            onClick={toggleTaskListCollapsed}
          >
            <PanelLeftClose className="size-3.5" />
          </Button>
        </div>
        <div className="scrollbar-sleek flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-2.5">
          {tasks.filter((task) => !task.archived).map(renderTask)}
          {archivedTasks.length > 0 ? (
            <details className="group/archived shrink-0">
              <summary className="flex cursor-pointer list-none items-center gap-1.5 rounded-md px-2 py-1.5 text-xs text-muted-foreground hover:bg-accent [&::-webkit-details-marker]:hidden">
                <ChevronRight
                  aria-hidden="true"
                  className="size-3.5 group-open/archived:rotate-90"
                />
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
        </div>
      </aside>
      <TaskConsoleResizeHandle
        width={taskListWidth}
        minWidth={TASK_CONSOLE_TASK_LIST_BOUNDS.minWidth}
        maxWidth={TASK_CONSOLE_TASK_LIST_BOUNDS.maxWidth}
        minSiblingWidth={380}
        ariaLabel={t('settings.taskConsole.layout.resizeSubtasks', 'Resize subtasks panel')}
        title={t(
          'settings.taskConsole.layout.resizeHint',
          'Drag to resize (double-click to reset)'
        )}
        dataTestId="task-console-tasklist-resize-handle"
        onChange={setTaskListWidth}
        onReset={resetTaskListWidth}
      />
      <Dialog
        open={Boolean(deleting)}
        onOpenChange={(open) => {
          if (!open) {
            setDeleting(null)
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {t('settings.taskConsole.taskRecovery.confirm', 'Delete @{{alias}}?', {
                alias: deleting?.alias ?? ''
              })}
            </DialogTitle>
            <DialogDescription>
              {t(
                'settings.taskConsole.taskRecovery.details',
                'This permanently removes the task and its linked messages from the console. Files, Git branches, worktrees and provider history are kept.'
              )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleting(null)}>
              {t('settings.taskConsole.taskRecovery.cancel', 'Cancel')}
            </Button>
            <Button
              variant="destructive"
              disabled={!deleting || pendingTaskIds.includes(deleting.id)}
              onClick={() => {
                if (deleting) {
                  void remove(deleting)
                }
              }}
            >
              {t('settings.taskConsole.taskRecovery.removeNow', 'Delete permanently')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
