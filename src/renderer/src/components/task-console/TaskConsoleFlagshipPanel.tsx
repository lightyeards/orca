import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, Plus } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import {
  createStructuredAgentSessionOperationId,
  structuredAgentSessionPayloadFingerprint
} from '../../../../shared/agent-session/lifecycle/operations/structured-agent-session-mutation'
import { createNonSecureContextUuid } from '../../../../shared/identifiers/non-secure-context-uuid'
import type {
  TaskConsoleAgentProfile,
  TaskConsoleAttachment,
  TaskConsoleGroup,
  TaskConsoleMessage
} from '../../../../shared/task-console/task-console-types'
import {
  collectFlagshipImages,
  FLAGSHIP_MAX_TOPICS,
  readFlagshipTopics,
  type FlagshipTopic
} from './task-console-flagship'
import { createTaskConsoleSession, readTaskConsoleHistory } from './task-console-session-runtime'
import { TaskConsoleFlagshipFirstTurn } from './TaskConsoleFlagshipFirstTurn'
import { sendFlagshipTurn, TaskConsoleFlagshipTopic } from './TaskConsoleFlagshipTopic'

type FlagshipPanelProps = {
  group: TaskConsoleGroup
  profiles: readonly TaskConsoleAgentProfile[]
  messages: readonly TaskConsoleMessage[]
  attachments: readonly TaskConsoleAttachment[]
  flagshipProfileId?: string | null
  initialQuestion?: string
  onClose: () => void
  onUseConclusion: (text: string, mode: 'master' | 'plan') => void
}

function operationId(): string {
  return createStructuredAgentSessionOperationId(createNonSecureContextUuid)
}

export function TaskConsoleFlagshipPanel(props: FlagshipPanelProps): React.JSX.Element {
  return <FlagshipGroupPanel key={props.group.id} {...props} />
}

