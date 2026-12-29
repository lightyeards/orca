import { useEffect, useMemo, useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { Button } from '@/components/ui/button'
import { NativeChatUserBubble } from '@/components/native-chat/messages/rows/NativeChatUserBubble'
import { TaskConsoleRichMarkdown } from './TaskConsoleRichMarkdown'
import { useStructuredAgentSessionReportedModel } from '@/components/native-chat/session/status/structured-agent-session-status-hooks'
import { useStructuredAgentSessionRead } from '@/components/native-chat/session/structured/read/use-structured-agent-session-read'
import { latestStructuredAgentSessionTurn } from '../../../../shared/agent-session/view/structured-agent-session-live-turn'
import { readAgentJournalTurnOutcome } from '../../../../shared/agent-session/lifecycle/records/agent-session-turn-record'
import { pendingStructuredSessionPrompts } from '../../../../shared/agent-session/view/structured-agent-session-message-projection'
import { agentSessionPromptQuestions } from '../../../../shared/agent-session/requests/prompts/agent-session-question-answer'
import {
  discussionJournalMessages,
  discussionJournalReceipt
} from './task-console-discussion-history'
import { LOCAL_RUNTIME_TARGET } from './task-console-session-runtime'
import { useTaskConsoleStore } from './task-console-store'
import { DiscussionMessageForkMenu } from './TaskConsoleDiscussionFork'
import { DiscussionToTaskButton } from './TaskConsoleDiscussionHandoff'
import { TaskConsoleThinkingProcess } from './TaskConsoleThinkingProcess'
import { extractTaskConsoleThinkingProcess } from './task-console-thinking-process'
import type { DiscussionTaskDraft } from './task-console-discussion-handoff'
import type { DiscussionSubmission } from './task-console-discussion-state'

export type DiscussionActiveRun = {
  sessionId: string
  turnId?: string
  modelLabel: string
  startedAt: number | undefined
  activityText: string | null
}

export function TaskConsoleDiscussionTranscript({
  sessionId,
  groupId,
  topicId,
  model,
  agent,
  visible,
  legacy,
  showDivider,
  displayQuestions,
  pending,
  onReceipt,
  onTransfer,
  onFork,
  onActiveRunChange
}: {
  sessionId: string
  groupId: string
  topicId: string
  model: string | null
  agent: string
  visible: boolean
  legacy?: boolean
  showDivider?: boolean
  displayQuestions: Record<string, string>
  pending?: DiscussionSubmission | null
  onReceipt?: (key: string, state: 'accepted' | 'rejected', reason?: string) => void
  onTransfer: (draft: DiscussionTaskDraft) => void
  onFork?: (messageId: string) => void
  onActiveRunChange?: (sessionId: string, run: DiscussionActiveRun | null) => void
}): React.JSX.Element {
  const t = useTranslate()
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const { state, readCurrent, loadingOlder, loadOlder } = useStructuredAgentSessionRead({
    sessionId,
    target: LOCAL_RUNTIME_TARGET,
    showsReplyText: true,
    isVisible: visible
  })
  const reportedModel = useStructuredAgentSessionReportedModel(sessionId, LOCAL_RUNTIME_TARGET)
  const modelLabel =
    reportedModel || model || t('settings.taskConsole.workspaceDefaultModel', 'Default model')
  const last = state.latestTurn ?? latestStructuredAgentSessionTurn(state.items)
  const working = state.working ?? last?.turn.state === 'running'
  const activeTurnId = last?.turn.turnId
  const pendingPrompts = useMemo(
    () =>
      legacy || !visible
        ? []
        : pendingStructuredSessionPrompts({
            journalItems: state.items,
            currentRequests: state.currentRequests,
            actionablePromptIds: state.actionablePromptIds
          }),
    [legacy, state.actionablePromptIds, state.currentRequests, state.items, visible]
  )
  const active = working || pendingPrompts.length > 0
  const turnStartedAt = last?.turn.startedAt
  const startedAt =
    typeof turnStartedAt === 'number' && Number.isFinite(turnStartedAt) && turnStartedAt > 0
      ? turnStartedAt
      : undefined
  const activityText =
    activeTurnId && state.activity?.turnId === activeTurnId && state.activity.text.trim()
      ? state.activity.text.trim()
      : null

  useEffect(
    () => () => {
      useTaskConsoleStore.getState().replaceSessionPrompts(sessionId, [])
    },
    [sessionId]
  )

  useEffect(() => {
    const store = useTaskConsoleStore.getState()
    if (legacy || !visible) {
      store.replaceSessionPrompts(sessionId, [])
      return
    }
    store.replaceSessionPrompts(
      sessionId,
      pendingPrompts.map(({ itemId, revision, body, observedAt }) => ({
        id: `${sessionId}:${itemId}`,
        groupId,
        sourceAlias: agent,
        sourceLabel: modelLabel,
        sessionId,
        itemId,
        revision,
        kind: body.kind,
        questions: body.kind === 'question' ? agentSessionPromptQuestions(body) : [],
        ...(body.kind === 'approval' ? { approval: body } : {}),
        createdAt: observedAt
      }))
    )
  }, [agent, groupId, legacy, modelLabel, pendingPrompts, sessionId, visible])

  useEffect(() => {
    if (!onActiveRunChange || legacy) {
      return
    }
    onActiveRunChange(
      sessionId,
      active ? { sessionId, turnId: activeTurnId, modelLabel, startedAt, activityText } : null
    )
    return () => onActiveRunChange(sessionId, null)
  }, [
    active,
    activeTurnId,
    activityText,
    legacy,
    modelLabel,
    onActiveRunChange,
    sessionId,
    startedAt
  ])

  const receipt =
    pending && (pending.state === 'unknown' || pending.state === 'sending')
      ? discussionJournalReceipt(state, pending.key)
      : undefined
  const receiptKey = pending?.key
  const receiptState = receipt?.status
  const receiptReason = receipt?.reason
  useEffect(() => {
    if (receiptKey && (receiptState === 'accepted' || receiptState === 'rejected')) {
      onReceipt?.(receiptKey, receiptState, receiptReason ?? undefined)
    }
  }, [onReceipt, receiptKey, receiptState, receiptReason])
  const messages = discussionJournalMessages(state.items, state.submissions, displayQuestions)
  const thinking = useMemo(
    () => extractTaskConsoleThinkingProcess(state.items, last, working, activityText),
    [activityText, last, state.items, working]
  )

  const lastMessage = messages.at(-1)
  const attachThinkingToLastAssistant = Boolean(
    !legacy && thinking && lastMessage?.role === 'assistant'
  )
  const copyMessage = (id: string, text: string): void => {
    void navigator.clipboard?.writeText(text).then(() => {
      setCopiedId(id)
      setTimeout(() => setCopiedId((current) => (current === id ? null : current)), 1500)
    })
  }

  return (
    <section className="space-y-5 py-3">
      {showDivider || legacy ? (
        <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
          <span className="h-px flex-1 bg-border/70" />
          <span>
            {agent} · {modelLabel}
            {legacy
              ? ` · ${t('settings.taskConsole.discussionReadOnlyHistory', 'Read-only history')}`
              : ''}
          </span>
          <span className="h-px flex-1 bg-border/70" />
        </div>
      ) : null}

      {!readCurrent ? (
        <p className="text-xs text-muted-foreground">
          {t('settings.taskConsole.flagshipLoadingSession', 'Loading session…')}
        </p>
      ) : null}
      {state.hasOlder ? (
        <div className="flex justify-center">
          <Button
            variant="ghost"
            size="sm"
            disabled={loadingOlder}
            onClick={() => void loadOlder()}
          >
            {t('settings.taskConsole.flagshipLoadEarlier', 'Load earlier discussion')}
          </Button>
        </div>
      ) : null}

      {messages.map(({ id, role, text, completed, shortened }, index) => {
        const isLastAssistant = attachThinkingToLastAssistant && index === messages.length - 1
        return role === 'user' ? (
          <div key={id} className="group flex flex-col items-end gap-1">
            <NativeChatUserBubble className="select-text">
              <p className="whitespace-pre-wrap wrap-anywhere leading-6">{text}</p>
            </NativeChatUserBubble>
            {shortened ? (
              <p className="text-[11px] text-muted-foreground">
                {t(
                  'settings.taskConsole.discussionPartialMessage',
                  'Part of this message is not shown.'
                )}
              </p>
            ) : null}
            {completed && !shortened && onFork ? (
              <div className="opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                <DiscussionMessageForkMenu onFork={() => onFork(id)} />
              </div>
            ) : null}
          </div>
        ) : (
          <article key={id} className="group space-y-2">
            {!(isLastAssistant && thinking?.working) ? (
              <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                <span className="font-medium text-foreground/80">{modelLabel}</span>
                <span>· {agent}</span>
              </div>
            ) : null}
            {isLastAssistant && thinking ? (
              <TaskConsoleThinkingProcess
                process={thinking}
                modelLabel={modelLabel}
                agentLabel={agent}
              />
            ) : null}
            <div className="w-full min-w-0 text-sm leading-6">
              <TaskConsoleRichMarkdown content={text} streaming={!completed} />
            </div>
            {shortened ? (
              <p className="text-xs text-muted-foreground">
                {t(
                  'settings.taskConsole.discussionPartialMessage',
                  'Part of this message is not shown.'
                )}
              </p>
            ) : null}
            {completed && !shortened ? (
              <div className="flex flex-wrap items-center gap-1 pt-0.5 text-muted-foreground">
                <Button
                  type="button"
                  variant="ghost-muted"
                  size="xs"
                  onClick={() => copyMessage(id, text)}
                >
                  {copiedId === id ? (
                    <Check className="size-3.5 text-status-success" />
                  ) : (
                    <Copy className="size-3.5" />
                  )}
                  {copiedId === id
                    ? t('settings.taskConsole.copied', 'Copied')
                    : t('settings.taskConsole.copy', 'Copy')}
                </Button>
                <DiscussionToTaskButton
                  groupId={groupId}
                  discussionId={topicId}
                  messageId={id}
                  content={text}
                  onTransfer={onTransfer}
                />
                {onFork ? <DiscussionMessageForkMenu onFork={() => onFork(id)} /> : null}
              </div>
            ) : null}
          </article>
        )
      })}

      {!legacy && thinking && !attachThinkingToLastAssistant ? (
        <TaskConsoleThinkingProcess process={thinking} modelLabel={modelLabel} agentLabel={agent} />
      ) : null}

      {!working && last && readAgentJournalTurnOutcome(last.turn) !== 'success' ? (
        <p role="status" className="text-xs text-destructive">
          {t(
            'settings.taskConsole.discussionDidNotFinish',
            'The last response did not finish. Check the session before trying again.'
          )}
        </p>
      ) : null}
    </section>
  )
}
