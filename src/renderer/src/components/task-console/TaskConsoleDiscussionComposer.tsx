import { useEffect, useRef, useState } from 'react'
import { ArrowUp, Square } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { isImeOwnedKeyboardEvent } from '@/lib/text-input/ime/ime-composition-keyboard-event'
import { Button } from '@/components/ui/button'
import type {
  TaskConsoleAgentProfile,
  TaskConsoleGroup,
  TaskConsoleRoutingConfig
} from '../../../../shared/task-console/task-console-types'
import { TaskConsoleDistillCard } from './TaskConsoleDistillCard'
import {
  readDiscussionMaterials,
  TaskConsoleDiscussionLeftTools,
  TaskConsoleDiscussionMaterialChips,
  TaskConsoleDiscussionStatusBanner
} from './TaskConsoleDiscussionAccessMenu'
import { TaskConsoleDiscussionModelPicker } from './TaskConsoleDiscussionModelPicker'
import { TaskConsolePromptOverlay } from './TaskConsolePromptOverlay'
import type { DiscussionActiveRun } from './TaskConsoleDiscussionTranscript'
import { discussionOperationId } from './task-console-discussion-state'
import { discussionForkPreview } from './task-console-discussion-fork'
import { resolveDiscussionRoute, stopDiscussionTurn } from './task-console-discussion-runtime'
import { useTaskConsoleStore } from './task-console-store'
import type { DiscussionController } from './use-task-console-discussion'
import {
  parseTaskConsoleDistill,
  TASK_CONSOLE_DISTILL_DEFAULT_BUDGET
} from './task-console-distill'