function FlagshipGroupPanel({
  group,
  profiles,
  messages,
  attachments,
  flagshipProfileId,
  initialQuestion = '',
  onClose,
  onUseConclusion
}: FlagshipPanelProps): React.JSX.Element {
  const t = useTranslate()
  const groupId = group.id
  const api = typeof window === 'undefined' ? undefined : window.api?.taskConsole
  const [topics, setTopics] = useState<FlagshipTopic[]>([])
  const [activeId, setActiveId] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [starting, setStarting] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const inFlight = useRef(false)
  const createKey = useRef<string | null>(null)
  const topicAttempt = useRef<FlagshipTopic | null>(null)
  const flagship = profiles.find(({ id }) => id === flagshipProfileId)
  const active = topics.find(({ id }) => id === activeId)
  const images = useMemo(
    () => collectFlagshipImages(messages, attachments),
    [messages, attachments]
  )
  const materialMessages = useMemo(
    () => messages.filter(({ content }) => content.trim()),
    [messages]
  )

  useEffect(() => {
    let cancelled = false
    if (!api?.getWorkflow) {
      return
    }
    void api
      .getWorkflow({ groupId, kind: 'flagship' })
      .then((record) => {
        const saved = readFlagshipTopics(record?.value)
        if (!cancelled) {
          setTopics(saved)
          setActiveId(saved.at(-1)?.id ?? '')
          setStarting(saved.length === 0)
          setLoaded(true)
        }
      })
      .catch((reason: unknown) => {
        if (!cancelled) {
          setError(reason instanceof Error ? reason.message : String(reason))
        }
      })
    return () => {
      cancelled = true
    }
  }, [api, groupId])

  function openFirstTurn(topicId?: string): void {
    setActiveId(topicId ?? '')
    setEditingId(topicId ?? null)
    setStarting(true)
    setError('')
    createKey.current = null
    topicAttempt.current = null
  }

  async function startTopic(
    title: string,
    text: string,
    selectedImages: TaskConsoleAttachment[]
  ): Promise<void> {
    if (inFlight.current) {
      return
    }
    inFlight.current = true
    setBusy(true)
    setError('')
    const run = async (): Promise<void> => {
      if (!api?.getWorkflow) {
        throw new Error(
          t(
            'settings.taskConsole.flagshipDesktopOnly',
            'Flagship discussion is available only in the desktop Task Console.'
          )
        )
      }
      if (createKey.current === null) {
        createKey.current = operationId()
      }
      const stableCreateKey = createKey.current
      const record = await api.getWorkflow({ groupId, kind: 'flagship' })
      const saved = readFlagshipTopics(record?.value)
      const existing = saved.find(({ id }) => id === (editingId ?? stableCreateKey))
      if (editingId && !existing) {
        throw new Error(
          t(
            'settings.taskConsole.flagshipTopicMissing',
            'This topic no longer exists. Close and reopen Flagship discussion.'
          )
        )
      }
      if (existing) {
        const history = await readTaskConsoleHistory(existing.sessionId)
        if (history.items.some(({ body }) => body.kind === 'message' && body.role === 'user')) {
          setTopics(saved)
          setActiveId(existing.id)
          setStarting(false)
          setEditingId(null)
          setError(
            t(
              'settings.taskConsole.flagshipAlreadySent',
              'This topic already has an opening message. Its session was reopened without resending.'
            )
          )
          return
        }
      }

      let topic = existing ?? topicAttempt.current
      if (!topic) {
        if (!flagship) {
          throw new Error(
            t(
              'settings.taskConsole.flagshipSetPreset',
              'Choose a flagship preset in Task Console settings.'
            )
          )
        }
        if (saved.length >= FLAGSHIP_MAX_TOPICS) {
          throw new Error(
            t(
              'settings.taskConsole.flagshipTopicLimit',
              'This collection has reached its flagship topic limit. You can continue an existing topic.'
            )
          )
        }
        const [settings, currentProfiles] = await Promise.all([
          api.getRoutingConfig(),
          api.listProfiles()
        ])
        const current = currentProfiles.find(({ id }) => id === settings.flagshipProfileId)
        if (
          !current ||
          current.id !== flagship.id ||
          (current.planRouteRevision ?? current.updatedAt) !==
            (flagship.planRouteRevision ?? flagship.updatedAt)
        ) {
          throw new Error(
            t(
              'settings.taskConsole.flagshipPresetChanged',
              'The flagship preset changed. Reopen Flagship discussion and review the destination.'
            )
          )
        }
        const { baseAgent, defaultModel, effort } = current
        const { sessionId } = await createTaskConsoleSession({
          agent: baseAgent,
          profile: current,
          model: defaultModel || null,
          effort,
          worktreeId: group.workspaceId,
          replyOnly: true,
          stableSessionKey: stableCreateKey
        })
        topic = {
          id: stableCreateKey,
          title,
          profileId: current.id,
          baseAgent,
          model: defaultModel,
          sessionId
        }
        topicAttempt.current = topic
      }

      const fingerprint = structuredAgentSessionPayloadFingerprint({
        method: 'taskConsole.flagship.firstTurn',
        sessionId: topic.sessionId,
        fields: { text, images: selectedImages.map(({ localPath }) => localPath) }
      })
      const firstSend = existing?.firstSend ?? { operationId: operationId(), fingerprint }
      if (firstSend.fingerprint !== fingerprint) {
        throw new Error(
          t(
            'settings.taskConsole.flagshipOpeningUnconfirmedConflict',
            'The opening message is unconfirmed. Check the existing session before sending different material in the same topic.'
          )
        )
      }
      if (!existing?.firstSend) {
        const next = { ...topic, title: existing?.title ?? title, firstSend }
        const updated = await api.saveWorkflow({
          groupId,
          kind: 'flagship',
          expectedRevision: record?.revision ?? 0,
          value: existing
            ? saved.map((item) => (item.id === next.id ? next : item))
            : [...saved, next]
        })
        setTopics(readFlagshipTopics(updated.value))
      } else {
        setTopics(saved)
      }
      const sendReceipt = await sendFlagshipTurn(topic, text, selectedImages, firstSend.operationId)
      if (sendReceipt === 'unconfirmed') {
        setError(
          t(
            'settings.taskConsole.flagshipOpeningUnconfirmed',
            'Delivery of the opening message is unconfirmed. Check the session history before resending.'
          )
        )
      }
      setActiveId(topic.id)
      setStarting(false)
      setEditingId(null)
    }
    try {
      await run()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    }
    inFlight.current = false
    setBusy(false)
  }

  return (
    <section
      className="flex h-full min-h-0 min-w-0 flex-1 flex-col"
      aria-label={t('settings.taskConsole.flagshipHeading', 'Flagship discussion')}
    >
      <div className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2">
        <Button variant="ghost" size="sm" disabled={busy} onClick={onClose}>
          <ArrowLeft /> {t('settings.taskConsole.flagshipReturnToMain', 'Back to main chat')}
        </Button>
        <h3 className="min-w-0 flex-1 truncate text-sm font-medium">
          {active
            ? t('settings.taskConsole.flagshipActiveTitle', 'Flagship discussion · {{title}}', {
                title: active.title
              })
            : starting
              ? t('settings.taskConsole.flagshipNewTitle', 'Flagship discussion · New topic')
              : t('settings.taskConsole.flagshipHeading', 'Flagship discussion')}
        </h3>
        {topics.length ? (
          <Select
            value={starting && !editingId ? undefined : activeId}
            disabled={busy}
            onValueChange={(id) => {
              setActiveId(id)
              setStarting(false)
              setEditingId(null)
              setError('')
            }}
          >
            <SelectTrigger
              className="max-w-48"
              size="sm"
              aria-label={t(
                'settings.taskConsole.flagshipChooseTopic',
                'Choose a discussion topic'
              )}
            >
              <SelectValue
                placeholder={t(
                  'settings.taskConsole.flagshipExistingTopic',
                  'Choose an existing topic'
                )}
              />
            </SelectTrigger>
            <SelectContent align="end" position="popper">
              {topics.map(({ id, title }) => (
                <SelectItem key={id} value={id}>
                  {title}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : null}
        <Button
          variant="outline"
          size="sm"
          disabled={!flagship || !loaded || busy || topics.length >= FLAGSHIP_MAX_TOPICS}
          onClick={() => openFirstTurn()}
        >
          <Plus /> {t('settings.taskConsole.flagshipNewTopic', 'New topic')}
        </Button>
      </div>
      {error ? (
        <p role="alert" className="px-4 py-2 text-sm text-destructive">
          {error}
        </p>
      ) : null}
      {!api?.getWorkflow ? (
        <p className="px-4 py-2 text-sm text-muted-foreground">
          {t(
            'settings.taskConsole.flagshipDesktopOnly',
            'Flagship discussion is available only in the desktop Task Console.'
          )}
        </p>
      ) : !loaded && !error ? (
        <p className="px-4 py-2 text-sm text-muted-foreground">
          {t('settings.taskConsole.flagshipLoadingTopics', 'Loading topics…')}
        </p>
      ) : null}
      {starting && !editingId && !flagship ? (
        <p className="px-4 py-3 text-sm text-muted-foreground">
          {t(
            'settings.taskConsole.flagshipSetPresetNote',
            'Choose a flagship preset in Task Console settings. Existing topics are not affected by preset changes.'
          )}
        </p>
      ) : loaded && starting ? (
        <>
          <p className="px-4 pt-2 text-xs text-muted-foreground">
            {active
              ? `${active.baseAgent} · ${active.model || t('settings.taskConsole.flagshipDefaultModel', 'Default model')}`
              : `${flagship?.displayName} · ${flagship?.defaultModel || t('settings.taskConsole.flagshipDefaultModel', 'Default model')}`}
          </p>
          <TaskConsoleFlagshipFirstTurn
            key={activeId}
            initialTitle={editingId ? active?.title : undefined}
            initialQuestion={initialQuestion}
            messages={materialMessages}
            images={images}
            busy={busy}
            onSend={(title, body, selectedImages) => void startTopic(title, body, selectedImages)}
          />
        </>
      ) : active ? (
        <TaskConsoleFlagshipTopic
          key={active.id}
          topic={active}
          onUseConclusion={onUseConclusion}
          onPrepareFirstTurn={() => openFirstTurn(active.id)}
        />
      ) : null}
    </section>
  )
}
