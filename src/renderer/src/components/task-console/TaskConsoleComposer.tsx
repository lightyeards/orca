import { useId, useRef, useState, type Dispatch, type RefObject, type SetStateAction } from 'react'
import { ImagePlus, Send, Sparkles, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { isImeOwnedKeyboardEvent } from '@/lib/text-input/ime/ime-composition-keyboard-event'
import { useTranslate } from '@/i18n/use-translate'
import {
  buildTaskConsoleAutocomplete,
  parseTaskConsoleInput
} from '../../../../shared/task-console/task-console-mention-parser'
import type {
  TaskConsoleAttachment,
  TaskConsoleGroup,
  TaskConsoleTask
} from '../../../../shared/task-console/task-console-types'
import { DEFAULT_CONSOLE_AGENTS, dispatchTaskConsoleMessage } from './task-console-dispatcher'
import { TaskConsoleMentionMenu } from './TaskConsoleMentionMenu'
import { useTaskConsoleStore } from './task-console-store'

type SendDiscussion = (text: string, attachments: TaskConsoleAttachment[]) => Promise<void>

export type TaskConsoleComposerDiscussion = {
  title: string
  mode: 'suggestion' | 'flagship'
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
  discussion,
  onOpenFlagship,
  onPlan
}: {
  group: TaskConsoleGroup
  tasks: TaskConsoleTask[]
  input: string
  setInput: Dispatch<SetStateAction<string>>
  attachments: TaskConsoleAttachment[]
  setAttachments: Dispatch<SetStateAction<TaskConsoleAttachment[]>>
  persistImageFiles: (files: FileList | File[]) => Promise<void>
  textareaRef: RefObject<HTMLTextAreaElement | null>
  discussion?: TaskConsoleComposerDiscussion
  onOpenFlagship?: () => void
  onPlan?: SendDiscussion
}): React.JSX.Element {
  const t = useTranslate()
  const profiles = useTaskConsoleStore((state) => state.profiles)
  const [sending, setSending] = useState(false)
  const inFlight = useRef(false)
  const [sendError, setSendError] = useState('')
  const [caret, setCaret] = useState<number | null>(null)
  const [activeIndex, setActiveIndex] = useState(0)
  const listboxId = useId()
  const fileInputRef = useRef<HTMLInputElement | null>(null)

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
    const files: File[] = []
    for (const item of Array.from(event.clipboardData.items)) {
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const file = item.getAsFile()
        if (file) {
          files.push(file)
        }
      }
    }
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

  const handleSend = async (): Promise<void> => {
    if (inFlight.current || !canSend) {
      return
    }
    if (!discussion) {
      const parsed = parseTaskConsoleInput(
        input,
        tasks.map((task) => task.alias),
        [...DEFAULT_CONSOLE_AGENTS, ...profiles.map((profile) => profile.handle)]
      )
      if (parsed.kind === 'conflict') {
        setSendError(t('settings.taskConsole.composer.commandConflict', parsed.message))
        return
      }
      if (!parsed.prompt && attachments.length === 0) {
        setSendError(t('settings.taskConsole.composer.emptyCommand', 'Add a task description.'))
        return
      }
    }
    inFlight.current = true
    setSending(true)
    setSendError('')
    setCaret(null)
    try {
      await (discussion
        ? discussion.onSend(input, attachments)
        : dispatchTaskConsoleMessage({ groupId: group.id, rawInput: input, attachments, onPlan }))
      setInput((current) => (current === input ? '' : current))
      const sentAttachmentIds = new Set(attachments.map((attachment) => attachment.id))
      setAttachments((current) =>
        current.filter((attachment) => !sentAttachmentIds.has(attachment.id))
      )
    } catch (error) {
      setSendError(error instanceof Error ? error.message : String(error))
    }
    inFlight.current = false
    setSending(false)
  }

  const syncCaret = (event: React.SyntheticEvent<HTMLTextAreaElement>): void => {
    const { selectionStart, selectionEnd } = event.currentTarget
    setCaret(selectionStart === selectionEnd ? selectionStart : null)
    setActiveIndex(0)
  }

  return (
    <div className="border-t border-border bg-background px-4 py-3">
      <div className="relative mx-auto max-w-3xl rounded-xl border border-border bg-card p-2 shadow-xs">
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
              ? discussion.mode === 'flagship'
                ? t(
                    'settings.taskConsole.composer.flagshipTopic',
                    'Flagship discussion: {{title}}',
                    {
                      title: discussion.title
                    }
                  )
                : t('settings.taskConsole.composer.suggestTopic', 'Discuss suggestion: {{title}}', {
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
          ) : onOpenFlagship ? (
            <Button
              type="button"
              variant="ghost-muted"
              size="sm"
              disabled={sending}
              onClick={onOpenFlagship}
            >
              <Sparkles aria-hidden />
              {t('settings.taskConsole.composer.flagship', 'Flagship discussion')}
            </Button>
          ) : null}
        </div>

        {attachments.length > 0 ? (
          <div className="my-2 flex flex-wrap gap-2 px-1">
            {attachments.map((attachment) => (
              <div
                key={attachment.id}
                className="relative overflow-hidden rounded-md border border-border bg-muted"
              >
                {attachment.previewDataUrl ? (
                  <img
                    src={attachment.previewDataUrl}
                    alt={attachment.fileName}
                    className="size-14 object-cover"
                  />
                ) : (
                  <span className="px-2 py-1 text-3xs">{attachment.fileName}</span>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t('settings.taskConsole.composer.removeImage', 'Remove {{name}}', {
                    name: attachment.fileName
                  })}
                  disabled={sending}
                  onClick={() =>
                    setAttachments((current) =>
                      current.filter((entry) => entry.id !== attachment.id)
                    )
                  }
                  className="absolute top-0.5 right-0.5 size-5"
                >
                  <X aria-hidden className="size-3" />
                </Button>
              </div>
            ))}
          </div>
        ) : null}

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
              ? t('settings.taskConsole.composer.discussionPlaceholder', 'Continue the discussion…')
              : t(
                  'settings.taskConsole.composer.placeholder',
                  'Message the master Agent, or type @ for commands.'
                )
          }
          className="w-full resize-none bg-transparent px-2 py-1 text-xs text-foreground outline-none placeholder:text-muted-foreground"
        />

        {sendError ? (
          <p id={`${listboxId}-error`} role="alert" className="px-2 pb-1 text-xs text-destructive">
            {sendError}
          </p>
        ) : null}

        <div className="mt-1 flex items-center justify-between px-1">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(event) => {
              const files = event.target.files
              if (files) {
                void persistImageFiles(Array.from(files))
              }
              event.target.value = ''
            }}
          />
          <Button
            data-testid="task-console-upload-image-btn"
            type="button"
            variant="ghost-muted"
            size="sm"
            disabled={sending}
            onClick={() => fileInputRef.current?.click()}
          >
            <ImagePlus aria-hidden />
            {t('settings.taskConsole.composer.images', 'Images')}
          </Button>
          <Button
            data-testid="task-console-send-btn"
            type="button"
            size="sm"
            disabled={!canSend}
            onClick={() => void handleSend()}
          >
            <Send aria-hidden />
            {sending
              ? t('settings.taskConsole.composer.sending', 'Sending…')
              : t('settings.taskConsole.composer.send', 'Send')}
          </Button>
        </div>
      </div>
    </div>
  )
}
