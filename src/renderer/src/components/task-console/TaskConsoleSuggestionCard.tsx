import { useState } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { Check, MessageSquare, Pencil, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import {
  confirmTaskConsoleSuggestion,
  type TaskConsoleSuggestionCard as Suggestion,
  updateTaskConsoleSuggestion
} from './task-console-suggestions'
import { listTaskConsoleRouteCandidates } from './task-console-route-candidates'
import { TaskConsoleMessageAttachments } from './TaskConsoleMessageAttachments'
import { reconcileTaskConsoleSuggestion } from './task-console-suggestion-recovery'
import { useTaskConsoleStore } from './task-console-store'
import {
  mayConfirmTaskConsoleSuggestion,
  mayEditTaskConsoleSuggestion
} from './task-console-suggestion-records'

export function TaskConsoleSuggestionCard({
  card,
  onDiscuss
}: {
  card: Suggestion
  onDiscuss?: (card: Suggestion) => void
}): React.JSX.Element {
  const t = useTranslate()
  const [editing, setEditing] = useState(false)
  const [prompt, setPrompt] = useState(card.prompt)
  const [handle, setHandle] = useState(card.selectedHandle)
  const [choices, setChoices] = useState(card.candidates)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const selected = card.candidates.find((candidate) => candidate.handle === card.selectedHandle)
  const editSelection = choices.find((candidate) => candidate.handle === handle)
  const showError = error ?? card.error
  const canEdit = mayEditTaskConsoleSuggestion(card)
  const canConfirm = mayConfirmTaskConsoleSuggestion(card)
  const failed = card.status === 'failed'
  const taskFailed = useTaskConsoleStore((state) =>
    state.detail?.tasks.some(({ alias, status }) => alias === card.taskAlias && status === 'error')
  )
  const canRecheck =
    !!card.launch &&
    (card.status === 'dispatching' ||
      (card.status === 'dispatched' && taskFailed) ||
      (failed && card.launch.recovery === 'locked'))

  const act = async (work: () => Promise<void>): Promise<void> => {
    setPending(true)
    setError(null)
    try {
      await work()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    }
    setPending(false)
  }

  return (
    <section className="flex min-w-0 flex-col gap-3 rounded-xl border border-border bg-card p-3 text-xs">
      <header className="flex min-w-0 flex-wrap items-center gap-2">
        <Sparkles className="size-4 shrink-0 text-primary" aria-hidden="true" />
        <h3 className="min-w-0 font-semibold wrap-anywhere">{card.title}</h3>
        <span className="text-muted-foreground">
          {t(
            'settings.taskConsole.suggestionVersion',
            'Suggestion · Local rules · Version {{revision}}',
            { revision: card.revision }
          )}
        </span>
      </header>
      {editing ? (
        <div className="flex flex-col gap-2">
          <Textarea
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            aria-label={t('settings.taskConsole.suggestionTaskDescription', 'Task description')}
            disabled={pending}
          />
          <Select value={handle || undefined} onValueChange={setHandle} disabled={pending}>
            <SelectTrigger
              aria-label={t('settings.taskConsole.suggestionSelectAgent', 'Select agent')}
              className="w-full"
            >
              <SelectValue
                placeholder={t('settings.taskConsole.suggestionSelectAgent', 'Select agent')}
              />
            </SelectTrigger>
            <SelectContent>
              {choices.map((candidate) => (
                <SelectItem key={candidate.handle} value={candidate.handle}>
                  @{candidate.handle} · {candidate.agent} · {candidate.model}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {editSelection ? <p className="text-muted-foreground">{editSelection.reason}</p> : null}
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="ghost" size="sm" disabled={pending} onClick={() => setEditing(false)}>
              {t('settings.taskConsole.suggestionCancel', 'Cancel')}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={pending || !handle || (!prompt.trim() && card.attachments.length === 0)}
              onClick={() =>
                void act(async () => {
                  await updateTaskConsoleSuggestion({
                    groupId: card.groupId,
                    cardId: card.id,
                    revision: card.revision,
                    prompt: prompt.trim(),
                    handle
                  })
                  setEditing(false)
                })
              }
            >
              {t('settings.taskConsole.suggestionSaveVersion', 'Save this version')}
            </Button>
          </div>
        </div>
      ) : (
        <>
          <p className="whitespace-pre-wrap wrap-anywhere">
            {card.prompt || t('settings.taskConsole.suggestionImageTask', 'Image task')}
          </p>
          <TaskConsoleMessageAttachments attachments={card.attachments} />
          {selected ? (
            <div className="rounded-md border border-border/60 bg-muted/40 px-3 py-2">
              <p className="font-medium wrap-anywhere">
                @{selected.handle} · {selected.agent} · {selected.model}
              </p>
              <p className="mt-1 text-muted-foreground">{selected.reason}</p>
            </div>
          ) : (
            <p className="text-muted-foreground">
              {t(
                'settings.taskConsole.suggestionNoCandidate',
                'No candidate agents support manual approval.'
              )}
            </p>
          )}
          {canEdit && card.candidates.length > 1 ? (
            <ul
              aria-label={t(
                'settings.taskConsole.suggestionAlternatives',
                'Other candidate agents'
              )}
              className="flex flex-wrap gap-x-2 gap-y-1 text-muted-foreground"
            >
              {card.candidates
                .filter((candidate) => candidate.handle !== card.selectedHandle)
                .slice(0, 3)
                .map((candidate) => (
                  <li key={candidate.handle} title={candidate.reason} className="wrap-anywhere">
                    @{candidate.handle}
                  </li>
                ))}
            </ul>
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            {onDiscuss ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => onDiscuss(card)}
                disabled={pending}
              >
                <MessageSquare className="size-3.5" aria-hidden="true" />{' '}
                {t('settings.taskConsole.suggestionDiscuss', 'Continue discussion')}
              </Button>
            ) : null}
            {canEdit ? (
              <Button
                variant="ghost"
                size="sm"
                disabled={pending}
                onClick={() =>
                  void act(async () => {
                    const fresh = await listTaskConsoleRouteCandidates(card.prompt)
                    setPrompt(card.prompt)
                    setChoices(fresh)
                    setHandle(
                      fresh.some(({ handle }) => handle === card.selectedHandle)
                        ? card.selectedHandle
                        : ''
                    )
                    setEditing(true)
                  })
                }
              >
                <Pencil className="size-3.5" aria-hidden="true" />{' '}
                {t('settings.taskConsole.suggestionEdit', 'Edit requirements or change agent')}
              </Button>
            ) : null}
            {canConfirm ? (
              <Button
                size="sm"
                disabled={!selected || pending}
                onClick={() => void act(() => confirmTaskConsoleSuggestion(card))}
              >
                <Check className="size-3.5" aria-hidden="true" />{' '}
                {failed
                  ? t('settings.taskConsole.suggestionRetry', 'Retry dispatch')
                  : t('settings.taskConsole.suggestionConfirm', 'Confirm dispatch')}
              </Button>
            ) : null}
            {canRecheck ? (
              <Button
                variant="outline"
                size="sm"
                disabled={pending}
                onClick={() =>
                  void act(async () => {
                    if (!(await reconcileTaskConsoleSuggestion(card))) {
                      setError(
                        t(
                          'settings.taskConsole.suggestionNoSafeRecheck',
                          'No new result allows a safe retry. Check the original task before continuing.'
                        )
                      )
                    }
                  })
                }
              >
                {t('settings.taskConsole.suggestionRecheck', 'Check dispatch result')}
              </Button>
            ) : null}
            {card.status === 'dispatched' && card.taskAlias ? (
              <span className="text-muted-foreground">
                {t('settings.taskConsole.suggestionDispatched', 'Dispatched @{{alias}}', {
                  alias: card.taskAlias
                })}
              </span>
            ) : null}
            {card.status === 'dispatching' ? (
              <span role="status" className="text-muted-foreground">
                {t(
                  'settings.taskConsole.suggestionChecking',
                  'Checking dispatch. If you just restarted, check the task list first.'
                )}
              </span>
            ) : null}
          </div>
        </>
      )}
      {failed && !canEdit ? (
        <p className="text-muted-foreground">
          {card.launch?.recovery === 'retry-bound'
            ? t(
                'settings.taskConsole.suggestionBoundRetry',
                'This card is bound to @{{alias}}. Retrying keeps the same task and instructions.',
                { alias: card.taskAlias ?? card.selectedHandle }
              )
            : card.taskAlias
              ? t(
                  'settings.taskConsole.suggestionBoundLocked',
                  'Dispatch is locked to avoid duplicate work. Check @{{alias}} before continuing.',
                  { alias: card.taskAlias }
                )
              : t(
                  'settings.taskConsole.suggestionUnknownLocked',
                  'The previous dispatch could not be verified. Check the task list before creating a new suggestion.'
                )}
        </p>
      ) : null}
      {showError ? (
        <p role="alert" className="text-destructive">
          {showError}
        </p>
      ) : null}
    </section>
  )
}
