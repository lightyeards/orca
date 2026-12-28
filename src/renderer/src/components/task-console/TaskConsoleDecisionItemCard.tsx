import React from 'react'
import { ArrowUpRight, Pencil, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import type {
  TaskConsoleDecisionCategory,
  TaskConsoleDecisionItem
} from '../../../../shared/task-console/task-console-decisions'

export function TaskConsoleDecisionItemCard({
  item,
  categoryLabel,
  sourceLabel,
  onJumpSource,
  onEdit,
  onToggleStatus,
  onDelete
}: {
  item: TaskConsoleDecisionItem
  categoryLabel: (category: TaskConsoleDecisionCategory) => string
  sourceLabel: (source: TaskConsoleDecisionItem['source']) => string
  onJumpSource: (item: TaskConsoleDecisionItem) => void
  onEdit: (item: TaskConsoleDecisionItem) => void
  onToggleStatus: (item: TaskConsoleDecisionItem) => void
  onDelete: (id: string) => void
}): React.JSX.Element {
  const t = useTranslate()

  return (
    <li
      data-testid={`decision-item-${item.id}`}
      className={
        item.status === 'superseded'
          ? 'space-y-2 rounded-lg border border-border/60 bg-muted/20 p-3.5 opacity-70'
          : 'space-y-2 rounded-lg border border-border bg-card p-3.5'
      }
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-foreground">
            {categoryLabel(item.category)}
          </span>
          <span className="rounded bg-muted/70 px-1.5 py-0.5 text-[10px] text-muted-foreground">
            {sourceLabel(item.source)}
          </span>
          {item.status === 'superseded' ? (
            <span className="rounded bg-status-warning-background px-1.5 py-0.5 text-[10px] font-medium text-status-warning-text">
              {t('settings.taskConsole.decisions.superseded', 'Superseded')}
            </span>
          ) : null}
          <h3 className="text-sm font-semibold text-foreground">{item.title}</h3>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <Button type="button" variant="ghost" size="xs" onClick={() => onJumpSource(item)}>
            {t('settings.taskConsole.decisions.jumpSource', 'Source chat')}
            <ArrowUpRight className="size-3" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label={t('settings.taskConsole.decisions.edit', 'Edit entry')}
            onClick={() => onEdit(item)}
          >
            <Pencil className="size-3.5" />
          </Button>
          <Button type="button" variant="ghost" size="xs" onClick={() => onToggleStatus(item)}>
            {item.status === 'confirmed'
              ? t('settings.taskConsole.decisions.markSuperseded', 'Supersede')
              : t('settings.taskConsole.decisions.restoreConfirmed', 'Restore')}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label={t('settings.taskConsole.decisions.delete', 'Delete entry')}
            onClick={() => onDelete(item.id)}
          >
            <Trash2 className="size-3.5" />
          </Button>
        </div>
      </div>

      {item.question ? (
        <p className="text-xs text-muted-foreground">
          <span className="font-medium text-foreground/80">
            {t('settings.taskConsole.decisions.questionLabel', 'Question: ')}
          </span>
          {item.question}
        </p>
      ) : null}

      <div className="rounded-md border border-status-success-border bg-status-success-background/60 px-3 py-2 text-xs text-foreground">
        <span className="font-medium text-status-success">
          {t('settings.taskConsole.decisions.conclusionLabel', 'Confirmed: ')}
        </span>
        <span className="whitespace-pre-wrap">{item.decision}</span>
      </div>

      {item.rationale ? (
        <p className="text-xs text-muted-foreground">
          <span className="font-medium text-foreground/80">
            {t('settings.taskConsole.decisions.rationaleLabel', 'Rationale: ')}
          </span>
          {item.rationale}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
        {item.sourceAlias ? (
          <span className="font-mono text-primary">@{item.sourceAlias}</span>
        ) : null}
        <span>{new Date(item.updatedAt).toLocaleString('zh-CN', { hour12: false })}</span>
      </div>
    </li>
  )
}
