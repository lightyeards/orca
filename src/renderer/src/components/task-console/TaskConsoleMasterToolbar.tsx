import React from 'react'
import { BookOpen, ClipboardList, PanelLeft } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import type {
  TaskConsoleGroup,
  TaskConsoleTask
} from '../../../../shared/task-console/task-console-types'
import { TaskConsoleMergeDialog } from './TaskConsoleMergeDialog'
import { useTaskConsoleStore } from './task-console-store'

function subtaskSummaryDotClass(tasks: readonly TaskConsoleTask[]): string | null {
  if (tasks.some((task) => !task.archived && task.status === 'waiting_input')) {
    return 'bg-status-warning animate-pulse'
  }
  if (tasks.some((task) => !task.archived && task.status === 'running')) {
    return 'bg-callout-note animate-pulse'
  }
  if (tasks.some((task) => !task.archived && task.status === 'error')) {
    return 'bg-destructive'
  }
  if (tasks.some((task) => !task.archived && task.status === 'completed')) {
    return 'bg-status-success'
  }
  return null
}

export function TaskConsoleMasterToolbar({
  group,
  tasks,
  planCount,
  contractCount,
  contractsOpen,
  onOpenPlans,
  onToggleContracts
}: {
  group: TaskConsoleGroup
  tasks: readonly TaskConsoleTask[]
  planCount: number
  contractCount: number
  contractsOpen: boolean
  onOpenPlans: () => void
  onToggleContracts: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const taskListCollapsed = useTaskConsoleStore((s) => s.taskListCollapsed)
  const toggleTaskListCollapsed = useTaskConsoleStore((s) => s.toggleTaskListCollapsed)
  const activeCount = tasks.filter((task) => !task.archived).length
  const runningCount = tasks.filter((task) => !task.archived && task.status === 'running').length
  const dotClass = subtaskSummaryDotClass(tasks)

  return (
    <div
      data-testid="task-console-master-toolbar"
      className="flex min-h-9 shrink-0 flex-wrap items-center justify-between gap-x-2 gap-y-1 border-b border-border bg-background px-3 py-1"
    >
      <div className="flex min-w-0 items-center gap-2">
        <Button
          type="button"
          variant={taskListCollapsed ? 'outline' : 'secondary'}
          size="sm"
          data-testid="task-console-subtasks-toggle-btn"
          aria-pressed={!taskListCollapsed}
          title={
            taskListCollapsed
              ? t('settings.taskConsole.layout.expandSubtasks', 'Show subtasks panel')
              : t('settings.taskConsole.layout.collapseSubtasks', 'Hide subtasks panel')
          }
          onClick={toggleTaskListCollapsed}
        >
          <PanelLeft className="size-3.5" aria-hidden />
          <span>
            {t('settings.taskConsole.subtasks', 'Subtasks')} · {activeCount}
          </span>
          {runningCount > 0 ? (
            <span className="text-[11px] text-muted-foreground">
              (
              {t('settings.taskConsole.layout.runningCount', '{{count}} running', {
                count: runningCount
              })}
              )
            </span>
          ) : null}
          {dotClass ? <span className={`size-1.5 shrink-0 rounded-full ${dotClass}`} /> : null}
        </Button>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
        <Button
          type="button"
          variant="outline"
          size="sm"
          title={t('settings.taskConsole.workflowPlanList', 'Plans')}
          onClick={onOpenPlans}
        >
          <ClipboardList className="size-3.5" aria-hidden />
          <span>
            {planCount
              ? t('settings.taskConsole.workflowPlanListWithCount', 'Plans ({{total}})', {
                  total: planCount
                })
              : t('settings.taskConsole.workflowPlanList', 'Plans')}
          </span>
        </Button>
        <Button
          type="button"
          variant={contractsOpen ? 'secondary' : 'outline'}
          size="sm"
          data-testid="task-console-contracts-btn"
          title={t('settings.taskConsole.contracts.button', 'Shared contracts')}
          onClick={onToggleContracts}
        >
          <BookOpen className="size-3.5" aria-hidden />
          <span>
            {contractCount > 0
              ? t('settings.taskConsole.contracts.buttonWithCount', 'Contracts ({{total}})', {
                  total: contractCount
                })
              : t('settings.taskConsole.contracts.button', 'Shared contracts')}
          </span>
        </Button>
        {group.baseBranch ? (
          <TaskConsoleMergeDialog
            groupId={group.id}
            disabled={!tasks.some((task) => task.taskKind === 'work')}
          />
        ) : null}
      </div>
    </div>
  )
}
