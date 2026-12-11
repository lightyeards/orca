import { useId, useState } from 'react'
import { ClipboardList } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useTranslate } from '@/i18n/use-translate'

import {
  DISCUSSION_HANDOFF_LIMIT,
  discussionToTaskDraft,
  redactDiscussionHandoff,
  type DiscussionTaskDraft,
  type DiscussionTaskDraftCommand,
  type DiscussionTaskDraftMode
} from './task-console-discussion-handoff'

export function DiscussionToTaskButton({
  groupId,
  discussionId,
  messageId,
  content,
  onTransfer
}: {
  groupId: string
  discussionId: string
  messageId: string
  content: string
  onTransfer: (draft: DiscussionTaskDraft) => void
}): React.JSX.Element {
  const t = useTranslate()
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
        <ClipboardList aria-hidden="true" className="size-4" />
        {t('settings.taskConsole.handoffToTask', 'Turn into task')}
      </Button>
      {open ? (
        <DiscussionDraftDialog
          groupId={groupId}
          discussionId={discussionId}
          messageId={messageId}
          content={content}
          onCancel={() => setOpen(false)}
          onTransfer={(draft) => {
            onTransfer(draft)
            setOpen(false)
          }}
        />
      ) : null}
    </>
  )
}

function DiscussionDraftDialog({
  groupId,
  discussionId,
  messageId,
  content,
  onCancel,
  onTransfer
}: {
  groupId: string
  discussionId: string
  messageId: string
  content: string
  onCancel: () => void
  onTransfer: (draft: DiscussionTaskDraft) => void
}): React.JSX.Element {
  const t = useTranslate()
  const formId = useId()
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState(() => redactDiscussionHandoff(content))
  const [goal, setGoal] = useState('')
  const [constraints, setConstraints] = useState('')
  const [acceptance, setAcceptance] = useState('')
  const [references, setReferences] = useState('')
  const [command, setCommand] = useState<DiscussionTaskDraftCommand>('none')
  const [mode, setMode] = useState<DiscussionTaskDraftMode>('append')
  const [error, setError] = useState(false)
  const fields = [
    {
      name: 'description',
      label: t('settings.taskConsole.handoffDescription', 'Task description'),
      value: description,
      set: setDescription
    },
    {
      name: 'goal',
      label: t('settings.taskConsole.handoffGoal', 'Implementation goal'),
      value: goal,
      set: setGoal
    },
    {
      name: 'constraints',
      label: t('settings.taskConsole.handoffConstraints', 'Constraints'),
      value: constraints,
      set: setConstraints
    },
    {
      name: 'acceptance',
      label: t('settings.taskConsole.handoffAcceptance', 'Acceptance criteria'),
      value: acceptance,
      set: setAcceptance
    },
    {
      name: 'references',
      label: t('settings.taskConsole.handoffReferences', 'File and code references'),
      value: references,
      set: setReferences
    }
  ]

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) {
          onCancel()
        }
      }}
    >
      <DialogContent scrollable size="form">
        <DialogHeader>
          <DialogTitle>
            {t('settings.taskConsole.handoffTaskDraft', 'Prepare task draft')}
          </DialogTitle>
          <DialogDescription>
            {t(
              'settings.taskConsole.handoffTaskDescription',
              'Edit the selected answer before transferring it. You can choose how to dispatch it in Task Console.'
            )}
          </DialogDescription>
        </DialogHeader>
        <form
          id={formId}
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault()
            try {
              onTransfer(
                discussionToTaskDraft({
                  groupId,
                  discussionId,
                  messageId,
                  title,
                  description,
                  goal,
                  constraints,
                  acceptance,
                  references,
                  command,
                  mode
                })
              )
            } catch {
              setError(true)
            }
          }}
        >
          <div className="space-y-1">
            <Label htmlFor={`${formId}-title`}>
              {t('settings.taskConsole.handoffTitle', 'Title')}
            </Label>
            <Input
              id={`${formId}-title`}
              maxLength={200}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
          </div>
          {fields.map(({ name, label, value, set }) => (
            <div key={name} className="space-y-1">
              <Label htmlFor={`${formId}-${name}`}>{label}</Label>
              <Textarea
                id={`${formId}-${name}`}
                rows={name === 'description' ? 5 : 2}
                value={value}
                onChange={(event) => {
                  set(event.target.value)
                  setError(false)
                }}
              />
            </div>
          ))}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor={`${formId}-command`}>
                {t('settings.taskConsole.handoffCommandMode', 'Target command')}
              </Label>
              <Select
                value={command}
                onValueChange={(value) => {
                  if (value === 'none' || value === 'suggest' || value === 'plan') {
                    setCommand(value)
                  }
                  setError(false)
                }}
              >
                <SelectTrigger id={`${formId}-command`} size="sm" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">
                    {t('settings.taskConsole.handoffCommandNone', 'Plain draft')}
                  </SelectItem>
                  <SelectItem value="suggest">
                    {t('settings.taskConsole.handoffCommandSuggest', 'Start with @suggest')}
                  </SelectItem>
                  <SelectItem value="plan">
                    {t('settings.taskConsole.handoffCommandPlan', 'Start with @plan')}
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor={`${formId}-mode`}>
                {t('settings.taskConsole.handoffDraftMode', 'Existing Task Console draft')}
              </Label>
              <Select
                value={mode}
                onValueChange={(value) => {
                  if (value === 'append' || value === 'replace') {
                    setMode(value)
                  }
                }}
              >
                <SelectTrigger id={`${formId}-mode`} size="sm" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="append">
                    {t('settings.taskConsole.handoffDraftAppend', 'Append to existing draft')}
                  </SelectItem>
                  <SelectItem value="replace">
                    {t('settings.taskConsole.handoffDraftReplace', 'Replace existing draft')}
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          {error ? <HandoffLengthError /> : null}
        </form>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onCancel}>
            {t('settings.taskConsole.handoffCancel', 'Cancel')}
          </Button>
          <Button type="submit" form={formId} disabled={!description.trim()}>
            {t('settings.taskConsole.handoffAddTaskDraft', 'Add to Task Console draft')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function HandoffLengthError(): React.JSX.Element {
  const t = useTranslate()
  return (
    <p role="alert" className="text-xs text-destructive">
      {t(
        'settings.taskConsole.handoffTooLong',
        'Keep the selected material under {{limit}} characters before transferring.',
        { limit: DISCUSSION_HANDOFF_LIMIT }
      )}
    </p>
  )
}
