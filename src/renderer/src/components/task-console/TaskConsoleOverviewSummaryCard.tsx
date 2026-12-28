import type React from 'react'
import { AlertTriangle, CheckCircle2, ListChecks, Loader, Sparkles } from 'lucide-react'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import { TaskConsoleOverviewBranch } from './TaskConsoleOverviewBranch'
import { TaskConsoleRichMarkdown } from './TaskConsoleRichMarkdown'
import type { TaskConsoleOverviewSnapshot } from './task-console-overview-board'

export function TaskConsoleOverviewSummaryCard({
  snapshot,
  generating,
  error,
  activeModelLabel
}: {
  snapshot: TaskConsoleOverviewSnapshot | null
  generating: boolean
  error: string | null
  activeModelLabel?: string
}): React.JSX.Element | null {
  const t = useTranslate()
  const locale = useIntlLocale()

  const formattedTime = snapshot
    ? new Intl.DateTimeFormat(locale, {
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
      }).format(snapshot.generatedAt)
    : null

  if (!snapshot && !error && !generating) {
    return null
  }
  const sections = snapshot
    ? [
        {
          label: t('settings.taskConsole.overview.highlights', 'Key results'),
          Icon: CheckCircle2,
          tone: 'text-status-success',
          items: [...new Set(snapshot.highlights)]
        },
        {
          label: t('settings.taskConsole.overview.risks', 'Risks and blockers'),
          Icon: AlertTriangle,
          tone: 'text-status-warning-text',
          items: [...new Set(snapshot.risks)]
        },
        {
          label: t('settings.taskConsole.overview.nextSteps', 'Next steps'),
          Icon: ListChecks,
          tone: 'text-callout-note',
          items: [...new Set(snapshot.nextSteps)]
        }
      ]
    : []
  return (
    <TaskConsoleOverviewBranch
      key={generating ? 'loading' : error ? 'error' : 'summary'}
      label={
        <>
          <Sparkles className="size-4" />
          {t('settings.taskConsole.overview.aiSection', 'AI summary')}
        </>
      }
    >
      {error && (
        <li>
          <p
            role="alert"
            className="rounded-xl border bg-card p-3 text-xs wrap-anywhere text-destructive"
          >
            {error}
          </p>
        </li>
      )}
      {generating ? (
        <li>
          <div
            role="status"
            className="flex items-center gap-2 rounded-xl border bg-card p-3 text-xs wrap-anywhere"
          >
            <Loader className="size-4 shrink-0 animate-spin" />
            {activeModelLabel}…
          </div>
        </li>
      ) : (
        snapshot && (
          <>
            <li>
              <div className="w-full rounded-xl border bg-card p-3 text-xs wrap-anywhere shadow-xs">
                <TaskConsoleRichMarkdown content={snapshot.rawMarkdown || snapshot.headline} />
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {snapshot.modelLabel} · {formattedTime} ·{' '}
                  {t('settings.taskConsole.overview.activeTasks', 'Active tasks')}{' '}
                  {snapshot.taskCount}
                </p>
              </div>
            </li>
            {sections.map(
              ({ label, Icon, tone, items }) =>
                items.length > 0 && (
                  <li key={label}>
                    <details
                      open
                      className="w-full rounded-xl border bg-card px-3 text-xs shadow-xs"
                    >
                      <summary className="cursor-pointer py-2.5 font-medium">
                        <Icon className={`mx-1 inline-block size-4 ${tone}`} />
                        {label} · {items.length}
                      </summary>
                      {items.map((item) => (
                        <p className="border-t py-2 leading-relaxed wrap-anywhere" key={item}>
                          {item}
                        </p>
                      ))}
                    </details>
                  </li>
                )
            )}
          </>
        )
      )}
    </TaskConsoleOverviewBranch>
  )
}
