import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type RefObject,
  type SetStateAction
} from 'react'
import { HelpCircle, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { isImeOwnedKeyboardEvent } from '@/lib/text-input/ime/ime-composition-keyboard-event'
import { useTranslate } from '@/i18n/use-translate'
import {
  buildTaskConsoleAutocomplete,
  extractReferencedTaskAliases,
  isReadOnlyCheckIntent,
  isReadOnlyReferenceIntent,
  parseTaskConsoleInput
} from '../../../../shared/task-console/task-console-mention-parser'
import type {
  TaskConsoleAttachment,
  TaskConsoleGroup,
  TaskConsoleProjectEnvStatus,
  TaskConsoleTask
} from '../../../../shared/task-console/task-console-types'
import { DEFAULT_CONSOLE_AGENTS, dispatchTaskConsoleMessage } from './task-console-dispatcher'
import { TaskConsoleMentionMenu } from './TaskConsoleMentionMenu'
import {
  TaskConsoleComposerAttachments,
  TaskConsoleComposerFooter
} from './TaskConsoleComposerControls'
import { TaskConsoleComposerEnvSection } from './TaskConsoleProjectEnvBanner'
import { useTaskConsoleStore } from './task-console-store'

type SendDiscussion = (text: string, attachments: TaskConsoleAttachment[]) => Promise<void>

export type TaskConsoleComposerDiscussion = {
  title: string
  mode: 'suggestion'
  onExit: () => void
  onSend: SendDiscussion
}

export function TaskConsoleComposer({
  group,
  tasks,
  input,
  setInput,
  attachments,
  setAttachments,
  persistImageFiles,
  textareaRef,
  wideMode = false,
  discussion,
  onPlan,
  envStatus,
  settingUpEnv = false,
  envError,
  onInspectEnv,
  onSetupEnv,
  onAiSetupEnv
}: {
  group: TaskConsoleGroup
  tasks: TaskConsoleTask[]
  input: string
  setInput: Dispatch<SetStateAction<string>>
  attachments: TaskConsoleAttachment[]
  setAttachments: Dispatch<SetStateAction<TaskConsoleAttachment[]>>
  persistImageFiles: (files: FileList | File[]) => Promise<void>
  textareaRef: RefObject<HTMLTextAreaElement | null>
  wideMode?: boolean
  discussion?: TaskConsoleComposerDiscussion
  onPlan?: SendDiscussion
  envStatus?: TaskConsoleProjectEnvStatus | null
  settingUpEnv?: boolean
  envError?: string | null
  onInspectEnv?: () => Promise<TaskConsoleProjectEnvStatus | null>
  onSetupEnv?: () => Promise<boolean>
  onAiSetupEnv?: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const profiles = useTaskConsoleStore((state) => state.profiles)
  const openHelp = useTaskConsoleStore((state) => state.openHelp)
  const helpComposerDraft = useTaskConsoleStore((state) => state.helpComposerDraft)
  const clearHelpComposerDraft = useTaskConsoleStore((state) => state.clearHelpComposerDraft)
  const [consumedHelpDraftId, setConsumedHelpDraftId] = useState('')
  if (!discussion && helpComposerDraft && consumedHelpDraftId !== helpComposerDraft.id) {
    setConsumedHelpDraftId(helpComposerDraft.id)
    setInput(helpComposerDraft.text)
  }
  useEffect(() => {
    if (helpComposerDraft && helpComposerDraft.id === consumedHelpDraftId) {
      clearHelpComposerDraft(consumedHelpDraftId)
      requestAnimationFrame(() => textareaRef.current?.focus())
    }
  }, [clearHelpComposerDraft, consumedHelpDraftId, helpComposerDraft, textareaRef])
  const [sending, setSending] = useState(false)
  const inFlight = useRef(false)
  const [sendError, setSendError] = useState('')
  const [caret, setCaret] = useState<number | null>(null)
  const [activeIndex, setActiveIndex] = useState(0)
  const [preflightPending, setPreflightPending] = useState<{
    rawInput: string
    attachments: TaskConsoleAttachment[]
    isPlan: boolean
  } | null>(null)
  const listboxId = useId()

  const parsedPreview = useMemo(
    () =>
      discussion
        ? null
        : parseTaskConsoleInput(
            input,
            tasks.map((task) => task.alias),
            [...DEFAULT_CONSOLE_AGENTS, ...profiles.map((profile) => profile.handle)]
          ),
    [discussion, input, profiles, tasks]
  )
  const autoCheckDetected = Boolean(
    parsedPreview &&
    (parsedPreview.kind === 'spawn' || parsedPreview.kind === 'route_auto') &&
    isReadOnlyCheckIntent(parsedPreview.prompt)
  )
  const effectiveTaskMode: 'work' | 'check' = autoCheckDetected ? 'check' : 'work'

  const mentionMatch =
    discussion || caret === null
      ? null
      : /(^|\s)@([a-zA-Z0-9_-\u4e00-\u9fa5]*)$/.exec(input.slice(0, caret))
  const mentionStart = mentionMatch ? mentionMatch.index + mentionMatch[1].length : -1
  const referenceOnly = input.slice(0, mentionStart).trim().length > 0
  const autocompleteItems = mentionMatch
    ? buildTaskConsoleAutocomplete(mentionMatch[2], DEFAULT_CONSOLE_AGENTS, tasks, profiles).filter(
        (item) => !referenceOnly || item.kind === 'followup'
      )
    : []
  const selectedIndex = Math.min(activeIndex, Math.max(autocompleteItems.length - 1, 0))
  const showAutocomplete = autocompleteItems.length > 0
  const canSend = !sending && (input.trim().length > 0 || attachments.length > 0)

  const handlePaste = (event: React.ClipboardEvent<HTMLTextAreaElement>): void => {
    if (inFlight.current) {
      return
    }
    const files = Array.from(event.clipboardData.items)
      .filter((item) => item.kind === 'file' && item.type.startsWith('image/'))
      .map((item) => item.getAsFile())
      .filter((file): file is File => Boolean(file))
    if (files.length > 0) {
      event.preventDefault()
      void persistImageFiles(files)
    }
  }

  const applyAutocomplete = (mention: string): void => {
    if (caret === null || mentionStart < 0) {
      return
    }
    const tail = input.slice(caret).replace(/^[a-zA-Z0-9_-\u4e00-\u9fa5]*/, '')
    const separator = /^\s/.test(tail) ? '' : ' '
    setInput(input.slice(0, mentionStart) + mention + separator + tail)
    setSendError('')
    setCaret(null)
    const nextCaret = mentionStart + mention.length + 1
    requestAnimationFrame(() => {
      const textarea = textareaRef.current
      textarea?.focus()
      textarea?.setSelectionRange(nextCaret, nextCaret)
    })
  }

  const executeSend = async (
    rawInput: string,
    sendAttachments: TaskConsoleAttachment[],
    modeOverride?: 'work' | 'check',
    useSharedWorkspace = false
  ): Promise<void> => {
    inFlight.current = true
    setSending(true)
    setSendError('')
    setCaret(null)
    setPreflightPending(null)
    try {
      await (discussion
        ? discussion.onSend(rawInput, sendAttachments)
        : dispatchTaskConsoleMessage({
            groupId: group.id,
            rawInput,
            attachments: sendAttachments,
            taskMode: modeOverride ?? effectiveTaskMode,
            useSharedWorkspace,
            onPlan
          }))
      setInput((current) => (current === rawInput ? '' : current))
      const sentAttachmentIds = new Set(sendAttachments.map((attachment) => attachment.id))
      setAttachments((current) =>
        current.filter((attachment) => !sentAttachmentIds.has(attachment.id))
      )
    } catch (error) {
      setSendError(error instanceof Error ? error.message : String(error))
    }
    inFlight.current = false
    setSending(false)
  }

  const handleSend = async (): Promise<void> => {
    if (inFlight.current || !canSend) {
      return
    }
    if (!discussion) {
      const existingAliases = tasks.map((task) => task.alias)
      const parsed = parseTaskConsoleInput(input, existingAliases, [
        ...DEFAULT_CONSOLE_AGENTS,
        ...profiles.map((profile) => profile.handle)
      ])
      if (parsed.kind === 'conflict') {
        setSendError(t('settings.taskConsole.composer.commandConflict', parsed.message))
        return
      }
      if (!parsed.prompt && attachments.length === 0) {
        setSendError(t('settings.taskConsole.composer.emptyCommand', 'Add a task description.'))
        return
      }
      const isPlan = parsed.kind === 'plan'
      const isWorkDispatch =
        (parsed.kind === 'spawn' || parsed.kind === 'route_auto') &&
        effectiveTaskMode === 'work' &&
        !isReadOnlyReferenceIntent(
          parsed.prompt,
          extractReferencedTaskAliases(parsed.prompt, existingAliases)
        )
      if (isPlan || isWorkDispatch) {
        let latestEnv = envStatus ?? null
        if (onInspectEnv) {
          inFlight.current = true
          setSending(true)
          setSendError('')
          try {
            latestEnv = await onInspectEnv()
          } finally {
            inFlight.current = false
            setSending(false)
          }
        }
        if (latestEnv && !latestEnv.worktreeReady) {
          setPreflightPending({ rawInput: input, attachments: [...attachments], isPlan })
          return
        }
      }
    }
    await executeSend(input, attachments)
  }

  const syncCaret = (event: React.SyntheticEvent<HTMLTextAreaElement>): void => {
    const { selectionStart, selectionEnd } = event.currentTarget
    setCaret(selectionStart === selectionEnd ? selectionStart : null)
    setActiveIndex(0)
  }

  return (
    <div className="border-t border-border bg-background px-4 py-3">
      <div className={wideMode ? 'mx-auto max-w-5xl' : 'mx-auto max-w-4xl'}>
        {!discussion ? (
          <TaskConsoleComposerEnvSection
            preflightPending={preflightPending}
            envStatus={envStatus}
            settingUpEnv={settingUpEnv}
            envError={envError}
            onSetupEnv={onSetupEnv}
            onAiSetupEnv={onAiSetupEnv}
            onRefreshEnv={
              onInspectEnv
                ? () => {
                    void onInspectEnv().then((status) => {
                      if (status?.worktreeReady) {
                        setPreflightPending(null)
                      }
                    })
                  }
                : undefined
            }
            onSetupAndRun={() => {
              if (!onSetupEnv || !preflightPending) {
                return
              }
              const pending = preflightPending
              void onSetupEnv().then((ready) => {
                if (ready) {
                  void executeSend(pending.rawInput, pending.attachments, 'work')
                }
              })
            }}
            onRunAsCheck={() => {
              if (preflightPending) {
                void executeSend(preflightPending.rawInput, preflightPending.attachments, 'check')
              }
            }}
            onRunShared={() => {
              if (preflightPending) {
                void executeSend(
                  preflightPending.rawInput,
                  preflightPending.attachments,
                  'work',
                  true
                )
              }
            }}
            onCancelPreflight={() => setPreflightPending(null)}
          />
        ) : null}

        <div className="relative rounded-xl border border-border bg-card p-2 shadow-xs">
          {showAutocomplete ? (
            <TaskConsoleMentionMenu
              items={autocompleteItems}
              tasks={tasks}
              profiles={profiles}
              listboxId={listboxId}
              referenceOnly={referenceOnly}
              selectedIndex={selectedIndex}
              onSelect={applyAutocomplete}
            />
          ) : null}

          <div className="flex min-w-0 items-center justify-between gap-2 px-2">
            <span className="truncate text-xs font-medium" title={discussion?.title}>
              {discussion
                ? t('settings.taskConsole.composer.suggestTopic', 'Discuss suggestion: {{title}}', {
                    title: discussion.title
                  })
                : t('settings.taskConsole.composer.master', 'Master chat')}
            </span>
            {discussion ? (
              <Button
                type="button"
                variant="ghost-muted"
                size="sm"
                disabled={sending}
                onClick={discussion.onExit}
              >
                <X aria-hidden />
                {t('settings.taskConsole.composer.exitDiscussion', 'Back to master chat')}
              </Button>
            ) : (
              <button
                type="button"
                data-testid="task-console-help-trigger"
                onClick={() => openHelp()}
                title={t('settings.taskConsole.help.open', 'User guide')}
                aria-label={t('settings.taskConsole.help.open', 'User guide')}
                className="inline-flex size-5 shrink-0 items-center justify-center rounded-full text-muted-foreground/45 transition-colors hover:bg-accent/70 hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                <HelpCircle className="size-3.5" aria-hidden />
              </button>
            )}
          </div>

          <TaskConsoleComposerAttachments
            attachments={attachments}
            disabled={sending}
            onRemove={(id) =>
              setAttachments((current) => current.filter((entry) => entry.id !== id))
            }
          />

          <textarea
            ref={textareaRef}
            data-testid="task-console-composer-input"
            rows={2}
            value={input}
            role="combobox"
            aria-expanded={showAutocomplete}
            aria-controls={showAutocomplete ? listboxId : undefined}
            aria-activedescendant={showAutocomplete ? `${listboxId}-${selectedIndex}` : undefined}
            aria-autocomplete="list"
            aria-label={t('settings.taskConsole.composer.message', 'Message')}
            aria-invalid={sendError ? true : undefined}
            aria-describedby={sendError ? `${listboxId}-error` : undefined}
            readOnly={sending}
            onFocus={syncCaret}
            onClick={syncCaret}
            onBlur={() => setCaret(null)}
            onChange={(event) => {
              setInput(event.target.value)
              setSendError('')
              syncCaret(event)
            }}
            onPaste={handlePaste}
            onKeyUp={(event) => {
              if (
                ['ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown'].includes(event.key)
              ) {
                syncCaret(event)
              }
            }}
            onKeyDown={(event) => {
              if (isImeOwnedKeyboardEvent(event)) {
                return
              }
              if (
                showAutocomplete &&
                !event.shiftKey &&
                !event.ctrlKey &&
                !event.metaKey &&
                !event.altKey
              ) {
                if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                  event.preventDefault()
                  const step = event.key === 'ArrowDown' ? 1 : -1
                  setActiveIndex(
                    (selectedIndex + step + autocompleteItems.length) % autocompleteItems.length
                  )
                  return
                }
                if (event.key === 'Escape') {
                  event.preventDefault()
                  event.stopPropagation()
                  setCaret(null)
                  return
                }
                if (event.key === 'Enter' || event.key === 'Tab') {
                  event.preventDefault()
                  applyAutocomplete(autocompleteItems[selectedIndex].mention)
                  return
                }
              }
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault()
                void handleSend()
              }
            }}
            placeholder={
              discussion
                ? t(
                    'settings.taskConsole.composer.discussionPlaceholder',
                    'Continue the discussion…'
                  )
                : t(
                    'settings.taskConsole.composer.placeholder',
                    'Message the master Agent, or type @ for commands.'
                  )
            }
            className="w-full resize-none bg-transparent px-2 py-1 text-xs text-foreground outline-none placeholder:text-muted-foreground"
          />

          {sendError ? (
            <p
              id={`${listboxId}-error`}
              role="alert"
              className="px-2 pb-1 text-xs text-destructive"
            >
              {sendError}
            </p>
          ) : null}

          <TaskConsoleComposerFooter
            group={group}
            sending={sending}
            canSend={canSend}
            onPersistImages={(files) => void persistImageFiles(files)}
            onSend={() => void handleSend()}
          />
        </div>
      </div>
    </div>
  )
}
