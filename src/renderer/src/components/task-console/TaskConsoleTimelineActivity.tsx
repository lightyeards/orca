import { TaskConsoleRecoveryActions } from './TaskConsoleRecoveryActions'
import {
  ArrowUpRight,
  ChevronRight,
  Eye,
  ListTodo,
  Mail,
  MessageSquareWarning,
  ShieldCheck
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import type {
  TaskConsoleActivityKind,
  TaskConsoleMessage,
  TaskConsoleTask
} from '../../../../shared/task-console/task-console-types'
import { TaskConsoleMessageAttachments } from './TaskConsoleMessageAttachments'
import { TaskConsoleMessageTime } from './TaskConsoleMessageTime'
import { TaskConsoleStatusBadge } from './TaskConsoleStatusBadge'
import { openTaskConsoleChanges } from './task-console-open-changes'

export function TaskConsoleTimelineActivity({
  kind,
  message,
  task,
  onPreview,
  onJump
}: {
  kind: TaskConsoleActivityKind
  message: TaskConsoleMessage
  task: TaskConsoleTask | undefined
  onPreview: (taskId: string) => void
  onJump: (task: TaskConsoleTask) => void
}): React.JSX.Element {
  const t = useTranslate()
  const alias = task?.alias ?? message.targetAlias ?? ''
  const original = (
    <div className="mt-2 border-l border-border pl-3 text-xs text-foreground">
      {message.content ? (
        <p className="wrap-anywhere whitespace-pre-wrap">{message.content}</p>
      ) : null}
      <TaskConsoleMessageAttachments attachments={message.attachments} />
    </div>
  )

  if (kind === 'dispatch') {
    return (
      <article className="space-y-2 rounded-lg border border-border bg-muted/25 px-3 py-2.5 text-xs">
        <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-muted-foreground">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <ListTodo aria-hidden="true" className="size-3.5" />
              {task?.taskKind === 'integration'
                ? t('settings.taskConsole.merge.activity', 'Worktree integration')
                : t('settings.taskConsole.timeline.dispatch', 'Task dispatch')}
            </span>
            {alias ? (
              <span className="wrap-anywhere font-mono text-foreground">@{alias}</span>
            ) : null}
            {task ? <TaskConsoleStatusBadge status={task.status} /> : null}
          </div>
          <TaskConsoleMessageTime timestamp={message.createdAt} />
        </header>
        {task && <TaskConsoleRecoveryActions task={task} />}
        <p className="line-clamp-2 wrap-anywhere text-sm font-medium text-foreground">
          {task?.prompt || task?.title || message.content}
        </p>
        <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
          <details className="group/activity min-w-0 flex-1">
            <summary className="flex min-h-6 w-fit cursor-pointer list-none items-center gap-1 text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden">
              <ChevronRight
                aria-hidden="true"
                className="size-3.5 shrink-0 group-open/activity:rotate-90"
              />
              {t('settings.taskConsole.timeline.original', 'Original instructions')}
            </summary>
            {original}
          </details>
          {task ? (
            <div className="flex flex-wrap items-center gap-1">
              <Button type="button" size="xs" variant="outline" onClick={() => onPreview(task.id)}>
                <Eye aria-hidden="true" />
                {t('settings.taskConsole.timeline.preview', 'Preview')}
              </Button>
              {task.worktreeId && task.branchName ? (
                <Button
                  type="button"
                  size="xs"
                  variant="ghost"
                  onClick={() => void openTaskConsoleChanges(task)}
                >
                  {t('settings.taskConsole.review.changes', 'View changes')}
                </Button>
              ) : null}
              <Button type="button" size="xs" variant="ghost" onClick={() => onJump(task)}>
                {t('settings.taskConsole.timeline.jump', 'Open task')}
                <ArrowUpRight aria-hidden="true" />
              </Button>
            </div>
          ) : null}
        </div>
      </article>
    )
  }

  if (kind === 'verifier' || kind === 'escalation' || kind === 'mailbox') {
    const isEscalation = kind === 'escalation'
    const isVerifier = kind === 'verifier'
    const Icon = isEscalation ? MessageSquareWarning : isVerifier ? ShieldCheck : Mail
    const heading = isEscalation
      ? t('settings.taskConsole.timeline.escalation', 'Confirmation escalation')
      : isVerifier
        ? t('settings.taskConsole.timeline.verifier', 'Independent Verifier')
        : t('settings.taskConsole.timeline.mailbox', 'Async mailbox')
    return (
      <article
        className={
          isEscalation
            ? 'space-y-1.5 rounded-lg border border-status-warning-border bg-status-warning-background/60 px-3 py-2.5 text-xs'
            : isVerifier
              ? 'space-y-1.5 rounded-lg border border-status-success-border bg-status-success-background/50 px-3 py-2.5 text-xs'
              : 'space-y-1.5 rounded-lg border border-border bg-muted/25 px-3 py-2.5 text-xs'
        }
      >
        <header className="flex flex-wrap items-center justify-between gap-2 text-muted-foreground">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            <Icon
              aria-hidden="true"
              className={
                isEscalation
                  ? 'size-3.5 text-status-warning-text'
                  : isVerifier
                    ? 'size-3.5 text-status-success'
                    : 'size-3.5 text-primary'
              }
            />
            <span className="font-medium text-foreground">{heading}</span>
            {alias ? <span className="font-mono text-primary">@{alias}</span> : null}
          </div>
          <div className="flex items-center gap-2">
            <TaskConsoleMessageTime timestamp={message.createdAt} />
            {task ? (
              <Button type="button" size="xs" variant="ghost" onClick={() => onJump(task)}>
                {t('settings.taskConsole.timeline.jump', 'Open task')}
                <ArrowUpRight aria-hidden="true" />
              </Button>
            ) : null}
          </div>
        </header>
        <p className="whitespace-pre-wrap wrap-anywhere leading-relaxed text-foreground">
          {message.content}
        </p>
      </article>
    )
  }

  const label =
    kind === 'followup'
      ? t('settings.taskConsole.timeline.followup', 'Follow-up for @{{alias}}', { alias })
      : t('settings.taskConsole.timeline.routing', 'Task routing')
  const snippet =
    kind === 'followup' ? message.content.replace(/^\s*@\S+\s*/u, '') : message.content
  return (
    <details className="group/activity rounded-md border border-border/70 px-3 py-1.5 text-xs">
      <summary className="flex min-h-6 cursor-pointer list-none flex-wrap items-center gap-x-2 gap-y-0.5 text-muted-foreground [&::-webkit-details-marker]:hidden">
        <span className="inline-flex min-w-0 items-center gap-1 font-medium text-foreground">
          <ChevronRight
            aria-hidden="true"
            className="size-3.5 shrink-0 text-muted-foreground group-open/activity:rotate-90"
          />
          <span className="wrap-anywhere">{label}</span>
        </span>
        <span className="min-w-0 flex-1 truncate group-open/activity:invisible">{snippet}</span>
        <TaskConsoleMessageTime timestamp={message.createdAt} />
      </summary>
      {original}
    </details>
  )
}
