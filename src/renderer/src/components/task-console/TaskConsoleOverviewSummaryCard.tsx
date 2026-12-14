import React from 'react'
import { AlertTriangle, CheckCircle2, ListChecks, Loader } from 'lucide-react'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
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
}): React.JSX.Element {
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

  return (
    <section
      className="space-y-3"
      aria-label={t('settings.taskConsole.overview.aiSection', 'AI 全局归纳')}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
          {t('settings.taskConsole.overview.aiSection', 'AI 全局归纳')}
        </h3>
        {snapshot ? (
          <div className="text-[11px] text-muted-foreground">
            {snapshot.modelLabel} · {formattedTime} · {snapshot.taskCount} 个活跃任务
          </div>
        ) : null}
      </div>

      {error ? (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {error}
        </div>
      ) : null}

      {generating ? (
        <div className="flex items-center gap-2 rounded-lg border border-border bg-card/50 px-4 py-6 text-xs text-muted-foreground">
          <Loader className="size-4 animate-spin text-primary" />
          <span>正在使用 {activeModelLabel ?? '所选模型'} 归纳当前任务集进展…</span>
        </div>
      ) : !snapshot ? (
        <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border px-4 py-8 text-center text-xs text-muted-foreground">
          <p>
            点击右上角「生成 AI 总结」，即可归纳本任务集的整体进展、关键产出、阻塞风险与下一步建议。
          </p>
        </div>
      ) : snapshot.rawMarkdown ? (
        <div className="rounded-lg border border-border bg-card/60 p-4 text-xs leading-relaxed whitespace-pre-wrap">
          {snapshot.rawMarkdown}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="rounded-lg border border-primary/25 bg-primary/5 px-4 py-3 text-sm font-medium text-foreground">
            {snapshot.headline}
          </div>

          <div className="grid gap-3 md:grid-cols-3">
            <div className="rounded-lg border border-border bg-card/60 p-3">
              <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-status-success">
                <CheckCircle2 className="size-3.5" />
                核心产出
              </div>
              {snapshot.highlights.length > 0 ? (
                <ul className="space-y-1.5 text-xs text-foreground/90">
                  {snapshot.highlights.map((item, idx) => (
                    <li key={idx} className="leading-relaxed">
                      • {item}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-muted-foreground">暂无已完成产出</p>
              )}
            </div>

            <div className="rounded-lg border border-border bg-card/60 p-3">
              <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-status-warning-text">
                <AlertTriangle className="size-3.5" />
                风险与阻塞
              </div>
              {snapshot.risks.length > 0 ? (
                <ul className="space-y-1.5 text-xs text-foreground/90">
                  {snapshot.risks.map((item, idx) => (
                    <li key={idx} className="leading-relaxed">
                      • {item}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-muted-foreground">暂未发现明显阻塞或冲突</p>
              )}
            </div>

            <div className="rounded-lg border border-border bg-card/60 p-3">
              <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-primary">
                <ListChecks className="size-3.5" />
                建议下一步
              </div>
              {snapshot.nextSteps.length > 0 ? (
                <ul className="space-y-1.5 text-xs text-foreground/90">
                  {snapshot.nextSteps.map((item, idx) => (
                    <li key={idx} className="leading-relaxed">
                      • {item}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-muted-foreground">暂无待办建议</p>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
