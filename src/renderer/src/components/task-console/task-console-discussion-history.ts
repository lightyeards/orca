import type { AgentSessionHistoryPage } from '../../../../shared/agent-session/agent-session-wire'
import { agentJournalSubmissionKey } from '../../../../shared/agent-session/journal/agent-session-journal-item-key'
import { isRootAgentJournalItem } from '../../../../shared/agent-session/journal/agent-session-journal-producer'
import type {
  AgentJournalRenderItem,
  AgentJournalSubmission
} from '../../../../shared/agent-session/journal/agent-session-journal-types'
import {
  readAgentJournalTurn,
  readAgentJournalTurnOutcome
} from '../../../../shared/agent-session/lifecycle/records/agent-session-turn-record'
import { rootAssistantProse } from '../../../../shared/agent-session/requests/structured-agent-session-latest-request'
import { flagshipDisplayText } from './task-console-flagship'

export function discussionJournalMessages(
  items: readonly AgentJournalRenderItem[],
  submissions: readonly AgentJournalSubmission[],
  displayQuestions: Record<string, string>
): {
  id: string
  role: 'user' | 'assistant'
  text: string
  completed: boolean
  shortened: boolean
  observedAt: number
}[] {
  const questionByJournalId = new Map<string, string>()
  for (const [key, question] of Object.entries(displayQuestions)) {
    questionByJournalId.set(agentJournalSubmissionKey(key), question)
  }
  for (const submission of submissions) {
    const question = displayQuestions[submission.clientMessageId]
    if (question !== undefined && submission.providerItemId) {
      questionByJournalId.set(submission.providerItemId, question)
    }
  }
  const finished = new Set(
    items
      .filter(({ body }) => {
        const turn = readAgentJournalTurn(body)
        return turn && turn.state !== 'running' && readAgentJournalTurnOutcome(turn) === 'success'
      })
      .map(({ itemId }) => itemId)
  )
  return items.flatMap((item) => {
    const { body, itemId, turnScope } = item
    if (
      !isRootAgentJournalItem(item) ||
      body.kind !== 'message' ||
      (body.role !== 'user' && body.role !== 'assistant')
    ) {
      return []
    }
    const original = questionByJournalId.get(itemId)
    const text =
      body.role === 'assistant'
        ? rootAssistantProse(item)
        : (original ??
          flagshipDisplayText(
            body.role,
            body.blocks.flatMap((block) => (block.type === 'text' ? [block.text] : [])).join('\n')
          ))
    return text.trim()
      ? [
          {
            id: itemId,
            observedAt: item.observedAt,
            role: body.role,
            text,
            completed:
              body.role === 'user' ||
              body.completedAt !== undefined ||
              (turnScope?.kind === 'turn' && finished.has(turnScope.turnItemId)),
            shortened: original === undefined && item.shortened === true
          }
        ]
      : []
  })
}

export function discussionSources(
  sessionId: string,
  pages: readonly AgentSessionHistoryPage[],
  displayQuestions: Record<string, string>
) {
  const items = new Map(
    pages.flatMap((page) => page.items.map((item) => [item.itemId, item] as const))
  )
  return discussionJournalMessages(
    [...items.values()].sort(
      (a, b) => a.sequence - b.sequence || (a.sequenceIndex ?? 0) - (b.sequenceIndex ?? 0)
    ),
    pages.flatMap((page) => page.submissions),
    displayQuestions
  )
    .filter(({ completed }) => completed)
    .map((message) => ({
      ...message,
      id: `${sessionId}:${message.id}`
    }))
}

export function discussionJournalReceipt(
  history: Pick<AgentSessionHistoryPage, 'submissions' | 'queuedMessages'>,
  key: string
): { status: 'accepted' | 'rejected'; reason?: string } | undefined {
  const submission = history.submissions.find(({ clientMessageId }) => clientMessageId === key)
  if (submission?.dispatchState === 'accepted' || submission?.dispatchState === 'rejected') {
    return { status: submission.dispatchState, reason: submission.reason ?? undefined }
  }
  const queued = history.queuedMessages?.find(({ messageId }) => messageId === key)
  if (queued?.state === 'returned') {
    return { status: 'rejected' }
  }
  return undefined
}
