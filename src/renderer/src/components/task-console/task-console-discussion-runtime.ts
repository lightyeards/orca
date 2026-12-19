import { translate } from '@/i18n/i18n'
import { callStructuredAgentSession } from '@/runtime/native-chat/requests/structured-agent-session-call'
import { getStructuredAgentSessionStatusFeed } from '@/runtime/native-chat/status/structured-agent-session-status-feed'
import type {
  AgentSessionCancelResult,
  AgentSessionHistoryPage,
  AgentSessionMutationResult,
  AgentSessionSendResult
} from '../../../../shared/agent-session/agent-session-wire'
import {
  agentSessionSendBodyFingerprint,
  structuredAgentSessionMessageSendMutation,
  structuredAgentSessionSendBody
} from '../../../../shared/agent-session/requests/structured-agent-session-send-mutation'
import { isTaskConsoleDiscussionSessionId } from '../../../../shared/task-console/task-console-env-overrides'
import type {
  TaskConsoleAttachment,
  TaskConsoleGroup
} from '../../../../shared/task-console/task-console-types'
import { flagshipMaterialProblem } from './task-console-flagship'
import {
  createTaskConsoleSession,
  LOCAL_RUNTIME_TARGET,
  mutateTaskConsoleSession,
  readTaskConsoleHistory
} from './task-console-session-runtime'
import {
  changedDiscussionRoute,
  DEFAULT_DISCUSSION_ACCESS_MODE,
  discussionRouteMatches,
  readDiscussionSelection,
  resolveDiscussionRoute,
  type DiscussionRoute
} from './task-console-discussion-route'

export {
  DEFAULT_DISCUSSION_ACCESS_MODE,
  discussionRouteMatches,
  resolveDiscussionRoute,
  useDiscussionModelOptions,
  type DiscussionAccessMode,
  type DiscussionRoute
} from './task-console-discussion-route'

export async function createDiscussionSession(
  group: TaskConsoleGroup,
  route: DiscussionRoute,
  stableKey: string
): Promise<string> {
  const accessMode = route.accessMode ?? DEFAULT_DISCUSSION_ACCESS_MODE
  const current = await readDiscussionSelection(
    route.profileId,
    route.model,
    route.effort,
    accessMode
  )
  if (!discussionRouteMatches(current.route, route)) {
    throw changedDiscussionRoute()
  }
  const { sessionId } = await createTaskConsoleSession({
    worktreeId: group.workspaceId,
    agent: route.baseAgent,
    model: route.model,
    effort: route.effort ?? current.profile.effort,
    profile: current.profile,
    ...(accessMode === 'reply-only' || accessMode === 'look-around'
      ? { readOnlyMode: accessMode }
      : { permissionOverride: accessMode }),
    discussion: true,
    stableSessionKey: stableKey
  })
  return sessionId
}

function assertDiscussionSession(sessionId: string): void {
  if (!isTaskConsoleDiscussionSessionId(sessionId)) {
    throw new Error(
      translate(
        'settings.taskConsole.discussionSessionInvalid',
        'This session does not belong to the discussion workspace.'
      )
    )
  }
}

function lostDiscussionContext(): Error {
  return new Error(
    translate(
      'settings.taskConsole.discussionNativeContextUnavailable',
      'The previous model session is no longer available. Start a new model session or distill the relevant history.'
    )
  )
}

function resolveRouteForCheck(route: DiscussionRoute): Promise<DiscussionRoute> {
  return resolveDiscussionRoute(
    route.profileId,
    route.model,
    route.effort,
    route.accessMode ?? 'reply-only'
  )
}

export async function requireDiscussionContinuity(
  sessionId: string,
  route: DiscussionRoute
): Promise<void> {
  assertDiscussionSession(sessionId)
  if (!discussionRouteMatches(route, await resolveRouteForCheck(route))) {
    throw changedDiscussionRoute()
  }
  const feed = getStructuredAgentSessionStatusFeed(LOCAL_RUNTIME_TARGET)
  const report = await readLiveDiscussionReport(sessionId, feed)
  if (
    !report?.hostExecutionOwned ||
    report.hostExecutionPhase !== 'ready' ||
    report.agent !== route.baseAgent
  ) {
    throw lostDiscussionContext()
  }
}

async function readLiveDiscussionReport(
  sessionId: string,
  feed: ReturnType<typeof getStructuredAgentSessionStatusFeed>
) {
  if (feed.getSessionObservation(sessionId) === 'live') {
    return feed.getSnapshot().get(sessionId)
  }
  const release = feed.activate()
  try {
    await new Promise<void>((resolve) => {
      const settle = (): void => {
        clearTimeout(timer)
        unsubscribe()
        resolve()
      }
      const timer = setTimeout(settle, 1_000)
      const unsubscribe = feed.subscribeSession(sessionId, () => {
        if (feed.getSessionObservation(sessionId) === 'live') {
          settle()
        }
      })
      if (feed.getSessionObservation(sessionId) === 'live') {
        settle()
      }
    })
    return feed.getSessionObservation(sessionId) === 'live'
      ? feed.getSnapshot().get(sessionId)
      : undefined
  } finally {
    release()
  }
}

