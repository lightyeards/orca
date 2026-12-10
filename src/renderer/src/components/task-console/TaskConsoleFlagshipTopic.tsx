import { useLayoutEffect, useRef, useState } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { translate } from '@/i18n/i18n'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { useStructuredAgentSessionRead } from '@/components/native-chat/session/structured/read/use-structured-agent-session-read'
import type {
  AgentJournalRenderItem,
  AgentJournalTurnLifecycle
} from '../../../../shared/agent-session/journal/agent-session-journal-types'
import {
  readAgentJournalTurn,
  readAgentJournalTurnOutcome
} from '../../../../shared/agent-session/lifecycle/records/agent-session-turn-record'
import { latestStructuredAgentSessionTurn } from '../../../../shared/agent-session/view/structured-agent-session-live-turn'
import { isRootAgentJournalItem } from '../../../../shared/agent-session/journal/agent-session-journal-producer'
import { rootAssistantProse } from '../../../../shared/agent-session/requests/structured-agent-session-latest-request'
import type { TaskConsoleAttachment } from '../../../../shared/task-console/task-console-types'
import {
  agentSessionSendSubmission,
  type AgentSessionLatestTurn
} from '../../../../shared/agent-session/agent-session-wire'
import { LOCAL_RUNTIME_TARGET, sendTaskConsoleTurn } from './task-console-session-runtime'
import {
  buildFlagshipFollowup,
  flagshipDisplayText,
  flagshipMaterialProblem,
  FLAGSHIP_MAX_INPUT,
  quoteFlagshipConclusion,
  type FlagshipTopic
} from './task-console-flagship'

export async function sendFlagshipTurn(
  topic: FlagshipTopic,
  text: string,
  attachments: TaskConsoleAttachment[],
  stableSendKey?: string
): Promise<'submitted' | 'unconfirmed'> {
  const problem = flagshipMaterialProblem(text, attachments)
  if (problem) {
    throw new Error(problem)
  }
  const result = await sendTaskConsoleTurn({
    sessionId: topic.sessionId,
    text,
    attachments,
    stableSendKey
  })
  const submission = agentSessionSendSubmission(result)
  if (submission?.dispatchState === 'rejected') {
    throw new Error(
      submission.reason ||
        translate('settings.taskConsole.flagshipSendRejected', 'The message was rejected.')
    )
  }
  if ('queued' in result && ['returned', 'withdrawn'].includes(result.queued.state)) {
    throw new Error(
      translate('settings.taskConsole.flagshipQueueFailed', 'This message could not stay queued.')
    )
  }
  return submission?.dispatchState === 'unknown' ? 'unconfirmed' : 'submitted'
}

function flagshipReplies(
  items: readonly AgentJournalRenderItem[],
  latestTurn: AgentSessionLatestTurn | null
) {
  const turns = new Map<string, AgentJournalTurnLifecycle>()
  for (const item of items) {
    const turn = isRootAgentJournalItem(item) ? readAgentJournalTurn(item.body) : null
    if (turn) {
      turns.set(item.itemId, turn)
    }
  }
  if (latestTurn) {
    turns.set(latestTurn.itemId, latestTurn.turn)
  }
  let precedingTurn: AgentJournalTurnLifecycle | undefined
  return items.flatMap((item) => {
    const { body } = item
    precedingTurn = turns.get(item.itemId) ?? precedingTurn
    if (!isRootAgentJournalItem(item) || body.kind !== 'message') {
      return []
    }
    const text =
      body.role === 'assistant'
        ? rootAssistantProse(item)
        : body.role === 'user'
          ? body.blocks.flatMap((block) => (block.type === 'text' ? [block.text] : [])).join('\n')
          : ''
    const turn =
      item.turnScope?.kind === 'turn'
        ? turns.get(item.turnScope.turnItemId)
        : item.turnScope === undefined
          ? precedingTurn
          : undefined
    const finished = Boolean(
      turn && turn.state !== 'running' && readAgentJournalTurnOutcome(turn) === 'success'
    )
    return text.trim()
      ? [{ id: item.itemId, role: body.role, text: flagshipDisplayText(body.role, text), finished }]
      : []
  })
}

