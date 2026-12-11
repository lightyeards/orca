import { useState } from 'react'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { createNonSecureContextUuid } from '../../../../shared/identifiers/non-secure-context-uuid'
import type {
  TaskConsoleAttachment,
  TaskConsoleMessage
} from '../../../../shared/task-console/task-console-types'
import { TaskConsoleMessageAttachments } from './TaskConsoleMessageAttachments'
import {
  buildFlagshipPreview,
  flagshipMaterialProblem,
  FLAGSHIP_MAX_FILE_SIZE,
  FLAGSHIP_MAX_INPUT
} from './task-console-flagship'

type SelectedEvidenceFile = { id: string; name: string; text: string }

async function readFlagshipEvidence(
  selected: readonly File[],
  count: number,
  t: Translate
): Promise<SelectedEvidenceFile[]> {
  if (count + selected.length > 5) {
    throw new Error(t('settings.taskConsole.flagshipFileLimit', 'Select at most five text files.'))
  }
  const additions: SelectedEvidenceFile[] = []
  for (const file of selected) {
    if (file.size > FLAGSHIP_MAX_FILE_SIZE) {
      throw new Error(
        t(
          'settings.taskConsole.flagshipFileSize',
          '{{name}} exceeds 16 KB. Paste the relevant excerpt into Test evidence.',
          { name: file.name }
        )
      )
    }
    const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
    if (text.includes('\0')) {
      throw new Error(
        t('settings.taskConsole.flagshipNotText', '{{name}} cannot be previewed as text.', {
          name: file.name
        })
      )
    }
    additions.push({ id: createNonSecureContextUuid(), name: file.name, text })
  }
  return additions
}

