import type { TaskConsoleGroup } from '../../../../shared/task-console/task-console-types'
import { discussionSources } from './task-console-discussion-history'
import {
  discussionRouteMatches,
  readDiscussionHistory,
  resolveDiscussionRoute
} from './task-console-discussion-runtime'
import type { DiscussionDistillCard, DiscussionTopic } from './task-console-discussion-state'
import { generateTaskConsoleDistillation } from './task-console-distill'

export async function prepareDiscussionDistillation(
  group: TaskConsoleGroup,
  topic: DiscussionTopic,
  card: DiscussionDistillCard,
  profileId: string | undefined,
  signal: AbortSignal
) {
  const messages: ReturnType<typeof discussionSources> = (topic.fork?.messages ?? []).map(
    (message) => ({ ...message, completed: true, shortened: false, observedAt: 0 })
  )
  for (const segment of topic.epochs) {
    signal.throwIfAborted()
    if (segment.sessionId) {
      const pages = await readDiscussionHistory(segment.sessionId)
      messages.push(...discussionSources(segment.sessionId, pages, topic.displayQuestions))
    }
  }
  if (messages.some(({ shortened }) => shortened)) {
    throw new Error('历史中有被截断的消息。为避免遗漏重要内容，请选取原文后重新提炼。')
  }
  signal.throwIfAborted()
  return generateTaskConsoleDistillation({
    group,
    profileId,
    target: card.target,
    question: card.question,
    messages,
    budget: card.budget,
    includeModelViews: card.includeModelViews,
    signal
  })
}

export async function assertDiscussionPreparationCurrent(
  card: DiscussionDistillCard,
  configuredProfileId?: string | null
): Promise<void> {
  const earlier = card.proposal?.prepRoute
  if (!earlier) {
    return
  }
  const currentProfileId =
    configuredProfileId ?? (await window.api.taskConsole.getRoutingConfig()).balancedProfileId
  if (
    currentProfileId !== earlier.profileId ||
    !discussionRouteMatches(earlier, await resolveDiscussionRoute(earlier.profileId))
  ) {
    throw new Error('提炼预设或供应商已变化。请重新提炼并确认。')
  }
}
