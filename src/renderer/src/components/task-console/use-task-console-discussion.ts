import { useEffect, useRef, useState } from 'react'
import type { TaskConsoleGroup } from '../../../../shared/task-console/task-console-types'
import { discussionJournalReceipt } from './task-console-discussion-history'
import {
  assertDiscussionPreparationCurrent,
  prepareDiscussionDistillation
} from './task-console-discussion-distillation'
import {
  createDiscussionSession,
  discussionRouteMatches,
  resolveDiscussionRoute,
  sendDiscussionTurn
} from './task-console-discussion-runtime'
import {
  changeDiscussionSelection,
  discussionOperationId,
  newDiscussionTopic,
  reserveDiscussionSubmission,
  settleDiscussionSubmission,
  updateDiscussionTopic,
  type DiscussionDistillCard,
  type DiscussionEpoch,
  type DiscussionModelChoice,
  type DiscussionTopic
} from './task-console-discussion-state'
import { parseTaskConsoleDistill } from './task-console-distill'
import { buildDiscussionEnvelope } from './task-console-discussion-envelope'
import { readTaskConsoleHistory } from './task-console-session-runtime'
import { useTaskConsoleDiscussionState } from './use-task-console-discussion-state'

export type DiscussionController = ReturnType<typeof useTaskConsoleDiscussion>

