import { translate } from '@/i18n/i18n'
import { redactSecretLike } from '../../../../shared/crash-reporting/crash-report-redaction'
import { discussionSources } from './task-console-discussion-history'
import { discussionRouteMatches } from './task-console-discussion-route'
import { readDiscussionHistory } from './task-console-discussion-runtime'
import type { DiscussionRoute } from './task-console-discussion-route'
import type { DiscussionTopic } from './task-console-discussion-state'

export type DiscussionForkMessage = Pick<
  ReturnType<typeof discussionSources>[number],
  'id' | 'role' | 'text'
> & { sameSession: boolean }

export type DiscussionFork = {
  sourceTitle: string
  sourceTopicId: string
  anchorId: string
  route: DiscussionRoute
  messages: DiscussionForkMessage[]
  carryContext: boolean
}

type SegmentHistory = {
  id: string
  route: DiscussionRoute
  messages: ReturnType<typeof discussionSources>
}

export function buildDiscussionFork(
  source: Pick<DiscussionTopic, 'id' | 'title' | 'fork'>,
  segments: readonly SegmentHistory[],
  segmentId: string,
  anchorId: string
): DiscussionFork {
  const index = segments.findIndex(({ id }) => id === segmentId)
  const segment = segments[index]
  const offset = segment?.messages.findIndex(({ id }) => id === anchorId) ?? -1
  if (!segment || offset < 0) {
    throw new Error(
      translate(
        'settings.taskConsole.discussionForkMissing',
        'This message is no longer available to branch from.'
      )
    )
  }
  const anchor = segment.messages[offset]
  const earlier = segments
    .slice(0, index)
    .flatMap(({ messages }) => messages.filter(({ observedAt }) => observedAt <= anchor.observedAt))
  const sameSession = segment.messages.slice(0, offset + 1)
  if ([...earlier, ...sameSession].some(({ shortened }) => shortened)) {
    throw new Error(
      translate(
        'settings.taskConsole.discussionForkPartial',
        'Some original text is unavailable. Try branching from an earlier message.'
      )
    )
  }
  const messages = [
    ...(source.fork?.messages ?? []).map((message) => ({ ...message, sameSession: false })),
    ...earlier.map(({ id, role, text }) => ({ id, role, text, sameSession: false })),
    ...sameSession.map(({ id, role, text }) => ({ id, role, text, sameSession: true }))
  ]
  if (new TextEncoder().encode(JSON.stringify(messages)).length > 128_000) {
    throw new Error(
      translate(
        'settings.taskConsole.discussionForkTooLong',
        'This branch prefix is too large. Branch from an earlier message, or distill the relevant history first.'
      )
    )
  }
  return {
    sourceTitle: source.title,
    sourceTopicId: source.id,
    anchorId,
    route: segment.route,
    messages,
    carryContext: true
  }
}

export function forkCopiedDiscussionHistory(
  source: Pick<DiscussionTopic, 'id' | 'title' | 'fork'>,
  anchorId: string
): DiscussionFork {
  const { fork } = source
  const index = fork?.messages.findIndex(({ id }) => id === anchorId) ?? -1
  if (!fork || index < 0) {
    return buildDiscussionFork(source, [], '', anchorId)
  }
  return {
    ...fork,
    sourceTopicId: source.id,
    sourceTitle: source.title,
    anchorId,
    messages: fork.messages.slice(0, index + 1),
    carryContext: fork.messages[index].sameSession
  }
}

export async function readDiscussionFork(
  topic: DiscussionTopic,
  segmentId: string,
  messageId: string
): Promise<DiscussionFork> {
  const end = topic.epochs.findIndex(({ id }) => id === segmentId)
  const anchorSession = topic.epochs[end]?.sessionId
  if (!anchorSession) {
    return buildDiscussionFork(topic, [], segmentId, messageId)
  }
  const segments: SegmentHistory[] = []
  for (const { id, route, sessionId } of topic.epochs.slice(0, end + 1)) {
    if (sessionId) {
      const pages = await readDiscussionHistory(sessionId)
      segments.push({
        id,
        route,
        messages: discussionSources(sessionId, pages, topic.displayQuestions)
      })
    }
  }
  return buildDiscussionFork(topic, segments, segmentId, `${anchorSession}:${messageId}`)
}

export function discussionForkPreview(
  topic: DiscussionTopic
): { count: number; text: string } | null {
  const { fork, epochs } = topic
  if (!fork?.carryContext || epochs.some(({ started }) => started)) {
    return null
  }
  const carried = fork.messages.filter(({ sameSession }) => sameSession)
  if (!carried.length) {
    return null
  }
  return {
    count: carried.length,
    text: carried.map(({ role, text }) => `[${role}]\n${redactSecretLike(text)}`).join('\n\n')
  }
}

export function discussionForkContext(topic: DiscussionTopic, route?: DiscussionRoute): string {
  if (!topic.fork || !route || !discussionRouteMatches(topic.fork.route, route)) {
    return ''
  }
  return discussionForkPreview(topic)?.text ?? ''
}
