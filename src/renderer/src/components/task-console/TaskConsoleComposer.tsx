import { useRef, useState, type Dispatch, type RefObject, type SetStateAction } from 'react'
import { ImagePlus, Send, X } from 'lucide-react'
import { isImeOwnedKeyboardEvent } from '@/lib/text-input/ime/ime-composition-keyboard-event'
import { useTranslate } from '@/i18n/use-translate'
import { buildTaskConsoleAutocomplete } from '../../../../shared/task-console/task-console-mention-parser'
import type {
  TaskConsoleAttachment,
  TaskConsoleGroup,
  TaskConsoleTask
} from '../../../../shared/task-console/task-console-types'
import { DEFAULT_CONSOLE_AGENTS, dispatchTaskConsoleMessage } from './task-console-dispatcher'
import { TaskConsoleAgentAvatar } from './TaskConsoleAgentAvatar'
import { TaskConsoleMasterModelPicker } from './TaskConsoleMasterModelPicker'
import { useTaskConsoleStore } from './task-console-store'

export function TaskConsoleComposer({
  group,
  tasks,
  input,
  setInput,
  attachments,
  setAttachments,
  persistImageFiles,
  textareaRef
}: {
  group: TaskConsoleGroup
  tasks: TaskConsoleTask[]
  input: string
  setInput: (value: string) => void
  attachments: TaskConsoleAttachment[]
  setAttachments: Dispatch<SetStateAction<TaskConsoleAttachment[]>>
  persistImageFiles: (files: FileList | File[]) => Promise<void>
  textareaRef: RefObject<HTMLTextAreaElement | null>
}): React.JSX.Element {
  const t = useTranslate()
  const profiles = useTaskConsoleStore((state) => state.profiles)
  const routingMode = useTaskConsoleStore((state) => state.routingMode)
  const setRoutingMode = useTaskConsoleStore((state) => state.setRoutingMode)
  const [sending, setSending] = useState(false)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const mentionMatch = /(?:^|\s)@([a-zA-Z0-9_\-\u4e00-\u9fa5]*)$/.exec(input)
  const autocompleteItems = mentionMatch
    ? buildTaskConsoleAutocomplete(mentionMatch[1], DEFAULT_CONSOLE_AGENTS, tasks, profiles)
    : []

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>): void => {
    const files: File[] = []
    for (const item of Array.from(e.clipboardData.items)) {
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const file = item.getAsFile()
        if (file) {
          files.push(file)
        }
      }
    }
    if (files.length > 0) {
      e.preventDefault()
      void persistImageFiles(files)
    }
  }

  const applyAutocomplete = (mention: string): void => {
    const next = input.replace(/(?:^|\s)@[a-zA-Z0-9_\-\u4e00-\u9fa5]*$/, (whole) =>
      whole.startsWith(' ') ? ` ${mention} ` : `${mention} `
    )
    setInput(next)
    textareaRef.current?.focus()
  }

  const handleSend = async (): Promise<void> => {
    if (sending || (!input.trim() && attachments.length === 0)) {
      return
    }
    setSending(true)
    const textToSend = input
    const filesToSend = attachments
    setInput('')
    setAttachments([])
    await dispatchTaskConsoleMessage({
      groupId: group.id,
      rawInput: textToSend,
      attachments: filesToSend
    }).finally(() => setSending(false))
  }

  return (
    <div className="relative border-t border-border bg-background px-4 py-3">
      {autocompleteItems.length > 0 ? (
        <div
          data-testid="task-console-autocomplete"
          className="absolute right-4 bottom-full left-4 z-20 mx-auto mb-1 max-w-3xl overflow-hidden rounded-lg border border-border bg-popover shadow-lg"
        >
          {autocompleteItems.map((item) => {
            const existingTask =
              item.kind === 'followup'
                ? tasks.find((task) => item.mention === `@${task.alias}`)
                : undefined
            const profile =
              item.kind === 'followup'
                ? profiles.find((entry) => entry.id === existingTask?.profileId)
                : item.kind === 'spawn'
                  ? profiles.find((entry) => entry.handle === item.agent)
                  : undefined
            return (
              <button
                key={item.mention}
                type="button"
                onClick={() => applyAutocomplete(item.mention)}
                className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs hover:bg-accent"
              >
                <span className="flex min-w-0 items-center gap-1.5 font-mono font-semibold text-primary">
                  {item.kind !== 'route' ? (
                    <TaskConsoleAgentAvatar avatar={profile?.avatar} className="size-5" />
                  ) : null}
                  <span className="truncate">{item.label}</span>
                </span>
                <span className="truncate text-muted-foreground">{item.description}</span>
              </button>
            )
          })}
        </div>
      ) : null}

      <div className="mx-auto max-w-3xl rounded-xl border border-border bg-card p-2 shadow-xs">
        {attachments.length > 0 ? (
          <div className="mb-2 flex flex-wrap gap-2 px-1">
            {attachments.map((att) => (
              <div
                key={att.id}
                className="relative overflow-hidden rounded-md border border-border bg-muted"
              >
                {att.previewDataUrl ? (
                  <img
                    src={att.previewDataUrl}
                    alt={att.fileName}
                    className="h-14 w-14 object-cover"
                  />
                ) : (
                  <span className="px-2 py-1 text-[10px]">{att.fileName}</span>
                )}
                <button
                  type="button"
                  onClick={() => setAttachments((prev) => prev.filter((a) => a.id !== att.id))}
                  className="absolute top-0.5 right-0.5 rounded-full bg-background/80 p-0.5 text-foreground hover:bg-destructive hover:text-destructive-foreground"
                >
                  <X className="size-3" />
                </button>
              </div>
            ))}
          </div>
        ) : null}

        <textarea
          ref={textareaRef}
          data-testid="task-console-composer-input"
          rows={2}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onPaste={handlePaste}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !isImeOwnedKeyboardEvent(e)) {
              e.preventDefault()
              void handleSend()
            }
          }}
          placeholder={t(
            'settings.taskConsole.composer.placeholder',
            '@claude to start a task, @claude0001 to follow up, or message the master Agent. Paste or drop images.'
          )}
          className="w-full resize-none bg-transparent px-2 py-1 text-xs text-foreground outline-none placeholder:text-muted-foreground"
        />

        <div className="mt-1 flex items-center justify-between px-1">
          <div className="flex items-center gap-1">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files) {
                  void persistImageFiles(e.target.files)
                  e.target.value = ''
                }
              }}
            />
            <button
              data-testid="task-console-upload-image-btn"
              type="button"
              title={t(
                'settings.taskConsole.composer.addImage',
                'Add images. You can also paste or drop them.'
              )}
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center gap-1 rounded-md px-2 py-1 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              <ImagePlus className="size-4" />
              <span>{t('settings.taskConsole.composer.images', 'Images')}</span>
            </button>

            {/* 3-state mutually exclusive default routing mode switch */}
            <div
              data-testid="task-console-routing-mode-switch"
              className="ml-2 inline-flex items-center rounded-md border border-border bg-muted/40 p-0.5 text-[11px]"
            >
              {(
                [
                  { id: 'master', label: t('settings.taskConsole.composer.master', 'Master chat') },
                  {
                    id: 'suggest',
                    label: t('settings.taskConsole.composer.suggest', 'Suggestions')
                  },
                  {
                    id: 'auto',
                    label: t('settings.taskConsole.composer.auto', 'Automatic routing')
                  }
                ] as const
              ).map((mode) => (
                <button
                  key={mode.id}
                  data-testid={`routing-mode-${mode.id}`}
                  type="button"
                  onClick={() => setRoutingMode(mode.id)}
                  className={`rounded px-2 py-0.5 transition-colors ${
                    routingMode === mode.id
                      ? 'bg-background font-medium text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex min-w-0 items-center gap-2">
            <TaskConsoleMasterModelPicker group={group} />
            <button
              data-testid="task-console-send-btn"
              type="button"
              disabled={sending || (!input.trim() && attachments.length === 0)}
              onClick={() => void handleSend()}
              className="flex shrink-0 items-center gap-1 rounded-md bg-primary px-3 py-1 text-xs font-medium text-primary-foreground hover:opacity-90 disabled:opacity-40"
            >
              <Send className="size-3.5" />
              <span>
                {sending
                  ? t('settings.taskConsole.composer.sending', 'Sending…')
                  : t('settings.taskConsole.composer.send', 'Send')}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
