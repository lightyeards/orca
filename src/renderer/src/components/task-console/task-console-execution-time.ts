import { create } from 'zustand'
import type { AgentSessionLatestTurn } from '../../../../shared/agent-session/agent-session-wire'
import { isRootAgentJournalItem } from '../../../../shared/agent-session/journal/agent-session-journal-producer'
import type {
  AgentJournalRenderItem,
  AgentJournalTurnLifecycle
} from '../../../../shared/agent-session/journal/agent-session-journal-types'
import { readAgentJournalTurn } from '../../../../shared/agent-session/lifecycle/records/agent-session-turn-record'
import { completedStructuredAgentTurnMilliseconds } from '../../../../shared/agent-session/view/structured-agent-session-turn-timing'

export const useTaskConsoleRunningStarts = create<Record<string, number>>(() => ({}))

export function setTaskConsoleRunningStart(sessionId: string, startedAt?: number): void {
  useTaskConsoleRunningStarts.setState((starts) => {
    if (starts[sessionId] === startedAt) {
      return starts
    }
    const next = { ...starts }
    if (startedAt === undefined) {
      delete next[sessionId]
    } else {
      next[sessionId] = startedAt
    }
    return next
  }, true)
}

export function taskConsoleSettledTurnUpdates(
  sessionId: string,
  items: readonly AgentJournalRenderItem[],
  latestTurn: AgentSessionLatestTurn | null | undefined,
  saved: Readonly<Record<string, number>> | undefined
): Record<string, number> {
  const updates: Record<string, number> = {}
  const observe = (turn: AgentJournalTurnLifecycle | null): void => {
    if (!turn) {
      return
    }
    const duration = completedStructuredAgentTurnMilliseconds(turn)
    const key = JSON.stringify([sessionId, turn.turnId])
    if (duration !== null && saved?.[key] !== duration) {
      updates[key] = duration
    }
  }
  for (const item of items) {
    if (isRootAgentJournalItem(item) && item.itemId !== latestTurn?.itemId) {
      observe(readAgentJournalTurn(item.body))
    }
  }
  observe(latestTurn?.turn ?? null)
  return updates
}
