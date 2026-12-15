import { useId, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { useTranslate } from '@/i18n/use-translate'
import {
  discussionGitReference,
  discussionTaskReferenceText,
  type DiscussionGitReference,
  type DiscussionTaskReference
} from './task-console-discussion-handoff'
import { HandoffLengthError } from './TaskConsoleDiscussionHandoff'

type ReferenceDialogProps = {
  reference: DiscussionTaskReference | null
  topics: readonly { id: string; title: string }[]
  selectedTopicId?: string
  onCancel: () => void
  onTransfer: (topicId: string | null, text: string) => void
}

const NEW_TOPIC = 'new-discussion'

export function DiscussionReferenceDialog({
  reference,
  ...props
}: ReferenceDialogProps): React.JSX.Element | null {
  return reference ? (
    <DiscussionReferenceForm key={reference.id} reference={reference} {...props} />
  ) : null
}

function DiscussionReferenceForm({
  reference,
  topics,
  selectedTopicId,
  onCancel,
  onTransfer
}: Omit<ReferenceDialogProps, 'reference'> & {
  reference: DiscussionTaskReference
}): React.JSX.Element {
  const t = useTranslate()
  const formId = useId()
  const [topic, setTopic] = useState(
    () => topics.find(({ id }) => id === selectedTopicId)?.id ?? NEW_TOPIC
  )
  const [includeStatus, setIncludeStatus] = useState(false)
  const [requirements, setRequirements] = useState('')
  const [outcome, setOutcome] = useState('')
  const [excerpt, setExcerpt] = useState('')
  const [git, setGit] = useState<DiscussionGitReference | null>(null)
  const [files, setFiles] = useState<string[]>([])
  const [loadingGit, setLoadingGit] = useState(false)
  const [gitError, setGitError] = useState(false)
  const [error, setError] = useState(false)
  const validTopic = topic === NEW_TOPIC || topics.some(({ id }) => id === topic)

  function loadGitReference(): void {
    setGitError(false)
    setLoadingGit(true)
    void window.api.taskConsole
      .readReviewMaterials({
        groupId: reference.groupId,
        taskIds: [reference.taskId]
      })
      .then((raw) => setGit(discussionGitReference(raw, reference)))
      .catch(() => setGitError(true))
      .finally(() => setLoadingGit(false))
  }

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
            {t('settings.taskConsole.handoffQuoteTask', 'Reference task in discussion')}
          </DialogTitle>
          <DialogDescription>
            {t(
              'settings.taskConsole.handoffQuoteDescription',
              'Choose a discussion and the material to include. Nothing is sent to a model yet.'
            )}
          </DialogDescription>
        </DialogHeader>
        <form
          id={formId}
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault()
            if (!validTopic) {
              return
            }
            try {
              onTransfer(
                topic === NEW_TOPIC ? null : topic,
                discussionTaskReferenceText({
                  reference,
                  includeStatus,
                  requirements,
                  outcome,
                  excerpt,
                  git,
                  files
                })
              )
            } catch {
              setError(true)
            }
          }}
        >
          <div className="space-y-1">
            <Label htmlFor={`${formId}-topic`}>
              {t('settings.taskConsole.handoffTargetTopic', 'Discussion')}
            </Label>
            <Select value={validTopic ? topic : ''} onValueChange={setTopic}>
              <SelectTrigger id={`${formId}-topic`} className="w-full">
                <SelectValue
                  placeholder={t('settings.taskConsole.handoffSelectTopic', 'Choose a discussion')}
                />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NEW_TOPIC}>
                  {t('settings.taskConsole.handoffNewTopic', 'New discussion')}
                </SelectItem>
                {topics.map(({ id, title }) => (
                  <SelectItem key={id} value={id}>
                    {title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox
              checked={includeStatus}
              onCheckedChange={(checked) => setIncludeStatus(checked === true)}
            />
            {t('settings.taskConsole.handoffIncludeStatus', 'Include task status')}
          </label>
          {[
            {
              name: 'requirements',
              label: t('settings.taskConsole.handoffOriginalTask', 'Original task'),
              content: reference.requirements,
              value: requirements,
              set: setRequirements
            },
            {
              name: 'outcome',
              label: t('settings.taskConsole.handoffResult', 'Result or failure'),
              content: reference.outcome,
              value: outcome,
              set: setOutcome
            }
          ]
            .filter(({ content }) => content.trim())
            .map(({ name, label, content, value, set }) => (
              <div key={name} className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor={`${formId}-${name}`}>{label}</Label>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      set(content)
                      setError(false)
                    }}
                  >
                    {t('settings.taskConsole.handoffInsert', 'Insert')}
                  </Button>
                </div>
                <Textarea
                  id={`${formId}-${name}`}
                  rows={2}
                  value={value}
                  onChange={(event) => {
                    set(event.target.value)
                    setError(false)
                  }}
                />
              </div>
            ))}
          {reference.worktreeId && reference.branch ? (
            <>
              {!git ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={loadingGit}
                  onClick={loadGitReference}
                >
                  {loadingGit
                    ? t('settings.taskConsole.handoffLoadingGit', 'Reading Git reference…')
                    : t('settings.taskConsole.handoffReadGit', 'Include Git comparison reference')}
                </Button>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-mono text-xs">
                      {git.mergeBase.slice(0, 8)}..{git.head.slice(0, 8)}
                    </p>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setGit(null)
                        setFiles([])
                      }}
                    >
                      {t('settings.taskConsole.handoffRemoveGit', 'Remove Git reference')}
                    </Button>
                  </div>
                  {git.paths.length ? (
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                        <span>
                          {t(
                            'settings.taskConsole.handoffSelectedPaths',
                            'Selected {{selected}} / {{total}} file path(s) (paths only)',
                            { selected: files.length, total: git.paths.length }
                          )}
                        </span>
                        <div className="flex items-center gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={files.length === git.paths.length}
                            onClick={() => setFiles([...git.paths])}
                          >
                            {t('settings.taskConsole.handoffSelectAllPaths', 'Select all')}
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={files.length === 0}
                            onClick={() => setFiles([])}
                          >
                            {t('settings.taskConsole.handoffClearPaths', 'Clear')}
                          </Button>
                        </div>
                      </div>
                      <div className="scrollbar-sleek max-h-24 space-y-1 overflow-y-auto">
                      {git.paths.map((path) => (
                        <label
                          key={path}
                          className="flex items-start gap-2 font-mono text-xs wrap-anywhere"
                        >
                          <Checkbox
                            checked={files.includes(path)}
                            onCheckedChange={(checked) => {
                              setFiles((current) =>
                                checked
                                  ? [...current, path]
                                  : current.filter((value) => value !== path)
                              )
                            }}
                          />
                          {path}
                        </label>
                      ))}
                      </div>
                    </div>
                  ) : null}
                </div>
              )}
              {gitError ? (
                <p role="alert" className="text-xs text-destructive">
                  {t(
                    'settings.taskConsole.handoffGitMismatch',
                    'The Git snapshot is unavailable or no longer matches this task. You can transfer the other material.'
                  )}
                </p>
              ) : null}
            </>
          ) : null}
          <div className="space-y-1">
            <Label htmlFor={`${formId}-excerpt`}>
              {t('settings.taskConsole.handoffExcerpt', 'Optional log or diff excerpt')}
            </Label>
            <Textarea
              id={`${formId}-excerpt`}
              rows={3}
              value={excerpt}
              onChange={(event) => {
                setExcerpt(event.target.value)
                setError(false)
              }}
            />
          </div>
          {error ? <HandoffLengthError /> : null}
        </form>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onCancel}>
            {t('settings.taskConsole.handoffCancel', 'Cancel')}
          </Button>
          <Button type="submit" form={formId} disabled={!validTopic || loadingGit}>
            {t('settings.taskConsole.handoffAddDiscussionDraft', 'Add to discussion draft')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
