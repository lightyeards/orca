import { useState } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import type { DiscussionController } from './use-task-console-discussion'

type Rename = { id: string; title: string } | null

export function TaskConsoleDiscussionManage({
  value,
  discussion,
  onChange
}: {
  value: Rename
  discussion: DiscussionController
  onChange: (value: Rename) => void
}): React.JSX.Element {
  const t = useTranslate()
  const [deleting, setDeleting] = useState(false)
  const { busy, persistenceError, topic, edit, stage } = discussion
  const inputDisabled = Boolean(busy || persistenceError)
  const pending = topic?.pending?.state === 'sending' || topic?.pending?.state === 'unknown'
  const rename = value
  const setRename = (next: Rename): void => {
    if (!next) {
      setDeleting(false)
    }
    onChange(next)
  }
  return (
    <Dialog
      open={Boolean(rename)}
      onOpenChange={(open) => {
        if (!open) {
          setRename(null)
        }
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {t('settings.taskConsole.discussionManage', 'Rename or remove')}
          </DialogTitle>
          <DialogDescription>
            {deleting
              ? t(
                  'settings.taskConsole.discussionRemoveNotice',
                  'Remove this discussion from the workspace? Its native session records are not deleted.'
                )
              : t(
                  'settings.taskConsole.discussionRenameNotice',
                  'Choose a title for this discussion.'
                )}
          </DialogDescription>
        </DialogHeader>
        {!deleting ? (
          <Input
            aria-label={t('settings.taskConsole.discussionTitle', 'Discussion title')}
            maxLength={100}
            value={rename?.title ?? ''}
            onChange={(event) => {
              if (rename) {
                setRename({ ...rename, title: event.target.value })
              }
            }}
          />
        ) : null}
        <DialogFooter>
          {deleting ? (
            <Button
              type="button"
              variant="destructive"
              disabled={inputDisabled || pending}
              onClick={() => {
                stage((current) => {
                  const topics = current.topics.filter((entry) => entry.id !== rename?.id)
                  return { ...current, activeId: topics.at(-1)?.id ?? null, topics }
                })
                setRename(null)
              }}
            >
              {t('settings.taskConsole.discussionRemove', 'Remove discussion')}
            </Button>
          ) : (
            <>
              <Button
                type="button"
                variant="ghost"
                disabled={inputDisabled || pending}
                onClick={() => setDeleting(true)}
              >
                {t('settings.taskConsole.discussionRemove', 'Remove discussion')}
              </Button>
              <Button
                type="button"
                disabled={inputDisabled || !rename?.title.trim()}
                onClick={() => {
                  if (rename?.title.trim()) {
                    edit(rename.id, (previous) => ({ ...previous, title: rename.title.trim() }))
                    setRename(null)
                  }
                }}
              >
                {t('settings.taskConsole.discussionSaveTitle', 'Save title')}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
