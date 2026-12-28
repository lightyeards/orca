import React, { useState } from 'react'
import { AlertTriangle, CheckCircle2, CornerDownLeft, RotateCcw, ScanSearch } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { useTranslate } from '@/i18n/use-translate'
import type { TaskConsoleEscalationItem } from './task-console-escalation-types'

export type DockErrorCardItem = {
  kind: 'task-error'
  id: string
  taskId: string
  sourceAlias: string
  errorMessage: string
  canRetryReadOnly: boolean
  updatedAt: number
}

export function TaskConsoleEscalationDockCard({
  item,
  submitting,
  onSelectEscalationOption,
  onSubmitEscalationReply,
  onDismissEscalation,
  onRetryError,
  onSendErrorGuidance,
  onDismissError
}: {
  item: TaskConsoleEscalationItem | DockErrorCardItem
  submitting: boolean
  onSelectEscalationOption?: (escalation: TaskConsoleEscalationItem, optionId: string) => void
  onSubmitEscalationReply?: (escalation: TaskConsoleEscalationItem, reply: string) => void
  onDismissEscalation?: (escalation: TaskConsoleEscalationItem) => void
  onRetryError?: (taskId: string, checkOnly: boolean) => void
  onSendErrorGuidance?: (taskId: string, guidance: string) => void
  onDismissError?: (taskId: string, updatedAt: number) => void
}): React.JSX.Element {
  const t = useTranslate()
  const [replyText, setReplyText] = useState('')

  if (item.kind === 'task-error') {
    return (
      <div data-testid={`task-console-error-dock-${item.sourceAlias}`} className="space-y-2.5">
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-foreground">
          <div className="mb-1 flex items-center gap-1.5 font-medium text-destructive">
            <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
            <span>
              {t('settings.taskConsole.dock.errorHeading', '@{{alias}} paused due to an error', {
                alias: item.sourceAlias
              })}
            </span>
          </div>
          <p className="whitespace-pre-wrap wrap-anywhere text-muted-foreground">
            {item.errorMessage}
          </p>
        </div>

        <div className="space-y-1.5">
          <button
            type="button"
            disabled={submitting}
            onClick={() => onRetryError?.(item.taskId, false)}
            className="flex w-full items-center gap-2 rounded-lg border border-question-option-border bg-background px-3 py-2 text-left text-xs transition-colors hover:bg-accent disabled:opacity-50"
          >
            <span className="flex size-5 shrink-0 items-center justify-center rounded bg-muted font-mono text-[11px] font-medium text-muted-foreground">
              1
            </span>
            <RotateCcw className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
            <span className="font-medium text-foreground">
              {t('settings.taskConsole.taskRecovery.retry', 'Resume task')}
            </span>
            <span className="ml-auto text-[11px] text-muted-foreground">
              {t('settings.taskConsole.dock.keepWorktree', 'Keep existing workspace progress')}
            </span>
          </button>

          {item.canRetryReadOnly ? (
            <button
              type="button"
              disabled={submitting}
              onClick={() => onRetryError?.(item.taskId, true)}
              className="flex w-full items-center gap-2 rounded-lg border border-question-option-border bg-background px-3 py-2 text-left text-xs transition-colors hover:bg-accent disabled:opacity-50"
            >
              <span className="flex size-5 shrink-0 items-center justify-center rounded bg-muted font-mono text-[11px] font-medium text-muted-foreground">
                2
              </span>
              <ScanSearch className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
              <span className="font-medium text-foreground">
                {t('settings.taskConsole.taskRecovery.readonly', 'Retry read-only')}
              </span>
            </button>
          ) : null}
        </div>

        <div className="flex items-end gap-2">
          <Textarea
            data-testid="dock-error-guidance-input"
            rows={2}
            value={replyText}
            disabled={submitting}
            onChange={(event) => setReplyText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey && replyText.trim()) {
                event.preventDefault()
                onSendErrorGuidance?.(item.taskId, replyText.trim())
                setReplyText('')
              }
            }}
            placeholder={t(
              'settings.taskConsole.dock.errorGuidancePlaceholder',
              'Or type guidance / explanation to resume @{{alias}}…',
              { alias: item.sourceAlias }
            )}
            className="flex-1"
          />
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={submitting}
            onClick={() => onDismissError?.(item.taskId, item.updatedAt)}
          >
            {t('settings.taskConsole.dock.dismiss', 'Ignore')}
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={submitting || !replyText.trim()}
            onClick={() => {
              if (replyText.trim()) {
                onSendErrorGuidance?.(item.taskId, replyText.trim())
                setReplyText('')
              }
            }}
          >
            <CornerDownLeft className="size-3.5" aria-hidden="true" />
            {t('settings.taskConsole.dock.resumeWithNote', 'Send & resume')}
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div data-testid={`task-console-escalation-dock-${item.id}`} className="space-y-2.5">
      <div className="space-y-1">
        <p className="text-sm font-medium text-foreground">{item.question || item.title}</p>
        {item.reason ? (
          <p className="whitespace-pre-wrap text-xs leading-relaxed text-muted-foreground">
            {item.reason}
          </p>
        ) : null}
      </div>

      {item.options.length > 0 ? (
        <div className="space-y-1.5">
          {item.options.map((option, idx) => (
            <button
              key={option.id}
              type="button"
              data-testid={`dock-escalation-option-${idx + 1}`}
              disabled={submitting}
              onClick={() => onSelectEscalationOption?.(item, option.id)}
              className="flex w-full items-start gap-2.5 rounded-lg border border-question-option-border bg-background px-3 py-2 text-left text-xs transition-colors hover:bg-accent disabled:opacity-50"
            >
              <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded bg-muted font-mono text-[11px] font-medium text-muted-foreground">
                {idx + 1}
              </span>
              <span className="min-w-0 flex-1 space-y-0.5">
                <span className="block font-medium text-foreground">{option.label}</span>
                {option.description ? (
                  <span className="block text-[11px] text-muted-foreground">
                    {option.description}
                  </span>
                ) : null}
              </span>
              {option.action === 'accept' ? (
                <CheckCircle2
                  className="mt-0.5 size-4 shrink-0 text-status-success"
                  aria-hidden="true"
                />
              ) : null}
            </button>
          ))}
        </div>
      ) : null}

      <div className="flex items-end gap-2">
        <Textarea
          data-testid="dock-escalation-reply-input"
          rows={2}
          value={replyText}
          disabled={submitting}
          onChange={(event) => setReplyText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey && replyText.trim()) {
              event.preventDefault()
              onSubmitEscalationReply?.(item, replyText.trim())
              setReplyText('')
            }
          }}
          placeholder={
            item.kind === 'stall'
              ? t(
                  'settings.taskConsole.dock.stallPlaceholder',
                  'Or type new guidance to interrupt & redirect this task…'
                )
              : t(
                  'settings.taskConsole.dock.replyPlaceholder',
                  'Type your decision or explanation (auto-saved to Confirmation Ledger)…'
                )
          }
          className="flex-1"
        />
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={submitting}
          onClick={() => onDismissEscalation?.(item)}
        >
          {t('settings.taskConsole.dock.dismiss', 'Ignore')}
        </Button>
        <Button
          type="button"
          size="sm"
          data-testid="dock-escalation-submit-btn"
          disabled={submitting || !replyText.trim()}
          onClick={() => {
            if (replyText.trim()) {
              onSubmitEscalationReply?.(item, replyText.trim())
              setReplyText('')
            }
          }}
        >
          <CornerDownLeft className="size-3.5" aria-hidden="true" />
          {t('settings.taskConsole.dock.confirmSubmit', 'Confirm & continue')}
        </Button>
      </div>
    </div>
  )
}