export function TaskConsoleDiscussionComposer({
  group,
  discussion,
  profiles,
  routing,
  activeRun
}: {
  group: TaskConsoleGroup
  discussion: DiscussionController
  profiles: readonly TaskConsoleAgentProfile[]
  routing: TaskConsoleRoutingConfig
  activeRun: DiscussionActiveRun | null
}): React.JSX.Element | null {
  const t = useTranslate()
  const [addingMaterials, setAddingMaterials] = useState(false)
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const imagePickerRef = useRef<HTMLInputElement | null>(null)
  const filePickerRef = useRef<HTMLInputElement | null>(null)
  const { topic, selection, epoch, busy, persistenceError, edit } = discussion
  const pendingPrompts = useTaskConsoleStore((state) => state.pendingPrompts)

  useEffect(() => {
    const el = textareaRef.current
    if (!el) {
      return
    }
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`
  }, [topic?.draft])

  if (!topic) {
    return null
  }

  const inputDisabled = Boolean(busy || persistenceError || addingMaterials)
  const pending = topic.pending?.state === 'sending' || topic.pending?.state === 'unknown'
  const card = topic.card?.state !== 'sent' ? topic.card : null
  const forkPreview = discussionForkPreview(topic)
  const activeProfile = profiles.find(({ id }) => id === selection?.profileId) ?? null
  const activeSessionId = activeRun?.sessionId ?? epoch?.sessionId ?? null
  const waitingPrompt = activeSessionId
    ? (pendingPrompts.find(
        (prompt) => prompt.groupId === group.id && prompt.sessionId === activeSessionId
      ) ?? null)
    : null

  function addMaterials(files: readonly File[], images: boolean): void {
    if (!topic || inputDisabled || !files.length) {
      return
    }
    if (files.length + (images ? topic.attachments.length : topic.references.length) > 5) {
      discussion.setError(
        t('settings.taskConsole.flagshipFileLimit', 'Select at most five text files.')
      )
      return
    }
    const id = topic.id
    setAddingMaterials(true)
    void readDiscussionMaterials(group.id, files, images, t)
      .then((materials) => {
        edit(id, (previous) => ({
          ...previous,
          attachments: [...previous.attachments, ...materials.attachments],
          references: [...previous.references, ...materials.references]
        }))
      })
      .catch((reason: unknown) => discussion.setError(String(reason)))
      .finally(() => setAddingMaterials(false))
  }

  function submitInput(): void {
    if (!topic || !selection || inputDisabled || pending || activeRun) {
      return
    }
    const command = parseTaskConsoleDistill(topic.draft)
    if (!command) {
      discussion.submit()
    } else if (command.question.trim()) {
      discussion.prepare(command.question, TASK_CONSOLE_DISTILL_DEFAULT_BUDGET, false)
    } else {
      discussion.run('checking', async () => {
        const target = await resolveDiscussionRoute(
          selection.profileId,
          selection.model,
          selection.effort,
          selection.accessMode
        )
        edit(topic.id, (previous) => ({
          ...previous,
          draft: '',
          card: {
            id: discussionOperationId(),
            target,
            question: '',
            budget: TASK_CONSOLE_DISTILL_DEFAULT_BUDGET,
            includeModelViews: false,
            proposal: null,
            state: 'failed'
          }
        }))
        await discussion.flush()
      })
    }
  }

  const canSend =
    !inputDisabled &&
    !pending &&
    !activeRun &&
    Boolean(selection) &&
    Boolean(topic.draft.trim() || topic.references.length || topic.attachments.length)

  return (
    <div className="shrink-0 px-4 pt-1 pb-3">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-2">
        {card ? (
          <TaskConsoleDistillCard
            card={card}
            busy={Boolean(busy || persistenceError || pending)}
            update={(patch, invalidate) =>
              edit(topic.id, (previous) =>
                previous.card?.id === card.id
                  ? {
                      ...previous,
                      card: {
                        ...previous.card,
                        ...patch,
                        id: discussionOperationId(),
                        ...(invalidate
                          ? { state: 'failed' as const, proposal: null, notice: undefined }
                          : {})
                      }
                    }
                  : previous
              )
            }
            onPrepare={() => discussion.prepare(card.question, card.budget, card.includeModelViews)}
            onConfirm={discussion.submit}
            onCancel={discussion.cancelCard}
          />
        ) : (
          <>
            {activeSessionId ? (
              <TaskConsolePromptOverlay groupId={group.id} sessionId={activeSessionId} />
            ) : null}
            <TaskConsoleDiscussionStatusBanner
              busyDistill={busy === 'distill'}
              activeRun={activeRun}
              waitingPrompt={waitingPrompt}
              onStop={() => {
                if (activeRun) {
                  void stopDiscussionTurn(activeRun.sessionId, activeRun.turnId).catch(
                    (reason: unknown) => discussion.setError(String(reason))
                  )
                }
              }}
            />

            {forkPreview ? (
              <div
                role="status"
                className="space-y-1.5 rounded-xl border border-border bg-muted/40 px-3.5 py-2 text-xs text-muted-foreground"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    {t(
                      'settings.taskConsole.discussionForkComposerNotice',
                      'First send includes {{count}} branched message(s). Historical attachments are not sent.',
                      { count: forkPreview.count }
                    )}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={inputDisabled || pending}
                    onClick={() =>
                      edit(topic.id, (previous) =>
                        previous.fork
                          ? { ...previous, fork: { ...previous.fork, carryContext: false } }
                          : previous
                      )
                    }
                  >
                    {t(
                      'settings.taskConsole.discussionForkDrop',
                      'Continue without copied context'
                    )}
                  </Button>
                </div>
                <details>
                  <summary className="cursor-pointer">
                    {t(
                      'settings.taskConsole.discussionForkPreview',
                      'Preview branched context text'
                    )}
                  </summary>
                  <pre className="mt-1.5 max-h-36 overflow-y-auto whitespace-pre-wrap wrap-anywhere rounded-md border border-border bg-background p-2 text-foreground">
                    {forkPreview.text}
                  </pre>
                </details>
              </div>
            ) : null}

            <form
              data-testid="discussion-composer-card"
              className="rounded-2xl border border-border bg-card px-3.5 pt-3 pb-2.5 shadow-xs transition-colors focus-within:border-ring/60"
              onSubmit={(event) => {
                event.preventDefault()
                submitInput()
              }}
              onPaste={(event) => {
                const images = Array.from(event.clipboardData.files).filter((file) =>
                  file.type.startsWith('image/')
                )
                if (images.length) {
                  event.preventDefault()
                  addMaterials(images, true)
                }
              }}
            >
              <input
                ref={imagePickerRef}
                type="file"
                hidden
                multiple
                accept="image/png,image/jpeg,image/webp,image/gif"
                onChange={(event) => {
                  addMaterials(Array.from(event.target.files ?? []), true)
                  event.target.value = ''
                }}
              />
              <input
                ref={filePickerRef}
                type="file"
                hidden
                multiple
                onChange={(event) => {
                  addMaterials(Array.from(event.target.files ?? []), false)
                  event.target.value = ''
                }}
              />

              <TaskConsoleDiscussionMaterialChips
                attachments={topic.attachments}
                references={topic.references}
                disabled={inputDisabled}
                onRemoveAttachment={(id) =>
                  edit(topic.id, (previous) => ({
                    ...previous,
                    attachments: previous.attachments.filter((item) => item.id !== id)
                  }))
                }
                onRemoveReference={(id) =>
                  edit(topic.id, (previous) => ({
                    ...previous,
                    references: previous.references.filter((item) => item.id !== id)
                  }))
                }
              />

              <textarea
                ref={textareaRef}
                data-testid="discussion-composer-input"
                rows={1}
                aria-label={t('settings.taskConsole.discussionInput', 'Discussion message')}
                placeholder={t(
                  'settings.taskConsole.discussionComposerPlaceholder',
                  'Message or discuss this project, @distill to summarize context'
                )}
                value={topic.draft}
                maxLength={24_000}
                disabled={inputDisabled || pending}
                onChange={(event) =>
                  edit(topic.id, (previous) => ({ ...previous, draft: event.target.value }))
                }
                onKeyDown={(event) => {
                  if (isImeOwnedKeyboardEvent(event)) {
                    return
                  }
                  if (event.key === 'Enter' && !event.shiftKey) {
                    event.preventDefault()
                    submitInput()
                  }
                }}
                className="min-h-[40px] w-full resize-none bg-transparent text-sm leading-6 text-foreground outline-none placeholder:text-muted-foreground"
              />

              <div className="mt-2 flex items-center justify-between gap-2">
                <TaskConsoleDiscussionLeftTools
                  activeProfile={activeProfile}
                  accessMode={selection?.accessMode}
                  disabled={inputDisabled}
                  pending={pending}
                  hasSelection={Boolean(selection)}
                  onAttachImage={() => imagePickerRef.current?.click()}
                  onAttachFile={() => filePickerRef.current?.click()}
                  onInsertDistill={() => {
                    edit(topic.id, (previous) => ({
                      ...previous,
                      draft: parseTaskConsoleDistill(previous.draft)
                        ? previous.draft
                        : `@distill ${previous.draft}`
                    }))
                    textareaRef.current?.focus()
                  }}
                  onAccessModeChange={(accessMode) => {
                    if (!selection) {
                      return
                    }
                    discussion.changeModel({
                      profileId: selection.profileId,
                      model: selection.model,
                      effort: selection.effort,
                      accessMode
                    })
                  }}
                />

                <div className="flex min-w-0 items-center gap-1.5">
                  <TaskConsoleDiscussionModelPicker
                    group={group}
                    discussion={discussion}
                    profiles={profiles}
                    routing={routing}
                    disabled={inputDisabled || pending}
                  />
                  {activeRun ? (
                    <button
                      type="button"
                      data-testid="discussion-stop-btn"
                      aria-label={t('settings.taskConsole.discussionStop', 'Stop generating')}
                      onClick={() =>
                        void stopDiscussionTurn(activeRun.sessionId, activeRun.turnId).catch(
                          (reason: unknown) => discussion.setError(String(reason))
                        )
                      }
                      className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground transition-opacity hover:opacity-90"
                    >
                      <Square className="size-3.5 fill-current" />
                    </button>
                  ) : (
                    <button
                      type="submit"
                      data-testid="discussion-send-btn"
                      disabled={!canSend}
                      aria-label={t('settings.taskConsole.discussionSend', 'Send')}
                      className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-40"
                    >
                      <ArrowUp className="size-4" />
                    </button>
                  )}
                </div>
              </div>
            </form>

            <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
              <span>
                {epoch
                  ? t('settings.taskConsole.discussionSessionCurrent', 'Continuing current session')
                  : t(
                      'settings.taskConsole.discussionSessionNew',
                      'Next message starts a clean session'
                    )}
              </span>
              {activeProfile ? <span>· {activeProfile.baseAgent}</span> : null}
              {pending ? (
                <button
                  type="button"
                  disabled={inputDisabled}
                  onClick={discussion.checkDelivery}
                  className="underline decoration-dotted hover:text-foreground"
                >
                  {t('settings.taskConsole.discussionCheckDelivery', 'Check delivery')}
                </button>
              ) : null}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
