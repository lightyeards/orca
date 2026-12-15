import { useEffect, useState } from 'react'
import { Plus } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { Button } from '@/components/ui/button'
import type { TaskConsoleGroup } from '../../../../shared/task-console/task-console-types'
import { useTaskConsoleStore } from './task-console-store'
import { DiscussionForkHistory } from './TaskConsoleDiscussionFork'
import { forkCopiedDiscussionHistory, readDiscussionFork } from './task-console-discussion-fork'
import { newDiscussionTopic } from './task-console-discussion-state'
import { TaskConsoleDiscussionTranscript } from './TaskConsoleDiscussionTranscript'
import { TaskConsoleDiscussionComposer } from './TaskConsoleDiscussionComposer'
import { TaskConsoleDiscussionToolbar } from './TaskConsoleDiscussionToolbar'
import { TaskConsoleDiscussionManage } from './TaskConsoleDiscussionManage'
import { DiscussionReferenceDialog } from './TaskConsoleDiscussionReferenceDialog'
import type {
  DiscussionTaskDraft,
  DiscussionTaskReference
} from './task-console-discussion-handoff'
import { useTaskConsoleDiscussion } from './use-task-console-discussion'
import { readFlagshipTopics, type FlagshipTopic } from './task-console-flagship'

export function TaskConsoleDiscussionWorkspace({
  group,
  visible,
  incomingReference,
  onReferenceHandled,
  onTransfer
}: {
  group: TaskConsoleGroup
  visible: boolean
  incomingReference?: DiscussionTaskReference | null
  onReferenceHandled: () => void
  onTransfer: (draft: DiscussionTaskDraft) => void
}): React.JSX.Element {
  const t = useTranslate()
  const profiles = useTaskConsoleStore((current) => current.profiles)
  const routing = useTaskConsoleStore((current) => current.routingConfig)
  const discussion = useTaskConsoleDiscussion(group, routing.balancedProfileId)
  const { state, topic, error, persistenceError, edit, stage } = discussion
  const [legacy, setLegacy] = useState<FlagshipTopic[]>([])
  const [legacyId, setLegacyId] = useState<string | null>(null)
  const [legacyError, setLegacyError] = useState('')
  const [rename, setRename] = useState<{ id: string; title: string } | null>(null)
  const selectedLegacy = legacy.find(({ id }) => id === legacyId)
  const visibleReference = incomingReference?.groupId === group.id ? incomingReference : null

  useEffect(() => {
    if (!visible) {
      return
    }
    let current = true
    void window.api.taskConsole
      .getWorkflow({ groupId: group.id, kind: 'flagship' })
      .then((record) => {
        const topics = readFlagshipTopics(record?.value)
        if (current) {
          setLegacy(topics)
          setLegacyError('')
        }
      })
      .catch((reason: unknown) => {
        if (current) {
          setLegacyError(String(reason))
        }
      })
    return () => {
      current = false
    }
  }, [group.id, visible])

  function selectTopic(id: string): void {
    setLegacyId(null)
    stage((current) => ({ ...current, activeId: id }))
    discussion.setError('')
  }

  function forkFromMessage(epochId: string | null, messageId: string): void {
    if (!topic || persistenceError) {
      return
    }
    discussion.run('checking', async () => {
      const fork = epochId
        ? await readDiscussionFork(topic, epochId, messageId)
        : forkCopiedDiscussionHistory(topic, messageId)
      const newTopic = {
        ...newDiscussionTopic(
          t('settings.taskConsole.discussionForkTitle', '{{title}} (branch)', {
            title: topic.title.slice(0, 80)
          })
        ),
        selection: { profileId: fork.route.profileId, model: fork.route.model },
        fork
      }
      stage((current) => {
        const next = {
          ...current,
          activeId: current.activeId === topic.id ? newTopic.id : current.activeId,
          topics: [...current.topics, newTopic]
        }
        if (new TextEncoder().encode(JSON.stringify(next)).length > 1024 * 1024) {
          throw new Error(
            t(
              'settings.taskConsole.discussionForkStorageFull',
              'There is not enough room to save this copied history. Branch from an earlier message.'
            )
          )
        }
        return next
      })
      await discussion.flush()
    })
  }

  return (
    <section className="flex min-h-0 flex-1 overflow-hidden" data-testid="task-console-discussion">
      <aside className="scrollbar-sleek w-48 shrink-0 space-y-1 overflow-y-auto border-r border-border p-2">
        <Button
          size="sm"
          variant="outline"
          className="mb-2 w-full justify-start"
          disabled={!state || Boolean(persistenceError)}
          onClick={() => {
            setLegacyId(null)
            discussion.openNew(t('settings.taskConsole.discussionUntitled', 'New discussion'))
          }}
        >
          <Plus className="size-4" />
          {t('settings.taskConsole.discussionNew', 'New discussion')}
        </Button>
        {state?.topics.map(({ id, title }) => (
          <Button
            key={id}
            variant={!legacyId && topic?.id === id ? 'secondary' : 'ghost-inset'}
            size="sm"
            data-current={!legacyId && topic?.id === id}
            className="w-full justify-start"
            onClick={() => selectTopic(id)}
          >
            <span className="truncate">{title}</span>
          </Button>
        ))}
        {legacy.length ? (
          <p className="px-2 pt-4 text-xs text-muted-foreground">
            {t('settings.taskConsole.discussionLegacy', 'Previous flagship discussions')}
          </p>
        ) : null}
        {legacy.map(({ id, title }) => (
          <Button
            key={id}
            variant={legacyId === id ? 'secondary' : 'ghost-inset'}
            size="sm"
            data-current={legacyId === id}
            className="w-full justify-start"
            onClick={() => setLegacyId(id)}
          >
            <span className="truncate">{title}</span>
          </Button>
        ))}
        {legacyError ? (
          <p role="status" className="wrap-anywhere text-xs text-destructive">
            {legacyError}
          </p>
        ) : null}
      </aside>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {persistenceError ? (
          <div
            role="alert"
            className="flex items-center gap-2 border-b border-border p-3 text-xs text-destructive"
          >
            {persistenceError}
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                void discussion
                  .reload()
                  .catch((reason: unknown) => discussion.setError(String(reason)))
              }
            >
              {t('settings.taskConsole.discussionReload', 'Reload saved discussions')}
            </Button>
          </div>
        ) : null}
        {error ? (
          <p role="alert" className="wrap-anywhere px-4 py-2 text-xs text-destructive">
            {error}
          </p>
        ) : null}
        {selectedLegacy ? (
          <div className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto px-4">
            <h2 className="pt-3 text-sm font-semibold">{selectedLegacy.title}</h2>
            <TaskConsoleDiscussionTranscript
              key={selectedLegacy.id}
              legacy
              visible={visible}
              sessionId={selectedLegacy.sessionId}
              groupId={group.id}
              topicId={selectedLegacy.id}
              agent={selectedLegacy.baseAgent}
              model={selectedLegacy.model}
              displayQuestions={{}}
              onTransfer={onTransfer}
              onError={discussion.setError}
            />
          </div>
        ) : topic ? (
          <>
            <TaskConsoleDiscussionToolbar
              group={group}
              discussion={discussion}
              profiles={profiles}
              routing={routing}
              onManage={() => setRename({ id: topic.id, title: topic.title })}
            />
            <div className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto px-4">
              {topic.fork ? (
                <DiscussionForkHistory
                  fork={topic.fork}
                  onFork={
                    discussion.busy || persistenceError
                      ? undefined
                      : (messageId) => forkFromMessage(null, messageId)
                  }
                  showCarry={
                    topic.fork.carryContext && !topic.epochs.some(({ started }) => started)
                  }
                  locked={Boolean(
                    discussion.busy ||
                    persistenceError ||
                    topic.pending?.state === 'sending' ||
                    topic.pending?.state === 'unknown'
                  )}
                  onDropContext={() =>
                    edit(topic.id, (previous) =>
                      previous.fork
                        ? { ...previous, fork: { ...previous.fork, carryContext: false } }
                        : previous
                    )
                  }
                />
              ) : null}
              {topic.epochs.map((segment) =>
                segment.sessionId ? (
                  <TaskConsoleDiscussionTranscript
                    key={segment.id}
                    visible={visible}
                    sessionId={segment.sessionId}
                    groupId={group.id}
                    topicId={topic.id}
                    agent={segment.route.baseAgent}
                    model={segment.route.model}
                    displayQuestions={topic.displayQuestions}
                    pending={topic.pending?.epochId === segment.id ? topic.pending : null}
                    onReceipt={(key, status, reason) =>
                      discussion.observeDelivery(topic.id, key, status, reason)
                    }
                    onTransfer={onTransfer}
                    onFork={
                      discussion.busy || persistenceError
                        ? undefined
                        : (messageId) => forkFromMessage(segment.id, messageId)
                    }
                    onError={discussion.setError}
                  />
                ) : null
              )}
              {topic.epochs.length === 0 && !topic.fork ? (
                <p className="p-4 text-sm text-muted-foreground">
                  {t(
                    'settings.taskConsole.discussionStarter',
                    'Discuss freely. Switch models without carrying over the transcript, or use @distill with a question to review relevant history first.'
                  )}
                </p>
              ) : null}
            </div>

            <TaskConsoleDiscussionComposer group={group} discussion={discussion} />
          </>
        ) : (
          <p className="p-4 text-sm text-muted-foreground">
            {t(
              'settings.taskConsole.discussionEmpty',
              'Start a discussion to talk about this project without dispatching tasks.'
            )}
          </p>
        )}
      </div>

      <TaskConsoleDiscussionManage value={rename} discussion={discussion} onChange={setRename} />
      <DiscussionReferenceDialog
        reference={visible ? visibleReference : null}
        topics={state?.topics ?? []}
        selectedTopicId={topic?.id}
        onCancel={onReferenceHandled}
        onTransfer={(topicId, text) => {
          if (!visibleReference || !state || persistenceError) {
            return
          }
          const reference = {
            text,
            id: visibleReference.id,
            label: t('settings.taskConsole.discussionTaskReference', 'Task reference')
          }
          if (topicId) {
            selectTopic(topicId)
            edit(topicId, (previous) => ({
              ...previous,
              references: [
                ...previous.references.filter(({ id }) => id !== reference.id),
                reference
              ]
            }))
          } else {
            setLegacyId(null)
            discussion.openNew(
              t('settings.taskConsole.discussionUntitled', 'New discussion'),
              reference
            )
          }
          onReferenceHandled()
        }}
      />
    </section>
  )
}
