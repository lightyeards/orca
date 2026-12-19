import { describe, expect, it } from 'vitest'
import {
  isTaskConsoleDiscussionSessionId,
  isTaskConsoleInspectSessionId,
  isTaskConsoleReviewSessionId
} from '../../../../shared/task-console/task-console-env-overrides'
import { discussionStateSchema } from './task-console-discussion-schema'
import { buildDiscussionEnvelope } from './task-console-discussion-envelope'
import {
  matchesDiscussionSessionOperation,
  taskConsoleSessionIdForOperation
} from './task-console-session-operation'
import {
  changeDiscussionSelection,
  newDiscussionTopic,
  reserveDiscussionSubmission,
  settleDiscussionSubmission,
  type DiscussionDistillCard,
  type DiscussionEpoch
} from './task-console-discussion-state'

const route = { profileId: 'premium', baseAgent: 'codex', model: 'flagship', revision: 'first' }
const epoch: DiscussionEpoch = { id: 'epoch', route, sessionId: null }
const proposal = {
  context: 'Explicitly approved fact',
  modelViews: 'Unverified assessment',
  sourceIds: ['old-message-id'],
  processedSourceIds: ['old-message-id'],
  originalTokens: 800,
  distilledTokens: 10,
  budgetWarning: false,
  profileId: 'economy',
  model: 'fast',
  harness: 'dsh',
  usedModel: true,
  sourceWarning: '',
  redacted: false
}
const card: DiscussionDistillCard = {
  id: 'edited-card',
  question: 'Which workspace owns the task?',
  target: route,
  includeModelViews: false,
  budget: 300,
  proposal,
  state: 'draft'
}
const pending = {
  key: 'send-once',
  epochId: epoch.id,
  question: card.question,
  state: 'sending' as const
}

describe('task console discussion send boundary', () => {
  it('keeps task evidence, low-tier conclusions and source IDs out of a confirmed target payload', () => {
    const topic = {
      ...newDiscussionTopic('Discussion'),
      draft: 'Unrelated unsent draft',
      references: [{ id: 'task-1', label: 'task', text: 'Other task evidence' }],
      card
    }
    const preview = buildDiscussionEnvelope(topic, 'with-context', card)
    expect(preview.text).toContain('Explicitly approved fact')
    expect(preview.text).toContain(card.question)
    expect(preview.text).not.toMatch(
      /Unrelated|Unverified assessment|Other task evidence|old-message-id/
    )
    expect(preview.attachments).toEqual([])
    expect(buildDiscussionEnvelope(topic, 'question-only', card).text).toBe(card.question)
    expect(() => buildDiscussionEnvelope(topic, 'with-context', { ...card, budget: 1 })).toThrow()
  })

  it('does not consume stale or already reserved confirmations, including after persistence', () => {
    const topic = { ...newDiscussionTopic('Discussion'), card }
    expect(() => reserveDiscussionSubmission(topic, 'obsolete-card', pending, epoch)).toThrow()
    const reserved = reserveDiscussionSubmission(topic, card.id, pending, epoch)
    const recovered = discussionStateSchema.parse(
      JSON.parse(
        JSON.stringify({
          version: 1,
          activeId: reserved.id,
          distillProfileId: null,
          topics: [reserved]
        })
      )
    ).topics[0]
    const uncertain = settleDiscussionSubmission(recovered, pending.key, 'unknown')
    expect(() => reserveDiscussionSubmission(uncertain, card.id, pending, epoch)).toThrow()
    const accepted = settleDiscussionSubmission(uncertain, pending.key, 'accepted')
    expect(accepted.card?.state).toBe('sent')
    expect(accepted.epochs[0].started).toBe(true)
    expect(() => reserveDiscussionSubmission(accepted, card.id, pending, epoch)).toThrow()
  })

  it('does not automatically resume an old native session on switching back', () => {
    const topic = {
      ...newDiscussionTopic('Discussion'),
      epochs: [epoch],
      activeEpochId: epoch.id,
      selection: { profileId: route.profileId, model: route.model },
      card
    }
    const switched = changeDiscussionSelection(topic, { profileId: 'economy' })
    expect(switched.activeEpochId).toBeNull()
    expect(switched.draft).toBe(`@distill ${card.question}`)
    const back = changeDiscussionSelection(switched, topic.selection)
    expect(back.activeEpochId).toBeNull()
    expect(changeDiscussionSelection(back, topic.selection, epoch.id).activeEpochId).toBe(epoch.id)
  })

  it('tags look-around, reply-only, and chat discussion sessions with distinct host guard prefixes', () => {
    const key = '1780000000123-00000001000240038004000000000009'
    const inspectId = taskConsoleSessionIdForOperation(key, true, false, true, 'look-around')
    const replyOnlyId = taskConsoleSessionIdForOperation(key, false, true, true, 'reply-only')
    const chatId = taskConsoleSessionIdForOperation(key, true, false, true, 'chat')
    expect(isTaskConsoleInspectSessionId(inspectId)).toBe(true)
    expect(isTaskConsoleReviewSessionId(inspectId)).toBe(false)
    expect(isTaskConsoleDiscussionSessionId(inspectId)).toBe(true)
    expect(matchesDiscussionSessionOperation(inspectId, key)).toBe(true)

    expect(isTaskConsoleReviewSessionId(replyOnlyId)).toBe(true)
    expect(isTaskConsoleDiscussionSessionId(replyOnlyId)).toBe(true)
    expect(matchesDiscussionSessionOperation(replyOnlyId, key)).toBe(true)

    expect(isTaskConsoleInspectSessionId(chatId)).toBe(false)
    expect(isTaskConsoleReviewSessionId(chatId)).toBe(false)
    expect(isTaskConsoleDiscussionSessionId(chatId)).toBe(true)
    expect(matchesDiscussionSessionOperation(chatId, key)).toBe(true)
  })
})