export function TaskConsoleFlagshipTopic({
  topic,
  onUseConclusion,
  onPrepareFirstTurn
}: {
  topic: FlagshipTopic
  onUseConclusion: (text: string, mode: 'master' | 'plan') => void
  onPrepareFirstTurn: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const { state, readCurrent, loadingOlder, loadOlder } = useStructuredAgentSessionRead({
    sessionId: topic.sessionId,
    target: LOCAL_RUNTIME_TARGET,
    showsReplyText: true
  })
  const [question, setQuestion] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const inFlight = useRef(false)
  const transcriptRef = useRef<HTMLDivElement>(null)
  const followTail = useRef(true)
  const latestTurn = state.latestTurn ?? latestStructuredAgentSessionTurn(state.items)
  const replies = flagshipReplies(state.items, latestTurn)
  const working = state.working ?? latestTurn?.turn.state === 'running'
  const failed =
    latestTurn && !working && readAgentJournalTurnOutcome(latestTurn.turn) !== 'success'
  const userSpoke = replies.some((reply) => reply.role === 'user')
  useLayoutEffect(() => {
    const pane = transcriptRef.current
    if (pane && followTail.current) {
      pane.scrollTop = pane.scrollHeight
    }
  }, [state.items, working])

  return (
    <>
      <div
        ref={transcriptRef}
        onScroll={({ currentTarget: pane }) => {
          followTail.current = pane.scrollHeight - pane.scrollTop - pane.clientHeight <= 48
        }}
        className="scrollbar-sleek min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3"
      >
        {state.hasOlder ? (
          <Button
            variant="ghost"
            size="sm"
            disabled={loadingOlder}
            onClick={() => void loadOlder()}
          >
            {loadingOlder
              ? t('settings.taskConsole.flagshipLoading', 'Loading…')
              : t('settings.taskConsole.flagshipLoadEarlier', 'Load earlier discussion')}
          </Button>
        ) : null}
        {!readCurrent ? (
          <p className="text-xs text-muted-foreground">
            {t('settings.taskConsole.flagshipLoadingSession', 'Loading session…')}
          </p>
        ) : null}
        {readCurrent && !userSpoke ? (
          <div className="space-y-1.5">
            <p className="text-xs text-muted-foreground">
              {t(
                'settings.taskConsole.flagshipNoSentQuestion',
                'No questions have been sent in this session.'
              )}
            </p>
            <Button variant="outline" size="sm" onClick={onPrepareFirstTurn}>
              {t('settings.taskConsole.flagshipPrepareFirstMaterials', 'Prepare opening materials')}
            </Button>
          </div>
        ) : null}
        {replies.map((reply) => (
          <article key={reply.id} className="space-y-1.5 rounded-md border border-border p-3">
            <p className="text-xs text-muted-foreground">
              {reply.role === 'user'
                ? t('settings.taskConsole.flagshipYou', 'You')
                : t('settings.taskConsole.flagshipModel', 'Flagship model')}
            </p>
            <p className="whitespace-pre-wrap wrap-anywhere text-sm">{reply.text}</p>
            {reply.role === 'assistant' && reply.finished && readCurrent ? (
              <div className="flex flex-wrap gap-1">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    onUseConclusion(quoteFlagshipConclusion(topic.title, reply.text), 'master')
                  }
                >
                  {t('settings.taskConsole.flagshipQuoteToMain', 'Quote in main chat')}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    onUseConclusion(quoteFlagshipConclusion(topic.title, reply.text), 'plan')
                  }
                >
                  {t('settings.taskConsole.flagshipUseForPlan', 'Use as plan input')}
                </Button>
              </div>
            ) : null}
          </article>
        ))}
        {working ? (
          <p className="text-xs text-muted-foreground">
            {t('settings.taskConsole.flagshipThinking', 'Flagship model is responding…')}
          </p>
        ) : null}
        {!working && failed ? (
          <p role="status" className="text-sm text-destructive">
            {t(
              'settings.taskConsole.flagshipTurnFailed',
              'The previous turn did not complete successfully. You can ask another question.'
            )}
          </p>
        ) : null}
      </div>
      <form
        className="space-y-2 border-t border-border p-3"
        onSubmit={(event) => {
          event.preventDefault()
          if (inFlight.current || !readCurrent || !userSpoke || working || !question.trim()) {
            return
          }
          inFlight.current = true
          setSending(true)
          setError('')
          followTail.current = true
          const text = question.trim()
          const safeQuestion = text.startsWith('/') ? `讨论内容：\n${text}` : text
          const transcript = replies.filter(({ role, finished }) => role === 'user' || finished)
          void sendFlagshipTurn(topic, buildFlagshipFollowup(safeQuestion, transcript), [])
            .then((receipt) => {
              setQuestion('')
              if (receipt === 'unconfirmed') {
                setError(
                  t(
                    'settings.taskConsole.flagshipUnconfirmed',
                    'Delivery is unconfirmed. Check the session history before resending.'
                  )
                )
              }
            })
            .catch((reason: unknown) =>
              setError(reason instanceof Error ? reason.message : String(reason))
            )
            .finally(() => {
              inFlight.current = false
              setSending(false)
            })
        }}
      >
        <Textarea
          aria-label={t('settings.taskConsole.flagshipFollowupTo', 'Follow up on “{{title}}”', {
            title: topic.title
          })}
          placeholder={t('settings.taskConsole.flagshipFollowupTo', 'Follow up on “{{title}}”', {
            title: topic.title
          })}
          maxLength={FLAGSHIP_MAX_INPUT}
          disabled={sending || !userSpoke}
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
        />
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
        <div className="flex justify-end">
          <Button
            type="submit"
            size="sm"
            disabled={!readCurrent || !userSpoke || sending || working || !question.trim()}
          >
            {sending
              ? t('settings.taskConsole.flagshipSending', 'Sending…')
              : t('settings.taskConsole.flagshipContinue', 'Continue discussion')}
          </Button>
        </div>
      </form>
    </>
  )
}
