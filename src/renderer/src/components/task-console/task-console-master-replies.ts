import type { AgentSessionLatestTurn } from '../../../../shared/agent-session/agent-session-wire'
import { readAgentSessionFailureFact } from '../../../../shared/agent-session/failures/agent-session-failure'
import { agentSessionFailureSentence } from '../../../../shared/agent-session/failures/agent-session-failure-words'
import { isRootAgentJournalItem } from '../../../../shared/agent-session/journal/agent-session-journal-producer'
import type {
  AgentJournalRenderItem,
  AgentJournalTurnLifecycle
} from '../../../../shared/agent-session/journal/agent-session-journal-types'
import {
  readAgentJournalTurn,
  readAgentJournalTurnOutcome
} from '../../../../shared/agent-session/lifecycle/records/agent-session-turn-record'
import { rootAssistantProse } from '../../../../shared/agent-session/requests/structured-agent-session-latest-request'
import { agentTurnVerdict } from '../../../../shared/agent-status/lifecycle/agent-turn-outcome'
import type { TaskConsoleMessage } from '../../../../shared/task-console/task-console-types'
import { sayAgentSessionFailureTranslated } from '@/lib/agent-session/failure-text/agent-session-failure-words-text'
import { translate } from '@/i18n/i18n'
import type { TaskConsoleThinkingProcess } from './task-console-thinking-process'

export type TaskConsoleMasterActivity = {
  sessionId: string
  replies: TaskConsoleMessage[]
  working: boolean
  thinking?: TaskConsoleThinkingProcess | null
}

export function projectTaskConsoleMasterReplies(
  items: readonly AgentJournalRenderItem[],
  latestTurn: AgentSessionLatestTurn | null,
  savedIds: ReadonlySet<string>,
  groupId: string,
  sessionId: string
): { message: TaskConsoleMessage; settled: boolean; itemId: string }[] {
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

  const replies: ReturnType<typeof projectTaskConsoleMasterReplies> = []
  const add = (
    itemId: string,
    createdAt: number,
    content: string,
    settled: boolean,
    senderKind: 'master' | 'system'
  ): void => {
    const id = JSON.stringify([groupId, sessionId, itemId])
    if (content && !savedIds.has(id)) {
      replies.push({
        itemId,
        settled,
        message: {
          id,
          groupId,
          senderKind,
          senderAlias: 'master',
          targetAlias: null,
          content,
          attachments: [],
          taskId: null,
          createdAt
        }
      })
    }
  }

  let precedingTurn: AgentJournalTurnLifecycle | undefined
  for (const item of items) {
    const { itemId, body, turnScope, observedAt } = item
    if (turns.has(itemId)) {
      precedingTurn = turns.get(itemId)
    }
    if (isRootAgentJournalItem(item) && body.kind === 'status') {
      if (!body.liveRetryShown && body.tone === 'error') {
        const failure = readAgentSessionFailureFact(body.failure)
        const summary =
          (failure
            ? agentSessionFailureSentence(failure, 'row', {}, sayAgentSessionFailureTranslated)
            : '') || body.text.trim()
        const detail = failure?.detail?.text?.trim()
        add(itemId, observedAt, [summary, detail].filter(Boolean).join('\n'), true, 'system')
      }
      continue
    }
    if (body.kind !== 'message' || body.role !== 'assistant') {
      continue
    }
    const turn =
      turnScope?.kind === 'turn'
        ? turns.get(turnScope.turnItemId)
        : turnScope === undefined
          ? precedingTurn
          : undefined
    // ACP can end a turn without ever stamping its individual assistant messages.
    const settled =
      body.completedAt !== undefined || (turn !== undefined && turn.state !== 'running')
    add(itemId, observedAt, rootAssistantProse(item).trim(), settled, 'master')
  }

  if (latestTurn) {
    const { turn, itemId, observedAt } = latestTurn
    const verdict = agentTurnVerdict({
      state: turn.state,
      outcome: readAgentJournalTurnOutcome(turn)
    })
    if (
      verdict === 'failure' ||
      verdict === 'interruption' ||
      verdict === 'cancellation' ||
      verdict === 'unconfirmed'
    ) {
      const notice =
        verdict === 'failure'
          ? translate(
              'settings.taskConsole.masterChat.failed',
              'The master agent could not complete this reply.'
            )
          : verdict === 'unconfirmed'
            ? translate(
                'settings.taskConsole.masterChat.unconfirmed',
                'The master agent’s reply could not be confirmed.'
              )
            : translate(
                'settings.taskConsole.masterChat.interrupted',
                'The master agent’s reply was interrupted.'
              )
      add(`outcome:${itemId}`, turn.completedAt ?? observedAt, notice, true, 'system')
    }
  }
  return replies
}
