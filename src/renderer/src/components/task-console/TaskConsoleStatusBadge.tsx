import { useTranslate } from '@/i18n/use-translate'
import {
  CircleAlert,
  CircleCheck,
  Clock,
  Loader,
  TriangleAlert,
  type LucideIcon
} from 'lucide-react'
import type { TaskConsoleTaskStatus } from '../../../../shared/task-console/task-console-types'

type StatusStyle = {
  label: (t: ReturnType<typeof useTranslate>) => string
  Icon: LucideIcon
  className: string
  iconClassName?: string
  animated?: boolean
}

const STATUS_STYLE: Record<TaskConsoleTaskStatus, StatusStyle> = {
  pending: {
    label: (t) => t('settings.taskConsole.workspaceStatusPending', 'Queued'),
    Icon: Clock,
    className: 'bg-muted text-muted-foreground ring-border/70'
  },
  running: {
    label: (t) => t('settings.taskConsole.workspaceStatusRunning', 'Running'),
    Icon: Loader,
    className: 'bg-callout-note/12 text-callout-note ring-callout-note/25',
    iconClassName: 'animate-spin [animation-duration:1.4s] motion-reduce:animate-none',
    animated: true
  },
  waiting_input: {
    label: (t) => t('settings.taskConsole.workspaceStatusWaiting', 'Waiting for input'),
    Icon: TriangleAlert,
    className: 'bg-status-warning-background text-status-warning-text ring-status-warning-border'
  },
  completed: {
    label: (t) => t('settings.taskConsole.workspaceStatusCompleted', 'Completed'),
    Icon: CircleCheck,
    className: 'bg-status-success-background text-status-success ring-status-success-border'
  },
  error: {
    label: (t) => t('settings.taskConsole.workspaceStatusError', 'Error'),
    Icon: CircleAlert,
    className: 'bg-destructive/12 text-destructive ring-destructive/25'
  }
}

export function TaskConsoleStatusBadge({
  status
}: {
  status: TaskConsoleTaskStatus
}): React.JSX.Element {
  const t = useTranslate()
  const { label, Icon, className, iconClassName, animated } = STATUS_STYLE[status]
  return (
    <span
      data-testid={`task-console-status-badge-${status}`}
      className={`relative inline-flex shrink-0 items-center gap-1 overflow-hidden rounded-md px-2 py-0.5 text-[11px] leading-4 font-medium ring-1 ring-inset ${className}`}
    >
      {animated ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 animate-pulse bg-callout-note/12 motion-reduce:animate-none"
        />
      ) : null}
      <Icon aria-hidden="true" className={`relative size-3 shrink-0 ${iconClassName ?? ''}`} />
      <span className="relative">{label(t)}</span>
    </span>
  )
}
