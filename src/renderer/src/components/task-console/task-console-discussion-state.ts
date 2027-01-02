import type { TaskConsoleAttachment } from '../../../../shared/task-console/task-console-types'
import { createStructuredAgentSessionOperationId } from '../../../../shared/agent-session/lifecycle/operations/structured-agent-session-mutation'
import { createNonSecureContextUuid } from '../../../../shared/identifiers/non-secure-context-uuid'
import type { DiscussionAccessMode, DiscussionRoute } from './task-console-discussion-runtime'
import { discussionStateSchema } from './task-console-discussion-schema'
import type { DiscussionFork } from './task-console-discussion-fork'
import type { TaskConsoleDistillation } from './task-console-distill'

export type DiscussionEpoch = {
  id: string
  route: DiscussionRoute
  sessionId: string | null
  started?: boolean
}
export type DiscussionModelChoice = {
  profileId: string
  model?: string | null
  effort?: string | null
  accessMode?: DiscussionAccessMode
}
export type DiscussionDistillCard = {
  id: string
  question: string
  target: DiscussionRoute
  budget: number
  includeModelViews: boolean
  proposal: TaskConsoleDistillation | null
  state: 'preparing' | 'draft' | 'failed' | 'sending' | 'sent' | 'unknown'
  notice?: string
}

export type DiscussionSubmission = {
  key: string
  epochId: string
  question: string
  attachmentIds?: string[]
  referenceIds?: string[]
  state: 'sending' | 'accepted' | 'rejected' | 'unknown'
}

export type DiscussionTopic = {
  id: string
  title: string
  fork?: DiscussionFork
  draft: string
  attachments: TaskConsoleAttachment[]
  references: { id: string; label: string; text: string }[]
  selection: DiscussionModelChoice | null
  activeEpochId: string | null
  epochs: DiscussionEpoch[]
  pending: DiscussionSubmission | null
  displayQuestions: Record<string, string>
  card: DiscussionDistillCard | null
}

export type DiscussionState = {
  version: 1
  activeId: string | null
  distillProfileId: string | null
  topics: DiscussionTopic[]
}

export const EMPTY_DISCUSSION_STATE: DiscussionState = {
  version: 1,
  activeId: null,
  distillProfileId: null,
  topics: []
}

export function discussionOperationId(): string {
  return createStructuredAgentSessionOperationId(createNonSecureContextUuid)
}

export function newDiscussionTopic(title: string): DiscussionTopic {
  return {
    id: discussionOperationId(),
    title,
    draft: '',
    attachments: [],
    references: [],
    selection: null,
    activeEpochId: null,
    epochs: [],
    pending: null,
    displayQuestions: {},
    card: null
  }
}

export async function readDiscussionState(groupId: string): Promise<{
  revision: number
  state: DiscussionState
}> {
  const record = await window.api.taskConsole.getWorkflow({ groupId, kind: 'discussion' })
  if (!record) {
    return { revision: 0, state: EMPTY_DISCUSSION_STATE }
  }
  const parsed = discussionStateSchema.safeParse(record.value)
  if (!parsed.success) {
    throw new Error('无法读取讨论记录。为避免丢失数据，未覆盖现有记录。')
  }
  return { revision: record.revision, state: parsed.data }
}

export async function saveDiscussionState(
  groupId: string,
  expectedRevision: number,
  state: DiscussionState
): Promise<number> {
  const record = await window.api.taskConsole.saveWorkflow({
    groupId,
    kind: 'discussion',
    expectedRevision,
    value: state
  })
  return record.revision
}

export function updateDiscussionTopic(
  state: DiscussionState,
  id: string,
  update: (topic: DiscussionTopic) => DiscussionTopic
): DiscussionState {
  const topic = state.topics.find((item) => item.id === id)
  if (!topic) {
    throw new Error('讨论已经不存在。')
  }
  return { ...state, topics: state.topics.map((item) => (item.id === id ? update(item) : item)) }
}

export function changeDiscussionSelection(
  topic: DiscussionTopic,
  selection: DiscussionModelChoice,
  restoreEpochId?: string
): DiscussionTopic {
  const unchanged =
    topic.selection?.profileId === selection.profileId &&
    topic.selection.model === selection.model &&
    (topic.selection.effort ?? null) === (selection.effort ?? null) &&
    (topic.selection.accessMode ?? 'look-around') === (selection.accessMode ?? 'look-around')
  return {
    ...topic,
    ...(topic.fork && !unchanged ? { fork: { ...topic.fork, carryContext: false } } : {}),
    selection,
    activeEpochId: restoreEpochId ?? (unchanged ? topic.activeEpochId : null),
    draft:
      !unchanged && topic.card && topic.card.state !== 'sent' && !topic.draft
        ? `@distill ${topic.card.question}`
        : topic.draft,
    card: unchanged ? topic.card : null
  }
}

export function reserveDiscussionSubmission(
  topic: DiscussionTopic,
  expectedCardId: string | undefined,
  pending: DiscussionSubmission,
  epoch: DiscussionEpoch
): DiscussionTopic {
  if (topic.pending?.state === 'sending' || topic.pending?.state === 'unknown') {
    throw new Error('上次发送尚未确认，不会自动重发。')
  }
  if (expectedCardId && (topic.card?.id !== expectedCardId || topic.card.state !== 'draft')) {
    throw new Error('提炼卡片版本已变化，请检查后再发送。')
  }
  return {
    ...topic,
    pending,
    activeEpochId: epoch.id,
    epochs: topic.epochs.some(({ id }) => id === epoch.id)
      ? topic.epochs
      : [...topic.epochs, epoch],
    card: expectedCardId && topic.card ? { ...topic.card, state: 'sending' } : topic.card
  }
}

export function settleDiscussionSubmission(
  previous: DiscussionTopic,
  key: string,
  status: 'accepted' | 'rejected' | 'unknown',
  reason?: string
): DiscussionTopic {
  if (previous.pending?.key !== key) {
    return previous
  }
  const card =
    previous.card?.state === 'sending' || previous.card?.state === 'unknown'
      ? {
          ...previous.card,
          state:
            status === 'accepted'
              ? ('sent' as const)
              : status === 'rejected'
                ? ('draft' as const)
                : ('unknown' as const),
          notice: reason
        }
      : previous.card
  const accepted = status === 'accepted'
  const epochId = previous.pending.epochId
  const wasCard = previous.card?.state === 'sending' || previous.card?.state === 'unknown'
  return {
    ...previous,
    ...(accepted && !wasCard
      ? {
          draft: previous.draft.trim() === previous.pending.question ? '' : previous.draft,
          attachments: previous.attachments.filter(
            ({ id }) => !previous.pending?.attachmentIds?.includes(id)
          ),
          references: previous.references.filter(
            ({ id }) => !previous.pending?.referenceIds?.includes(id)
          )
        }
      : {}),
    epochs: accepted
      ? previous.epochs.map((segment) =>
          segment.id === epochId ? { ...segment, started: true } : segment
        )
      : previous.epochs,
    pending: { ...previous.pending, state: status },
    card
  }
}
