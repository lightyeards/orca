import { useRef, useState } from 'react'
import { FilePlus2, ImagePlus, X } from 'lucide-react'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import type {
  TaskConsoleGroup,
  TaskConsoleAttachment
} from '../../../../shared/task-console/task-console-types'
import { TaskConsoleDistillCard } from './TaskConsoleDistillCard'
import { discussionOperationId, type DiscussionTopic } from './task-console-discussion-state'
import { discussionForkPreview } from './task-console-discussion-fork'
import { resolveDiscussionRoute } from './task-console-discussion-runtime'
import type { DiscussionController } from './use-task-console-discussion'
import { FLAGSHIP_MAX_FILE_SIZE } from './task-console-flagship'
import {
  parseTaskConsoleDistill,
  TASK_CONSOLE_DISTILL_DEFAULT_BUDGET
} from './task-console-distill'

function imageData(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}

export function TaskConsoleDiscussionComposer({
  group,
  discussion
}: {
  group: TaskConsoleGroup
  discussion: DiscussionController
}): React.JSX.Element | null {
  const t = useTranslate()
  const [addingMaterials, setAddingMaterials] = useState(false)
  const { topic, selection, busy, persistenceError, edit } = discussion
  if (!topic) {
    return null
  }
  const inputDisabled = Boolean(busy || persistenceError || addingMaterials)
  const pending = topic.pending?.state === 'sending' || topic.pending?.state === 'unknown'
  const card = topic.card?.state !== 'sent' ? topic.card : null
  const forkPreview = discussionForkPreview(topic)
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
    if (!topic || !selection || inputDisabled || pending) {
      return
    }
    const command = parseTaskConsoleDistill(topic.draft)
    if (!command) {
      discussion.submit()
    } else if (command.question.trim()) {
      discussion.prepare(command.question, TASK_CONSOLE_DISTILL_DEFAULT_BUDGET, false)
    } else {
      discussion.run('checking', async () => {
        const target = await resolveDiscussionRoute(selection.profileId, selection.model)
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

  return (
    <>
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
        <form
          className="space-y-2 px-3 pb-3"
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
          {forkPreview ? (
            <div
              role="status"
              className="space-y-1.5 rounded-md border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground"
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
                  {t('settings.taskConsole.discussionForkDrop', 'Continue without copied context')}
                </Button>
              </div>
              <details>
                <summary className="cursor-pointer">
                  {t(
                    'settings.taskConsole.discussionForkPreview',
                    'Preview branched context text'
                  )}
                </summary>
                <pre className="mt-1.5 max-h-40 overflow-y-auto whitespace-pre-wrap wrap-anywhere rounded-md border border-border bg-background p-2 text-foreground">
                  {forkPreview.text}
                </pre>
              </details>
            </div>
          ) : null}
          <Textarea
            aria-label={t('settings.taskConsole.discussionInput', 'Discussion message')}
            placeholder={t('settings.taskConsole.discussionInput', 'Discussion message')}
            value={topic.draft}
            maxLength={24_000}
            disabled={inputDisabled || pending}
            onChange={(event) =>
              edit(topic.id, (previous) => ({ ...previous, draft: event.target.value }))
            }
          />
          {topic.attachments.map(({ id, fileName }) => (
            <div key={id} className="flex items-center gap-2 text-xs text-muted-foreground">
              <span className="truncate">{fileName}</span>
              <Button
                variant="ghost"
                size="sm"
                type="button"
                disabled={inputDisabled}
                aria-label={t('settings.taskConsole.flagshipRemoveImage', 'Remove {{name}}', {
                  name: fileName
                })}
                onClick={() =>
                  edit(topic.id, (previous) => ({
                    ...previous,
                    attachments: previous.attachments.filter((attachment) => attachment.id !== id)
                  }))
                }
              >
                <X className="size-4" />
              </Button>
            </div>
          ))}
          {topic.references.map(({ id, label, text }) => (
            <details key={id} className="text-xs text-muted-foreground">
              <summary>{label}</summary>
              <Textarea
                aria-label={label}
                value={text}
                maxLength={20_000}
                disabled={inputDisabled}
                onChange={(event) =>
                  edit(topic.id, (previous) => ({
                    ...previous,
                    references: previous.references.map((reference) =>
                      reference.id === id ? { ...reference, text: event.target.value } : reference
                    )
                  }))
                }
              />
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={inputDisabled}
                onClick={() =>
                  edit(topic.id, (previous) => ({
                    ...previous,
                    references: previous.references.filter((reference) => reference.id !== id)
                  }))
                }
              >
                {t('settings.taskConsole.discussionRemoveReference', 'Remove reference')}
              </Button>
            </details>
          ))}
          <div className="flex flex-wrap items-center gap-2">
            <MaterialPicker
              image
              disabled={inputDisabled}
              onAdd={(files) => addMaterials(files, true)}
            />
            <MaterialPicker
              disabled={inputDisabled}
              onAdd={(files) => addMaterials(files, false)}
            />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={inputDisabled || pending}
              onClick={() =>
                edit(topic.id, (previous) => ({
                  ...previous,
                  draft: parseTaskConsoleDistill(previous.draft)
                    ? previous.draft
                    : `@distill ${previous.draft}`
                }))
              }
            >
              {t('settings.taskConsole.distillCommand', 'Prepare context (@distill)')}
            </Button>
            <Button
              type="submit"
              size="sm"
              className="ml-auto"
              disabled={
                inputDisabled ||
                pending ||
                !selection ||
                !(topic.draft.trim() || topic.references.length || topic.attachments.length)
              }
            >
              {t('settings.taskConsole.discussionSend', 'Send')}
            </Button>
          </div>
        </form>
      )}
    </>
  )
}

function MaterialPicker({
  image,
  disabled,
  onAdd
}: {
  image?: boolean
  disabled: boolean
  onAdd: (files: File[]) => void
}): React.JSX.Element {
  const t = useTranslate()
  const picker = useRef<HTMLInputElement>(null)
  return (
    <>
      <input
        type="file"
        hidden
        multiple
        ref={picker}
        accept={image ? 'image/png,image/jpeg,image/webp,image/gif' : undefined}
        onChange={(event) => {
          onAdd(Array.from(event.target.files ?? []))
          event.target.value = ''
        }}
      />
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={disabled}
        onClick={() => picker.current?.click()}
      >
        {image ? <ImagePlus className="size-4" /> : <FilePlus2 className="size-4" />}
        {image
          ? t('settings.taskConsole.discussionAttachImage', 'Image')
          : t('settings.taskConsole.discussionAttachFile', 'Text or code file')}
      </Button>
    </>
  )
}

async function readDiscussionMaterials(
  groupId: string,
  files: readonly File[],
  images: boolean,
  t: Translate
): Promise<Pick<DiscussionTopic, 'attachments' | 'references'>> {
  const attachments: TaskConsoleAttachment[] = []
  const references: DiscussionTopic['references'] = []
  for (const file of files) {
    if (images) {
      if (!file.type.startsWith('image/') || file.size > 8 * 1024 * 1024) {
        throw new Error(
          t('settings.taskConsole.discussionImageLimit', 'Select images up to 8 MiB each.')
        )
      }
      const { previewDataUrl: _preview, ...reference } =
        await window.api.taskConsole.saveAttachment({
          groupId,
          fileName: file.name,
          mimeType: file.type,
          base64Data: await imageData(file)
        })
      attachments.push(reference)
      continue
    }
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
    references.push({
      id: discussionOperationId(),
      label: file.name,
      text: `${file.name}\n\n${text}`
    })
  }
  return { attachments, references }
}
