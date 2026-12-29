import { createPortal } from 'react-dom'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowUpRight } from 'lucide-react'
import { NativeChatUserBubble } from '@/components/native-chat/messages/rows/NativeChatUserBubble'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { useTranslate } from '@/i18n/use-translate'
import type {
  TaskConsoleAgentProfile,
  TaskConsoleGroup,
  TaskConsoleMessage,
  TaskConsoleTask
} from '../../../../shared/task-console/task-console-types'
import { TaskConsoleAgentAvatar } from './TaskConsoleAgentAvatar'
import { TaskConsoleMessageAttachments } from './TaskConsoleMessageAttachments'
import { TaskConsoleMessageTime } from './TaskConsoleMessageTime'
import { TaskConsoleRichMarkdown } from './TaskConsoleRichMarkdown'
import { TaskConsoleTimelineActivity } from './TaskConsoleTimelineActivity'
import { taskConsoleTimelineEntries } from './task-console-timeline'
import { TaskConsoleSuggestionCard } from './TaskConsoleSuggestionCard'
import { TaskConsoleThinkingProcess } from './TaskConsoleThinkingProcess'
import { stopTaskConsoleSessionTurn } from './task-console-stall-watchdog'
import { useTaskConsoleStore } from './task-console-store'
import type { TaskConsoleThinkingProcess as ThinkingProcessData } from './task-console-thinking-process'
import {
  isTaskConsoleSuggestionRecord,
  taskConsoleSuggestionCards,
  type TaskConsoleSuggestionCard as Suggestion
} from './task-console-suggestion-records'

