import { useCallback, useEffect, useRef, useState } from 'react'
import { MessageSquare, Plus } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { Button } from '@/components/ui/button'
import type { TaskConsoleGroup } from '../../../../shared/task-console/task-console-types'
import { useTaskConsoleStore } from './task-console-store'
import { DiscussionForkHistory } from './TaskConsoleDiscussionFork'
import { forkCopiedDiscussionHistory, readDiscussionFork } from './task-console-discussion-fork'
import { newDiscussionTopic } from './task-console-discussion-state'
import {
  TaskConsoleDiscussionTranscript,
  type DiscussionActiveRun
} from './TaskConsoleDiscussionTranscript'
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
  const defaultProfileId = routing.balancedProfileId ?? profiles[0]?.id ?? null
  const discussion = useTaskConsoleDiscussion(group, defaultProfileId)
  const { state, topic, error, persistenceError, edit, stage } = discussion
  const [legacy, setLegacy] = useState<FlagshipTopic[]>([])
  const [legacyId, setLegacyId] = useState<string | null>(null)
  const [legacyError, setLegacyError] = useState('')
  const [rename, setRename] = useState<{ id: string; title: string } | null>(null)
  const [activeRuns, setActiveRuns] = useState<Record<string, DiscussionActiveRun>>({})
  const autoOpenedRef = useRef(false)
  const selectedLegacy = legacy.find(({ id }) => id === legacyId)
  const visibleReference = incomingReference?.groupId === group.id ? incomingReference : null

  const handleActiveRunChange = useCallback(
    (sessionId: string, run: DiscussionActiveRun | null) => {
      setActiveRuns((current) => {
        if (!run) {
          if (!Object.hasOwn(current, sessionId)) {
            return current
          }
          const next = { ...current }
          delete next[sessionId]
          return next
        }
        const prev = current[sessionId]
        if (
          prev?.turnId === run.turnId &&
          prev?.modelLabel === run.modelLabel &&
          prev?.startedAt === run.startedAt &&
          prev?.activityText === run.activityText
        ) {
          return current
        }
        return { ...current, [sessionId]: run }
      })
    },
    []
  )

  useEffect(() => {
    if (
      visible &&
      state &&
      !persistenceError &&
      state.topics.length === 0 &&
      !autoOpenedRef.current
    ) {
      autoOpenedRef.current = true
      discussion.openNew(t('settings.taskConsole.discussionUntitled', 'New discussion'))
    }
  }, [discussion, persistenceError, state, t, visible])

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
        selection: {
          profileId: fork.route.profileId,
          model: fork.route.model,
          effort: fork.route.effort,
          accessMode: fork.route.accessMode
        },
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

  const activeRun =
    topic?.epochs
      .map((segment) => (segment.sessionId ? activeRuns[segment.sessionId] : undefined))
      .find((entry): entry is DiscussionActiveRun => Boolean(entry)) ?? null

  return (
    <section
      className="flex min-h-0 flex-1 overflow-hidden bg-background"
      data-testid="task-console-discussion"
    >
      <aside className="scrollbar-sleek w-48 shrink-0 space-y-1 overflow-y-auto border-r border-border/70 bg-muted/15 p-2">
        <Button
          size="sm"
          variant="outline"
          className="mb-2 w-full justify-start rounded-lg"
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
            className="w-full justify-start rounded-lg"
            onClick={() => selectTopic(id)}
          >
            <MessageSquare className="size-3.5 shrink-0 opacity-60" />
            <span className="truncate">{title}</span>
          </Button>
        ))}
        {legacy.length ? (
          <p className="px-2 pt-4 text-[11px] text-muted-foreground">
            {t('settings.taskConsole.discussionLegacy', 'Archived discussions')}
          </p>
        ) : null}
        {legacy.map(({ id, title }) => (
          <Button
            key={id}
            variant={legacyId === id ? 'secondary' : 'ghost-inset'}
            size="sm"
            data-current={legacyId === id}
            className="w-full justify-start rounded-lg"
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
            <div className="mx-auto max-w-3xl">
              <h2 className="pt-4 text-sm font-semibold">{selectedLegacy.title}</h2>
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
              />
            </div>
          </div>
        ) : topic ? (
          <>
            <TaskConsoleDiscussionToolbar
              discussion={discussion}
              profiles={profiles}
              onManage={() => setRename({ id: topic.id, title: topic.title })}
            />
            <div className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto px-4">
              <div className="mx-auto flex min-h-full max-w-3xl flex-col">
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
                {topic.epochs.map((segment, idx) =>
                  segment.sessionId ? (
                    <TaskConsoleDiscussionTranscript
                      key={segment.id}
                      visible={visible}
                      showDivider={idx > 0}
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
                      onActiveRunChange={handleActiveRunChange}
                    />
                  ) : null
                )}
                {topic.epochs.length === 0 && !topic.fork ? (
                  <div className="my-auto flex flex-col items-center justify-center gap-2 py-12 text-center">
                    <h3 className="text-base font-medium text-foreground">{group.title}</h3>
                    <p className="max-w-md text-xs leading-5 text-muted-foreground">
                      {t(
                        'settings.taskConsole.discussionStarter',
                        'Discuss ideas, inspect code, or compare models without dispatching tasks. Switch permissions or models directly below.'
                      )}
                    </p>
                  </div>
                ) : null}
              </div>
            </div>

            <TaskConsoleDiscussionComposer
              group={group}
              discussion={discussion}
              profiles={profiles}
              routing={routing}
              activeRun={activeRun}
            />
          </>
        ) : (
          <div className="flex flex-1 items-center justify-center p-6 text-sm text-muted-foreground">
            {t(
              'settings.taskConsole.discussionEmpty',
              'Start a discussion to talk about this project without dispatching tasks.'
            )}
          </div>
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