export function TaskConsoleFlagshipFirstTurn({
  initialTitle,
  initialQuestion,
  messages,
  images,
  busy,
  onSend
}: {
  initialTitle?: string
  initialQuestion: string
  messages: readonly TaskConsoleMessage[]
  images: readonly TaskConsoleAttachment[]
  busy: boolean
  onSend: (title: string, text: string, attachments: TaskConsoleAttachment[]) => void
}): React.JSX.Element {
  const t = useTranslate()
  const [title, setTitle] = useState(initialTitle ?? '')
  const [question, setQuestion] = useState(initialQuestion)
  const [requirements, setRequirements] = useState('')
  const [hypotheses, setHypotheses] = useState('')
  const [evidence, setEvidence] = useState('')
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [imageIds, setImageIds] = useState<string[]>([])
  const [files, setFiles] = useState<SelectedEvidenceFile[]>([])
  const [fileError, setFileError] = useState('')
  const [readingFiles, setReadingFiles] = useState(false)
  const [preview, setPreview] = useState<string | null>(null)
  const [previewImages, setPreviewImages] = useState<TaskConsoleAttachment[]>([])
  const choose = (ids: string[], id: string, checked: boolean): string[] =>
    checked ? [...new Set([...ids, id])] : ids.filter((selected) => selected !== id)

  async function readEvidence(selected: readonly File[]): Promise<void> {
    setFileError('')
    setReadingFiles(true)
    try {
      const additions = await readFlagshipEvidence(selected, files.length, t)
      setFiles((current) => [...current, ...additions])
    } catch (reason) {
      setFileError(
        reason instanceof TypeError
          ? t(
              'settings.taskConsole.flagshipUtf8Only',
              'Only UTF-8 text files are supported. Paste the relevant excerpt into Test evidence.'
            )
          : reason instanceof Error
            ? reason.message
            : String(reason)
      )
    }
    setReadingFiles(false)
  }

  if (preview !== null) {
    const previewProblem = flagshipMaterialProblem(preview, previewImages)
    return (
      <form
        className="scrollbar-sleek min-h-0 flex-1 space-y-3 overflow-y-auto p-4"
        onSubmit={(event) => {
          event.preventDefault()
          if (!busy && preview.trim() && !previewProblem) {
            onSend(title.trim(), preview.trim(), previewImages)
          }
        }}
      >
        <h3 className="text-sm font-medium">
          {t('settings.taskConsole.flagshipPreviewTitle', 'Preview first message')}
        </h3>
        <p className="text-xs text-muted-foreground">
          {t(
            'settings.taskConsole.flagshipPreviewNote',
            'Topic: {{title}}. Only the text and selected images below will be sent. Remove or edit anything you do not need.',
            { title }
          )}
        </p>
        <Textarea
          aria-label={t('settings.taskConsole.flagshipOutgoingContent', 'Outgoing content')}
          rows={12}
          disabled={busy}
          value={preview}
          onChange={(event) => setPreview(event.target.value)}
          aria-invalid={Boolean(previewProblem)}
        />
        {previewProblem ? (
          <p role="alert" className="text-sm text-destructive">
            {previewProblem}
          </p>
        ) : null}
        {previewImages.map((image) => (
          <div key={image.id} className="flex items-start justify-between gap-2">
            <TaskConsoleMessageAttachments attachments={[image]} />
            <Button
              variant="ghost"
              size="sm"
              type="button"
              disabled={busy}
              onClick={() => {
                setPreviewImages((prev) => prev.filter(({ id }) => id !== image.id))
                setImageIds((prev) => prev.filter((id) => id !== image.id))
              }}
            >
              {t('settings.taskConsole.flagshipRemoveImage', 'Remove {{name}}', {
                name: image.fileName
              })}
            </Button>
          </div>
        ))}
        <div className="flex justify-end gap-2">
          <Button
            variant="ghost"
            size="sm"
            type="button"
            disabled={busy}
            onClick={() => setPreview(null)}
          >
            {t('settings.taskConsole.flagshipBackToMaterials', 'Back to materials')}
          </Button>
          <Button
            size="sm"
            type="submit"
            disabled={busy || !preview.trim() || Boolean(previewProblem)}
          >
            {busy
              ? t('settings.taskConsole.flagshipSending', 'Sending…')
              : t('settings.taskConsole.flagshipConfirmSend', 'Send to flagship session')}
          </Button>
        </div>
      </form>
    )
  }

  return (
    <form
      className="scrollbar-sleek min-h-0 flex-1 space-y-3 overflow-y-auto p-4"
      onSubmit={(event) => {
        event.preventDefault()
        if (!title.trim() || !question.trim() || readingFiles) {
          return
        }
        const selected = new Set(selectedIds)
        const selectedImages = new Set(imageIds)
        setPreview(
          buildFlagshipPreview({
            question,
            confirmedRequirements: requirements,
            hypotheses,
            evidence,
            messages: messages.filter(({ id }) => selected.has(id)),
            files
          })
        )
        setPreviewImages(images.filter(({ id }) => selectedImages.has(id)))
      }}
    >
      <p className="text-xs text-muted-foreground">
        {t(
          'settings.taskConsole.flagshipSeparateSession',
          'Flagship discussions use a separate session. Only selected materials are sent, not the full main chat. No tasks are dispatched.'
        )}
      </p>
      <label className="block space-y-1.5 text-sm">
        <span>{t('settings.taskConsole.flagshipTopicLabel', 'Discussion topic')}</span>
        <Input
          readOnly={initialTitle !== undefined}
          value={title}
          maxLength={100}
          onChange={(event) => setTitle(event.target.value)}
        />
      </label>
      <label className="block space-y-1.5 text-sm">
        <span>{t('settings.taskConsole.flagshipQuestion', 'Current question')}</span>
        <Textarea
          value={question}
          maxLength={FLAGSHIP_MAX_INPUT}
          onChange={(event) => setQuestion(event.target.value)}
        />
      </label>
      <label className="block space-y-1.5 text-sm">
        <span>
          {t('settings.taskConsole.flagshipRequirements', 'Confirmed requirements and constraints')}
        </span>
        <Textarea
          value={requirements}
          maxLength={FLAGSHIP_MAX_INPUT}
          onChange={(event) => setRequirements(event.target.value)}
        />
      </label>
      <label className="block space-y-1.5 text-sm">
        <span>{t('settings.taskConsole.flagshipHypotheses', 'Hypotheses to verify')}</span>
        <Textarea
          value={hypotheses}
          maxLength={FLAGSHIP_MAX_INPUT}
          onChange={(event) => setHypotheses(event.target.value)}
        />
      </label>
      <label className="block space-y-1.5 text-sm">
        <span>{t('settings.taskConsole.flagshipEvidence', 'Test evidence')}</span>
        <Textarea
          value={evidence}
          maxLength={FLAGSHIP_MAX_INPUT}
          onChange={(event) => setEvidence(event.target.value)}
        />
      </label>
      {messages.length ? (
        <fieldset className="min-w-0 space-y-1.5">
          <legend className="text-sm">
            {t('settings.taskConsole.flagshipSelectMessages', 'Select earlier messages')}
          </legend>
          <div className="scrollbar-sleek max-h-48 space-y-2 overflow-y-auto rounded-md border border-border p-2">
            {messages.map((message) => (
              <label key={message.id} className="flex items-start gap-2 text-xs">
                <Checkbox
                  size="sm"
                  className="mt-0.5"
                  checked={selectedIds.includes(message.id)}
                  onCheckedChange={(checked) =>
                    setSelectedIds((prev) => choose(prev, message.id, checked === true))
                  }
                />
                <span className="line-clamp-3 whitespace-pre-wrap wrap-anywhere">
                  {message.senderAlias}：{message.content}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}
      {images.length ? (
        <fieldset className="space-y-1.5">
          <legend className="text-sm">
            {t('settings.taskConsole.flagshipSelectImages', 'Select image attachments')}
          </legend>
          <div className="scrollbar-sleek max-h-32 space-y-2 overflow-y-auto rounded-md border border-border p-2">
            {images.map((image) => (
              <label key={image.id} className="flex items-center gap-2 text-xs">
                <Checkbox
                  size="sm"
                  checked={imageIds.includes(image.id)}
                  onCheckedChange={(checked) =>
                    setImageIds((prev) => choose(prev, image.id, checked === true))
                  }
                />
                <span className="wrap-anywhere">{image.fileName}</span>
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}
      <label className="block space-y-1.5 text-sm">
        <span>
          {t(
            'settings.taskConsole.flagshipSelectFiles',
            'Select UTF-8 text files (up to 16 KB each)'
          )}
        </span>
        <Input
          type="file"
          multiple
          disabled={readingFiles}
          onChange={(event) => {
            const selected = Array.from(event.target.files ?? [])
            event.target.value = ''
            if (selected.length) {
              void readEvidence(selected)
            }
          }}
        />
      </label>
      {files.map((file) => (
        <div key={file.id} className="flex items-center justify-between gap-2">
          <span className="text-xs wrap-anywhere">{file.name}</span>
          <Button
            variant="ghost"
            size="sm"
            type="button"
            onClick={() => setFiles((prev) => prev.filter(({ id }) => id !== file.id))}
          >
            {t('settings.taskConsole.flagshipRemove', 'Remove')}
          </Button>
        </div>
      ))}
      {fileError ? (
        <p role="alert" className="text-sm text-destructive">
          {fileError}
        </p>
      ) : null}
      <div className="flex justify-end">
        <Button
          size="sm"
          type="submit"
          disabled={!title.trim() || !question.trim() || readingFiles}
        >
          {t('settings.taskConsole.flagshipPreviewContent', 'Preview outgoing content')}
        </Button>
      </div>
    </form>
  )
}
