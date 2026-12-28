import { useRef } from 'react'
import { ImagePlus, Send, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import type {
  TaskConsoleAttachment,
  TaskConsoleGroup
} from '../../../../shared/task-console/task-console-types'
import { TaskConsoleMasterModelPicker } from './TaskConsoleMasterModelPicker'

export function TaskConsoleComposerAttachments({
  attachments,
  disabled,
  onRemove
}: {
  attachments: readonly TaskConsoleAttachment[]
  disabled: boolean
  onRemove: (id: string) => void
}): React.JSX.Element | null {
  const t = useTranslate()
  if (attachments.length === 0) {
    return null
  }
  return (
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
            disabled={disabled}
            onClick={() => onRemove(attachment.id)}
            className="absolute top-0.5 right-0.5 size-5"
          >
            <X aria-hidden className="size-3" />
          </Button>
        </div>
      ))}
    </div>
  )
}

export function TaskConsoleComposerFooter({
  group,
  sending,
  canSend,
  onPersistImages,
  onSend
}: {
  group: TaskConsoleGroup
  sending: boolean
  canSend: boolean
  onPersistImages: (files: File[]) => void
  onSend: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  return (
    <div className="@container/footer mt-1 flex items-center gap-1 px-1">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(event) => {
          const files = event.target.files
          if (files) {
            onPersistImages(Array.from(files))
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
        <span className="@max-sm/footer:sr-only">
          {t('settings.taskConsole.composer.images', 'Images')}
        </span>
      </Button>
      <div className="mr-auto min-w-0">
        <TaskConsoleMasterModelPicker group={group} />
      </div>
      <Button
        data-testid="task-console-send-btn"
        type="button"
        size="sm"
        disabled={!canSend}
        onClick={onSend}
      >
        <Send aria-hidden />
        {sending
          ? t('settings.taskConsole.composer.sending', 'Sending…')
          : t('settings.taskConsole.composer.send', 'Send')}
      </Button>
    </div>
  )
}
