import { useEffect } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { Button } from '@/components/ui/button'
import { NativeChatMarkdown } from '@/components/native-chat/markdown/NativeChatMarkdown'
import { useStructuredAgentSessionReportedModel } from '@/components/native-chat/session/status/structured-agent-session-status-hooks'
import { useStructuredAgentSessionRead } from '@/components/native-chat/session/structured/read/use-structured-agent-session-read'
import { latestStructuredAgentSessionTurn } from '../../../../shared/agent-session/view/structured-agent-session-live-turn'
import { readAgentJournalTurnOutcome } from '../../../../shared/agent-session/lifecycle/records/agent-session-turn-record'
import {
  discussionJournalMessages,
  discussionJournalReceipt
} from './task-console-discussion-history'
import { LOCAL_RUNTIME_TARGET } from './task-console-session-runtime'
import { stopDiscussionTurn } from './task-console-discussion-runtime'
import { DiscussionMessageForkMenu } from './TaskConsoleDiscussionFork'
import { DiscussionToTaskButton } from './TaskConsoleDiscussionHandoff'
import type { DiscussionTaskDraft } from './task-console-discussion-handoff'
import type { DiscussionSubmission } from './task-console-discussion-state'

export function TaskConsoleDiscussionTranscript({
  sessionId,
  groupId,
  topicId,
  model,
  agent,
  visible,
  legacy,
  displayQuestions,
  pending,
  onReceipt,
  onTransfer,
  onFork,
  onError
}: {
  sessionId: string
  groupId: string
  topicId: string
  model: string | null
  agent: string
  visible: boolean
  legacy?: boolean
  displayQuestions: Record<string, string>
  pending?: DiscussionSubmission | null
  onReceipt?: (key: string, state: 'accepted' | 'rejected', reason?: string) => void
  onTransfer: (draft: DiscussionTaskDraft) => void
  onFork?: (messageId: string) => void
  onError: (message: string) => void
}): React.JSX.Element {
  const t = useTranslate()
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

  return (
    <section className="space-y-2 border-b border-border py-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <p>
          {agent} · {modelLabel}
        </p>
        {legacy ? (
          <p>
            {t(
              'settings.taskConsole.discussionReadOnlyHistory',
              'Previous flagship history (read-only)'
            )}
          </p>
        ) : working ? (
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              void stopDiscussionTurn(sessionId, last?.turn.turnId).catch((reason: unknown) =>
                onError(String(reason))
              )
            }}
          >
            {t('settings.taskConsole.discussionStop', 'Stop generating')}
          </Button>
        ) : null}
      </div>
      {!readCurrent ? (
        <p className="text-xs text-muted-foreground">
          {t('settings.taskConsole.flagshipLoadingSession', 'Loading session…')}
        </p>
      ) : null}
      {state.hasOlder ? (
        <Button variant="ghost" size="sm" disabled={loadingOlder} onClick={() => void loadOlder()}>
          {t('settings.taskConsole.flagshipLoadEarlier', 'Load earlier discussion')}
        </Button>
      ) : null}
      {messages.map(({ id, role, text, completed, shortened }) => (
        <article key={id} className="space-y-1.5 rounded-md border border-border p-3">
          <p className="text-xs text-muted-foreground">
            {role === 'user'
              ? t('settings.taskConsole.flagshipYou', 'You')
              : `${agent} · ${
                  model || t('settings.taskConsole.workspaceDefaultModel', 'Default model')
                }`}
          </p>
          {role === 'assistant' ? (
            <NativeChatMarkdown content={text} renderImages={false} streaming={!completed} />
          ) : (
            <p className="whitespace-pre-wrap wrap-anywhere text-sm">{text}</p>
          )}
          {shortened ? (
            <p className="text-xs text-muted-foreground">
              {t(
                'settings.taskConsole.discussionPartialMessage',
                'Part of this message is not shown.'
              )}
            </p>
          ) : null}
          {completed && !shortened && (onFork || role === 'assistant') ? (
            <div className="flex items-center gap-1">
              {role === 'assistant' ? (
                <DiscussionToTaskButton
                  groupId={groupId}
                  discussionId={topicId}
                  messageId={id}
                  content={text}
                  onTransfer={onTransfer}
                />
              ) : null}
              {onFork ? <DiscussionMessageForkMenu onFork={() => onFork(id)} /> : null}
            </div>
          ) : null}
        </article>
      ))}
      {working ? (
        <p role="status" className="text-xs text-muted-foreground">
          {t('settings.taskConsole.discussionResponding', 'Model is responding…')}
        </p>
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