export type DiscussionSendReceipt = {
  state: 'accepted' | 'rejected' | 'unknown'
  reason?: string
}

export async function sendDiscussionTurn({
  sessionId,
  route,
  text,
  attachments = [],
  stableKey,
  continuation = false
}: {
  sessionId: string
  route: DiscussionRoute
  text: string
  attachments?: TaskConsoleAttachment[]
  stableKey: string
  continuation?: boolean
}): Promise<DiscussionSendReceipt> {
  let request: ReturnType<typeof structuredAgentSessionMessageSendMutation>
  try {
    assertDiscussionSession(sessionId)
    if (continuation) {
      await requireDiscussionContinuity(sessionId, route)
    } else if (!discussionRouteMatches(route, await resolveRouteForCheck(route))) {
      throw changedDiscussionRoute()
    }
    const safeText = text.trim().startsWith('/') ? `讨论内容：\n${text}` : text
    const problem = flagshipMaterialProblem(safeText, attachments)
    if (problem) {
      throw new Error(problem)
    }
    const body = structuredAgentSessionSendBody(
      safeText,
      attachments.map(({ localPath: path }) => ({ path, previewUri: '' }))
    )
    const page = await readTaskConsoleHistory(sessionId)
    if (!page.fence) {
      throw lostDiscussionContext()
    }
    const prior = page.submissions.find(({ clientMessageId }) => clientMessageId === stableKey)
    if (prior) {
      return {
        state:
          prior.dispatchState === 'pending' ||
          prior.payloadFingerprint !== agentSessionSendBodyFingerprint(sessionId, body)
            ? 'unknown'
            : prior.dispatchState,
        ...(prior.reason ? { reason: prior.reason } : {})
      }
    }
    if (
      page.working ||
      page.latestTurn?.turn.state === 'running' ||
      page.queuedMessages?.length ||
      page.submissions.some(
        ({ dispatchState }) => dispatchState === 'pending' || dispatchState === 'unknown'
      )
    ) {
      return {
        state: 'rejected',
        reason: translate(
          'settings.taskConsole.discussionPreviousTurnPending',
          'Wait for the previous message to settle before sending another.'
        )
      }
    }
    request = structuredAgentSessionMessageSendMutation({
      sessionId,
      expectedRuntimeFence: page.fence,
      clientOperationId: stableKey,
      body
    })
  } catch (error) {
    return { state: 'rejected', reason: error instanceof Error ? error.message : String(error) }
  }

  try {
    const result = await callStructuredAgentSession<
      AgentSessionMutationResult<AgentSessionSendResult>
    >(LOCAL_RUNTIME_TARGET, 'agentSession.send', request)
    if (!result.ok) {
      return {
        state: [
          'agent_session_operation_conflict',
          'agent_session_operation_unknown',
          'agent_session_operation_expired'
        ].includes(result.refusal.code)
          ? 'unknown'
          : 'rejected',
        reason: result.refusal.message
      }
    }
    if ('queued' in result.value) {
      const rejected = ['returned', 'withdrawn'].includes(result.value.queued.state)
      return { state: rejected ? 'rejected' : 'unknown' }
    }
    const { dispatchState, reason } = result.value.submission
    return {
      state: dispatchState === 'pending' ? 'unknown' : dispatchState,
      ...(reason ? { reason } : {})
    }
  } catch (error) {
    return { state: 'unknown', reason: error instanceof Error ? error.message : String(error) }
  }
}

export async function stopDiscussionTurn(sessionId: string, turnId?: string): Promise<void> {
  assertDiscussionSession(sessionId)
  const result = await mutateTaskConsoleSession<AgentSessionCancelResult>(
    sessionId,
    'agentSession.cancel',
    turnId ? { turnId } : {}
  )
  if (!result.cancelled) {
    throw new Error(
      translate(
        'settings.taskConsole.discussionStopUnconfirmed',
        'The model did not confirm that it stopped.'
      )
    )
  }
}

export async function readDiscussionHistory(sessionId: string): Promise<AgentSessionHistoryPage[]> {
  const tail = await readTaskConsoleHistory(sessionId)
  const pages = [tail]
  while (pages[0].hasOlder) {
    const before = pages[0]
    if (pages.length >= 64 || !before.window.oldest) {
      throw new Error(
        translate(
          'settings.taskConsole.discussionHistoryTooLong',
          'This discussion has too much history for one operation. Select a smaller portion to use.'
        )
      )
    }
    const page = await readTaskConsoleHistory(sessionId, before.window.nextCursor)
    if (
      page.epoch !== tail.epoch ||
      page.window.nextCursor.sequence >= before.window.nextCursor.sequence
    ) {
      throw new Error(
        translate(
          'settings.taskConsole.discussionHistoryChanged',
          'The discussion history changed while reading it. Try again.'
        )
      )
    }
    pages.unshift(page)
  }
  return pages
}
