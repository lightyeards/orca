import { useTranslate } from '@/i18n/use-translate'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import type { DiscussionDistillCard } from './task-console-discussion-state'
import {
  buildTaskConsoleDistilledPrompt,
  estimateTaskConsoleTokens,
  TASK_CONSOLE_DISTILL_MAX_BUDGET
} from './task-console-distill'

export function TaskConsoleDistillCard({
  card,
  update,
  busy,
  onPrepare,
  onConfirm,
  onCancel
}: {
  card: DiscussionDistillCard
  update: (patch: Partial<DiscussionDistillCard>, invalidate?: boolean) => void
  busy: boolean
  onPrepare: () => void
  onConfirm: (mode: 'with-context' | 'question-only') => void
  onCancel: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const { proposal } = card
  const tokens = proposal
    ? estimateTaskConsoleTokens(
        [proposal.context, card.includeModelViews ? proposal.modelViews : ''].join('\n')
      )
    : 0
  const savedPercent =
    proposal && proposal.originalTokens > 0 && tokens < proposal.originalTokens
      ? Math.round(((proposal.originalTokens - tokens) / proposal.originalTokens) * 100)
      : null
  const locked = busy || card.state === 'sending' || card.state === 'unknown'
  const budgetValid =
    Number.isInteger(card.budget) &&
    card.budget > 0 &&
    card.budget <= TASK_CONSOLE_DISTILL_MAX_BUDGET
  return (
    <section className="scrollbar-sleek max-h-[55%] space-y-2 overflow-y-auto border-t border-border p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold">
          {t('settings.taskConsole.distillReview', 'Review context before sending')}
        </h3>
        <p className="text-xs text-muted-foreground">
          {card.target.baseAgent} ·{' '}
          {card.target.model || t('settings.taskConsole.workspaceDefaultModel', 'Default model')}
        </p>
      </div>
      <Textarea
        aria-label={t('settings.taskConsole.distillQuestion', 'Original question')}
        value={card.question}
        maxLength={12_000}
        rows={2}
        disabled={locked}
        onChange={(event) => update({ question: event.target.value }, true)}
      />
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <Select
          disabled={locked}
          value={[300, 800, 1500].includes(card.budget) ? String(card.budget) : 'custom'}
          onValueChange={(value) =>
            update({ budget: value === 'custom' ? 1000 : Number(value) }, true)
          }
        >
          <SelectTrigger
            aria-label={t('settings.taskConsole.distillBudget', 'Context token budget')}
            size="sm"
            className="w-auto"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="300">
              {t('settings.taskConsole.distillBudgetBrief', 'Brief (300)')}
            </SelectItem>
            <SelectItem value="800">
              {t('settings.taskConsole.distillBudgetBalanced', 'Balanced (800)')}
            </SelectItem>
            <SelectItem value="1500">
              {t('settings.taskConsole.distillBudgetDetailed', 'Detailed (1,500)')}
            </SelectItem>
            <SelectItem value="custom">
              {t('settings.taskConsole.distillBudgetCustom', 'Custom')}
            </SelectItem>
          </SelectContent>
        </Select>
        {![300, 800, 1500].includes(card.budget) ? (
          <Input
            aria-label={t('settings.taskConsole.distillBudget', 'Context token budget')}
            type="number"
            min={1}
            max={TASK_CONSOLE_DISTILL_MAX_BUDGET}
            className="w-24"
            disabled={locked}
            value={card.budget || ''}
            onChange={(event) => update({ budget: Number(event.target.value) }, true)}
          />
        ) : null}
        <label className="flex items-center gap-2">
          <Checkbox
            checked={card.includeModelViews}
            disabled={locked}
            onCheckedChange={(checked) => update({ includeModelViews: checked === true }, true)}
          />
          {t('settings.taskConsole.distillIncludeViews', 'Include past model opinions for review')}
        </label>
      </div>
      {proposal ? (
        <>
          <p className="text-xs text-muted-foreground">
            {proposal.usedModel
              ? t(
                  'settings.taskConsole.distillPreparedBy',
                  'Prepared by {{harness}} · {{model}}.',
                  {
                    harness: proposal.harness,
                    model: proposal.model
                  }
                )
              : t(
                  'settings.taskConsole.distillNoPrepCall',
                  'No preparation model was called.'
                )}{' '}
            {t(
              'settings.taskConsole.distillEstimate',
              'Estimated history tokens: {{before}} → {{after}}. Reviewed {{reviewed}} messages, cited {{cited}}.',
              {
                before: proposal.originalTokens,
                after: tokens,
                reviewed: proposal.processedSourceIds.length,
                cited: proposal.sourceIds.length
              }
            )}
            {savedPercent !== null
              ? ` ${t('settings.taskConsole.distillSavedPercent', '(~{{saved}}% smaller, non-billing estimate)', { saved: savedPercent })}`
              : ''}
          </p>
          {proposal.sourceIds.length ? (
            <details className="text-xs text-muted-foreground">
              <summary>
                {t('settings.taskConsole.distillSources', 'Local message references')}
              </summary>
              <ul className="space-y-1 font-mono wrap-anywhere">
                {proposal.sourceIds.map((id) => (
                  <li key={id}>{id}</li>
                ))}
              </ul>
            </details>
          ) : null}
          {proposal.sourceWarning ? (
            <p className="text-xs text-muted-foreground">{proposal.sourceWarning}</p>
          ) : null}
          {proposal.redacted ? (
            <p className="text-xs text-muted-foreground">
              {t(
                'settings.taskConsole.distillRedacted',
                'Possible credentials were removed from historical material.'
              )}
            </p>
          ) : null}
          <Textarea
            aria-label={t('settings.taskConsole.distillContext', 'Context to send')}
            value={proposal.context}
            disabled={locked}
            rows={4}
            maxLength={18_000}
            onChange={(event) => update({ proposal: { ...proposal, context: event.target.value } })}
          />
          {card.includeModelViews ? (
            <Textarea
              aria-label={t('settings.taskConsole.distillOpinions', 'Unverified model opinions')}
              value={proposal.modelViews}
              disabled={locked}
              rows={2}
              maxLength={10_000}
              onChange={(event) =>
                update({ proposal: { ...proposal, modelViews: event.target.value } })
              }
            />
          ) : null}
        </>
      ) : null}
      {proposal && card.state === 'draft' ? (
        <details className="text-xs text-muted-foreground">
          <summary>
            {t('settings.taskConsole.distillExactText', 'Preview exact outgoing text')}
          </summary>
          <pre className="whitespace-pre-wrap wrap-anywhere rounded-md border border-border p-2 text-foreground">
            {buildTaskConsoleDistilledPrompt({
              question: card.question,
              context: proposal.context,
              modelViews: card.includeModelViews ? proposal.modelViews : undefined
            })}
          </pre>
        </details>
      ) : null}
      {proposal?.budgetWarning || tokens > card.budget ? (
        <p role="status" className="text-xs text-muted-foreground">
          {t(
            'settings.taskConsole.distillBudgetWarning',
            'Some relevant material may not fit. Review the excerpt or increase the budget and prepare it again.'
          )}
        </p>
      ) : null}
      {card.notice ? (
        <p role="status" className="wrap-anywhere text-xs text-destructive">
          {card.notice}
        </p>
      ) : null}
      {card.state === 'preparing' ? (
        <p role="status" className="text-xs text-muted-foreground">
          {busy
            ? t('settings.taskConsole.distillPreparing', 'Preparing relevant history…')
            : t(
                'settings.taskConsole.distillInterrupted',
                'Preparation did not finish. Prepare again or send only the question.'
              )}
        </p>
      ) : null}
      <div className="flex flex-wrap justify-end gap-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={card.state === 'sending' || card.state === 'unknown'}
          onClick={onCancel}
        >
          {t('settings.taskConsole.distillCancel', 'Cancel')}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={locked || !budgetValid || !card.question.trim()}
          onClick={onPrepare}
        >
          {t('settings.taskConsole.distillPrepareAgain', 'Prepare again')}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={locked || !card.question.trim()}
          onClick={() => onConfirm('question-only')}
        >
          {t('settings.taskConsole.distillQuestionOnly', 'Send question only')}
        </Button>
        <Button
          type="button"
          size="sm"
          disabled={
            locked || !budgetValid || tokens > card.budget || card.state !== 'draft' || !proposal
          }
          onClick={() => onConfirm('with-context')}
        >
          {t('settings.taskConsole.distillConfirm', 'Confirm and send')}
        </Button>
      </div>
    </section>
  )
}