export function useTaskConsoleDiscussion(
  group: TaskConsoleGroup,
  defaultProfileId?: string | null
) {
  const persistence = useTaskConsoleDiscussionState(group.id)
  const { stage, flush, state } = persistence
  const [error, setError] = useState('')
  const [busy, setBusy] = useState<'distill' | 'send' | 'checking' | null>(null)
  const locking = useRef(false)
  const abort = useRef<AbortController | null>(null)
  useEffect(() => () => abort.current?.abort(), [])

  const topic = state?.topics.find(({ id }) => id === state.activeId)
  const selection = topic?.selection ?? (defaultProfileId ? { profileId: defaultProfileId } : null)
  const epoch = topic?.epochs.find(({ id }) => id === topic.activeEpochId)

  function edit(id: string, make: (topic: DiscussionTopic) => DiscussionTopic): void {
    stage((current) => updateDiscussionTopic(current, id, make))
  }

  function run(kind: NonNullable<typeof busy>, action: () => Promise<void>): void {
    if (locking.current) {
      return
    }
    locking.current = true
    setError('')
    setBusy(kind)
    void action()
      .catch((reason: unknown) => {
        setError(reason instanceof Error ? reason.message : String(reason))
      })
      .finally(() => {
        locking.current = false
        setBusy(null)
      })
  }

  function changeModel(next: DiscussionModelChoice, restoreEpochId?: string): void {
    if (locking.current || !topic) {
      return
    }
    edit(topic.id, (previous) => changeDiscussionSelection(previous, next, restoreEpochId))
  }

  function openNew(title: string, opening?: { text: string; id: string; label: string }): void {
    const next = newDiscussionTopic(title)
    if (opening) {
      next.references = [opening]
    }
    stage((current) => ({ ...current, activeId: next.id, topics: [...current.topics, next] }))
  }

  const resolveSelectedRoute = (choice: DiscussionModelChoice) =>
    resolveDiscussionRoute(choice.profileId, choice.model, choice.effort, choice.accessMode)

  function prepare(question: string, budget: number, includeModelViews: boolean): void {
    if (!question.trim() || !topic || !selection) {
      return
    }
    run('distill', async () => {
      const controller = new AbortController()
      abort.current = controller
      const route = await resolveSelectedRoute(selection)
      controller.signal.throwIfAborted()
      const card: DiscussionDistillCard = {
        id: discussionOperationId(),
        question,
        target: route,
        budget,
        includeModelViews,
        proposal: null,
        state: 'preparing'
      }
      edit(topic.id, (previous) => ({
        ...previous,
        draft: parseTaskConsoleDistill(previous.draft) ? '' : previous.draft,
        card
      }))
      try {
        await flush()
        const proposal = await prepareDiscussionDistillation(
          group,
          topic,
          card,
          state?.distillProfileId ?? undefined,
          controller.signal
        )
        if (!controller.signal.aborted) {
          edit(topic.id, (previous) =>
            previous.card?.id === card.id
              ? { ...previous, card: { ...card, proposal, state: 'draft' } }
              : previous
          )
        }
      } catch (reason) {
        if (!controller.signal.aborted) {
          edit(topic.id, (previous) =>
            previous.card?.id === card.id
              ? { ...previous, card: { ...card, state: 'failed', notice: String(reason) } }
              : previous
          )
        }
      }
      abort.current = null
      await flush()
    })
  }

  function cancelCard(): void {
    if (!topic || busy === 'send') {
      return
    }
    abort.current?.abort()
    edit(topic.id, (previous) => ({ ...previous, card: null }))
  }

  function settle(
    id: string,
    key: string,
    status: 'accepted' | 'rejected' | 'unknown',
    reason?: string
  ) {
    edit(id, (previous) => settleDiscussionSubmission(previous, key, status, reason))
  }

  function observeDelivery(
    id: string,
    key: string,
    status: 'accepted' | 'rejected',
    reason?: string
  ): void {
    if (
      locking.current ||
      topic?.id !== id ||
      topic.pending?.key !== key ||
      !['sending', 'unknown'].includes(topic.pending.state)
    ) {
      return
    }
    run('checking', async () => {
      settle(id, key, status, reason)
      if (reason) {
        setError(reason)
      }
      await flush()
    })
  }

  function checkDelivery(): void {
    const pending = topic?.pending
    if (!topic || !pending) {
      return
    }
    run('checking', async () => {
      const active = topic.epochs.find(({ id }) => id === pending.epochId)
      // Session ID is checkpointed before any message send.
      if (!active?.sessionId) {
        settle(topic.id, pending.key, 'rejected', '发送尚未开始，可以重试。')
      } else {
        const page = await readTaskConsoleHistory(active.sessionId)
        const receipt = discussionJournalReceipt(page, pending.key)
        settle(topic.id, pending.key, receipt?.status ?? 'unknown', receipt?.reason)
      }
      await flush()
    })
  }

  function submit(cardMode?: 'with-context' | 'question-only'): void {
    if (!topic || !selection) {
      return
    }
    const card = cardMode ? topic.card : null
    if (
      cardMode &&
      (!card || card.state === 'sent' || card.state === 'sending' || card.state === 'unknown')
    ) {
      return
    }
    if (cardMode === 'with-context' && (card?.state !== 'draft' || !card.proposal)) {
      return
    }
    if (!card && !topic.draft.trim() && !topic.attachments.length && !topic.references.length) {
      return
    }
    run('send', async () => {
      const route = await resolveSelectedRoute(selection)
      if (card && !discussionRouteMatches(card.target, route)) {
        throw new Error('目标供应商配置已变化。请重新提炼并确认。')
      }
      if (card && cardMode === 'with-context') {
        await assertDiscussionPreparationCurrent(card, state?.distillProfileId)
      }
      if (!card && epoch && !discussionRouteMatches(epoch.route, route)) {
        throw new Error('模型或供应商配置已变化。请选择新的独立会话后发送。')
      }
      const segment: DiscussionEpoch =
        card || !epoch ? { id: discussionOperationId(), route, sessionId: null } : epoch
      const { question, text, attachments } = buildDiscussionEnvelope(topic, cardMode, card, route)
      const key = discussionOperationId()
      const readyCard = card ? { ...card, state: 'draft' as const } : null
      edit(topic.id, (previous) => {
        if ((card && previous.card !== card) || previous.fork !== topic.fork) {
          throw new Error('发送材料已改变。请检查后再发送。')
        }
        const prepared = readyCard ? { ...previous, card: readyCard } : previous
        const reserved = reserveDiscussionSubmission(
          prepared,
          card?.id,
          {
            key,
            epochId: segment.id,
            question,
            attachmentIds: attachments.map(({ id }) => id),
            referenceIds: card ? [] : topic.references.map(({ id }) => id),
            state: 'sending'
          },
          segment
        )
        return {
          ...reserved,
          displayQuestions:
            text === question
              ? reserved.displayQuestions
              : { ...reserved.displayQuestions, [key]: question || '[附件或引用材料]' }
        }
      })
      await flush()
      let sessionId: string
      try {
        sessionId = segment.sessionId ?? (await createDiscussionSession(group, route, segment.id))
        if (!segment.sessionId) {
          edit(topic.id, (previous) => ({
            ...previous,
            epochs: previous.epochs.map((item) =>
              item.id === segment.id ? { ...item, sessionId } : item
            )
          }))
          await flush()
        }
      } catch (reason) {
        settle(topic.id, key, 'rejected', String(reason))
        await flush()
        throw reason
      }
      const receipt = await sendDiscussionTurn({
        sessionId,
        route,
        text,
        attachments,
        stableKey: key,
        continuation: segment.started === true
      }).catch((reason: unknown) => ({ state: 'unknown' as const, reason: String(reason) }))
      settle(topic.id, key, receipt.state, receipt.reason)
      if (receipt.reason) {
        setError(receipt.reason)
      }
      await flush()
    })
  }

  return {
    ...persistence,
    topic,
    selection,
    epoch,
    busy,
    error,
    setError,
    edit,
    run,
    changeModel,
    openNew,
    prepare,
    cancelCard,
    checkDelivery,
    observeDelivery,
    submit
  }
}