export function TaskConsoleMasterFeed({
  filterHost,
  group,
  tasks,
  profiles,
  messages,
  visible,
  working,
  thinking,
  wideMode = false,
  onPreview,
  onJump,
  onDiscussSuggestion
}: {
  filterHost: HTMLDivElement | null
  group: TaskConsoleGroup
  tasks: readonly TaskConsoleTask[]
  profiles: readonly TaskConsoleAgentProfile[]
  messages: readonly TaskConsoleMessage[]
  visible: boolean
  working: boolean
  thinking?: ThinkingProcessData | null
  wideMode?: boolean
  onPreview: (taskId: string) => void
  onJump: (task: TaskConsoleTask) => void
  onDiscussSuggestion?: (card: Suggestion) => void
}): React.JSX.Element {
  const t = useTranslate()
  const [filter, setFilter] = useState<'all' | 'chat' | 'tasks'>('all')
  const [stoppingMaster, setStoppingMaster] = useState(false)
  const stopMaster = group.masterSessionId
    ? () => {
        if (!group.masterSessionId || stoppingMaster) {
          return
        }
        setStoppingMaster(true)
        void stopTaskConsoleSessionTurn(group.masterSessionId)
          .catch((reason) =>
            useTaskConsoleStore
              .getState()
              .setError(reason instanceof Error ? reason.message : String(reason))
          )
          .finally(() => setStoppingMaster(false))
      }
    : undefined
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const followLatest = useRef(true)
  const suggestions = useMemo(() => taskConsoleSuggestionCards(messages), [messages])
  const entries = useMemo(
    () =>
      taskConsoleTimelineEntries(
        messages.filter(
          (message) => !isTaskConsoleSuggestionRecord(message) || suggestions.has(message.id)
        ),
        tasks
      ),
    [messages, suggestions, tasks]
  )
  const filteredEntries = useMemo(
    () =>
      entries.filter(
        ({ kind }) => filter === 'all' || (kind === 'chat' ? filter === 'chat' : filter === 'tasks')
      ),
    [entries, filter]
  )
  const showWorking = working && filter !== 'tasks'
  const visibleThinking = filter !== 'tasks' ? (thinking ?? null) : null

  useLayoutEffect(() => {
    const scroll = scrollRef.current
    if (visible && followLatest.current && scroll) {
      scroll.scrollTop = scroll.scrollHeight
    }
  }, [filteredEntries, visible, showWorking, visibleThinking])

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {visible &&
        filterHost &&
        createPortal(
          <ToggleGroup
            type="single"
            variant="segmented-pill"
            value={filter}
            onValueChange={(value) => {
              if (value === 'all' || value === 'chat' || value === 'tasks') {
                followLatest.current = true
                setFilter(value)
              }
            }}
            aria-label={t('settings.taskConsole.timeline.filter', 'Conversation filter')}
          >
            <ToggleGroupItem value="all">
              {t('settings.taskConsole.timeline.all', 'All')}
            </ToggleGroupItem>
            <ToggleGroupItem value="chat">
              {t('settings.taskConsole.timeline.chat', 'Master chat')}
            </ToggleGroupItem>
            <ToggleGroupItem value="tasks">
              {t('settings.taskConsole.timeline.tasks', 'Task activity')}
            </ToggleGroupItem>
          </ToggleGroup>,
          filterHost
        )}
      <div
        ref={scrollRef}
        onScroll={({ currentTarget }) => {
          followLatest.current =
            currentTarget.scrollHeight - currentTarget.scrollTop - currentTarget.clientHeight <= 32
        }}
        className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto px-4 py-4"
      >
        {filter === 'all' && filteredEntries.length === 0 && !showWorking ? (
          <div className="mx-auto mt-10 max-w-lg rounded-xl border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
            <p className="font-medium text-foreground">
              {t('settings.taskConsole.suggestionFeedReady', 'Multi-agent task console is ready')}
            </p>
            <ul className="mt-2 list-inside list-disc space-y-1">
              <li>
                {t(
                  'settings.taskConsole.suggestionFeedStart',
                  'Type {{command}} to dispatch a task and open its tab.',
                  {
                    command: `@claude ${t('settings.taskConsole.suggestionTaskDescription', 'Task description')}`
                  }
                )}
              </li>
              <li>
                {t(
                  'settings.taskConsole.suggestionFeedFollowup',
                  'Type {{command}} to follow up on an existing task. You can paste or drop images.',
                  {
                    command: `@claude0001 ${t('settings.taskConsole.suggestionFollowupExample', 'Additional requirements')}`
                  }
                )}
              </li>
              <li>
                {t(
                  'settings.taskConsole.suggestionFeedDefault',
                  'Messages without an @command go to the master ({{agent}}).',
                  { agent: group.masterAgent }
                )}
              </li>
            </ul>
          </div>
        ) : (
          <div
            className={
              wideMode
                ? 'mx-auto flex max-w-5xl flex-col gap-5'
                : 'mx-auto flex max-w-4xl flex-col gap-5'
            }
          >
            {filteredEntries.map(({ message: msg, task: linkedTask, kind }) => {
              const suggestion = suggestions.get(msg.id)
              if (suggestion) {
                return (
                  <TaskConsoleSuggestionCard
                    key={`${suggestion.id}:${suggestion.revision}`}
                    card={suggestion}
                    onDiscuss={
                      onDiscussSuggestion
                        ? (card) => {
                            followLatest.current = true
                            setFilter('all')
                            onDiscussSuggestion(card)
                          }
                        : undefined
                    }
                  />
                )
              }
              if (
                kind === 'dispatch' ||
                kind === 'followup' ||
                kind === 'routing' ||
                kind === 'verifier' ||
                kind === 'escalation' ||
                kind === 'mailbox'
              ) {
                return (
                  <TaskConsoleTimelineActivity
                    key={msg.id}
                    kind={kind}
                    message={msg}
                    task={linkedTask}
                    onPreview={onPreview}
                    onJump={onJump}
                  />
                )
              }
              const isUser = msg.senderKind === 'user'
              const senderProfile =
                msg.senderKind === 'master'
                  ? profiles.find((p) => p.handle === group.masterAgent)
                  : msg.senderKind === 'agent'
                    ? profiles.find((p) => p.id === linkedTask?.profileId)
                    : undefined
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col gap-1.5 ${isUser ? 'items-end' : 'items-start'}`}
                >
                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-chat-foreground-faint">
                    {senderProfile ? (
                      <TaskConsoleAgentAvatar avatar={senderProfile.avatar} className="size-4" />
                    ) : null}
                    <span className={!isUser ? 'font-medium text-foreground/80' : undefined}>
                      {isUser
                        ? msg.targetAlias === 'master'
                          ? t(
                              'settings.taskConsole.suggestionFeedToMaster',
                              'You → Master ({{agent}})',
                              { agent: group.masterAgent }
                            )
                          : t('settings.taskConsole.suggestionFeedToTask', 'You → @{{alias}}', {
                              alias: msg.targetAlias ?? 'master'
                            })
                        : msg.senderAlias === 'master'
                          ? t('settings.taskConsole.masterChat.sender', 'Master')
                          : msg.senderAlias}
                    </span>
                    <TaskConsoleMessageTime timestamp={msg.createdAt} />
                    {linkedTask ? (
                      <button
                        type="button"
                        onClick={() => onJump(linkedTask)}
                        className="inline-flex items-center gap-0.5 text-primary hover:underline"
                      >
                        {t('settings.taskConsole.suggestionFeedJump', 'Go to {{alias}}', {
                          alias: linkedTask.alias
                        })}
                        <ArrowUpRight className="size-3" />
                      </button>
                    ) : null}
                  </div>
                  {isUser ? (
                    <NativeChatUserBubble className="select-text">
                      <TaskConsoleMessageAttachments
                        attachments={msg.attachments}
                        className={msg.content ? 'mb-2' : ''}
                      />
                      {msg.content ? (
                        <div className="whitespace-pre-wrap wrap-anywhere leading-relaxed">
                          {msg.content}
                        </div>
                      ) : null}
                    </NativeChatUserBubble>
                  ) : msg.senderKind === 'system' ? (
                    <div className="max-w-full rounded-lg border border-border/70 bg-muted/40 px-3 py-2 text-xs whitespace-pre-wrap text-chat-foreground-faint">
                      {msg.content}
                      <TaskConsoleMessageAttachments attachments={msg.attachments} />
                    </div>
                  ) : (
                    <div className="w-full min-w-0 max-w-full select-text text-sm leading-relaxed text-chat-foreground">
                      <TaskConsoleRichMarkdown content={msg.content} className="text-sm" />
                      <TaskConsoleMessageAttachments attachments={msg.attachments} />
                    </div>
                  )}
                </div>
              )
            })}
            {visibleThinking ? (
              <TaskConsoleThinkingProcess
                process={visibleThinking}
                modelLabel={group.masterModel || group.masterAgent}
                agentLabel={group.masterAgent}
                onStop={stopMaster}
                stopping={stoppingMaster}
              />
            ) : showWorking ? (
              <TaskConsoleThinkingProcess
                modelLabel={group.masterModel || group.masterAgent}
                agentLabel={group.masterAgent}
                onStop={stopMaster}
                stopping={stoppingMaster}
                process={{
                  turnId: null,
                  working: true,
                  steps: [],
                  livePreview: '',
                  hasCommand: false,
                  hasEdit: false,
                  hasSearch: false,
                  hasTool: false
                }}
              />
            ) : null}
            {filteredEntries.length === 0 && !showWorking ? (
              <p className="mt-10 text-center text-xs text-muted-foreground">
                {filter === 'tasks'
                  ? t('settings.taskConsole.timeline.emptyTasks', 'No task activity yet.')
                  : t('settings.taskConsole.timeline.emptyChat', 'No master chat messages yet.')}
              </p>
            ) : null}
          </div>
        )}
      </div>
    </div>
  )
}
