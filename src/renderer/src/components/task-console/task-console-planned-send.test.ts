import { describe, expect, it } from 'vitest'
import { agentJournalSubmissionKey } from '../../../../shared/agent-session/journal/agent-session-journal-item-key'
import type { AgentJournalSubmission } from '../../../../shared/agent-session/journal/agent-session-journal-types'
import {
  decideTaskConsolePlannedSend,
  taskConsoleWorkOperationKey
} from './task-console-planned-send'

const task = { id: 'tct_plan_snapshot', groupId: 'tcg_0001', createdAt: 1_790_000_000_000 }
const first = taskConsoleWorkOperationKey(task, 'send:1')
const second = taskConsoleWorkOperationKey(task, 'send:2')
const empty = { hasOlder: false, submissions: [], latestTurn: null }
const submission = (
  dispatchState: AgentJournalSubmission['dispatchState']
): AgentJournalSubmission => ({
  clientMessageId: first,
  fence: 1,
  payloadFingerprint: 'fingerprint',
  dispatchState,
  providerItemId: null,
  reason: null,
  submittedAt: 1_790_000_000_001,
  resolvedAt: 1_790_000_000_002
})

describe('planned send recovery', () => {
  it('reuses an untouched operation and never replays an accepted or unknown launch', () => {
    expect(decideTaskConsolePlannedSend(empty, task, 2)).toEqual({ kind: 'send', key: first })
    const accepted = { ...empty, submissions: [submission('accepted')] }
    expect(decideTaskConsolePlannedSend(accepted, task, 1)).toEqual({ kind: 'already-sent' })
    expect(() => decideTaskConsolePlannedSend(accepted, task, 2)).toThrow(/不会自动重发/)
    expect(() =>
      decideTaskConsolePlannedSend({ ...empty, submissions: [submission('unknown')] }, task, 2)
    ).toThrow(/不会自动重发/)
  })

  it('allocates a different operation only for the failed turn belonging to that plan', () => {
    const latestTurn = {
      itemId: 'turn-row',
      observedAt: 1_790_000_000_010,
      turn: {
        kind: 'turn' as const,
        turnId: 'turn-row',
        state: 'completed' as const,
        outcome: 'failure' as const,
        userItemId: agentJournalSubmissionKey(first)
      }
    }
    const settled = { ...empty, submissions: [submission('accepted')], latestTurn }
    expect(decideTaskConsolePlannedSend(settled, task, 2)).toEqual({ kind: 'send', key: second })
    expect(() =>
      decideTaskConsolePlannedSend(
        {
          ...settled,
          latestTurn: { ...latestTurn, turn: { ...latestTurn.turn, userItemId: 'other' } }
        },
        task,
        2
      )
    ).toThrow(/不会自动重发/)
  })
})

it('retries a rejected suggestion but never repeats an accepted or unknown suggestion', () => {
  const suggestion = { retryAcceptedFailure: false }
  expect(
    decideTaskConsolePlannedSend(
      { ...empty, submissions: [submission('rejected')] },
      task,
      2,
      suggestion
    )
  ).toEqual({ kind: 'send', key: second })
  expect(
    decideTaskConsolePlannedSend(
      { ...empty, submissions: [submission('accepted')] },
      task,
      2,
      suggestion
    )
  ).toEqual({ kind: 'already-sent' })
  expect(() =>
    decideTaskConsolePlannedSend(
      { ...empty, submissions: [submission('unknown')] },
      task,
      2,
      suggestion
    )
  ).toThrow(/不会自动重发/)
})
