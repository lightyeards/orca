import { resolveDiscussionRoute, type DiscussionRoute } from './task-console-discussion-route'
import { callStructuredAgentSession } from '@/runtime/native-chat/requests/structured-agent-session-call'
import { closeStructuredAgentSession } from '@/runtime/native-chat/requests/structured-agent-session-close'
import { agentSessionSendSubmission } from '../../../../shared/agent-session/agent-session-wire'
import { readAgentJournalTurnOutcome } from '../../../../shared/agent-session/lifecycle/records/agent-session-turn-record'
import type { AgentSessionOptionsResult } from '../../../../shared/agent-session/options/protocol/agent-session-options-result'
import { currentStructuredAgentSessionAnswer } from '../../../../shared/agent-session/requests/structured-agent-session-current-answer'
import { latestStructuredAgentSessionTurn } from '../../../../shared/agent-session/view/structured-agent-session-live-turn'
import type {
  TaskConsoleAgentProfile,
  TaskConsoleGroup
} from '../../../../shared/task-console/task-console-types'
import {
  estimateTaskConsoleTokens,
  prepareDistillSources,
  type DistillModelOutput,
  type TaskConsoleDistillSource
} from './task-console-distill-materials'
import { buildDistillRequest, parseTaskConsoleDistillOutput } from './task-console-distill-protocol'
import {
  createTaskConsoleSession,
  LOCAL_RUNTIME_TARGET,
  readTaskConsoleHistory,
  sendTaskConsoleTurn
} from './task-console-session-runtime'

export {
  buildTaskConsoleDistilledPrompt,
  estimateTaskConsoleTokens,
  parseTaskConsoleDistill,
  TASK_CONSOLE_DISTILL_DEFAULT_BUDGET,
  TASK_CONSOLE_DISTILL_MAX_BUDGET,
  type TaskConsoleDistillSource
} from './task-console-distill-materials'

export type TaskConsoleDistillation = {
  context: string
  modelViews: string
  sourceIds: string[]
  processedSourceIds: string[]
  originalTokens: number
  distilledTokens: number
  budgetWarning: boolean
  profileId: string
  prepRoute?: DiscussionRoute
  model: string
  harness: string
  usedModel: boolean
  sourceWarning: string
  redacted: boolean
}

const DISTILL_DEADLINE_MS = 180_000
const modelTimedOut = () => new Error('Distillation timed out. The target model was not called.')

const modelExpired = () =>
  new Error('The distillation preset changed or is no longer available. Review settings and retry.')

function waitForDistillationPoll(signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason)
      return
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', abort)
      resolve()
    }, 750)
    function abort(): void {
      clearTimeout(timer)
      reject(signal?.reason)
    }
    signal?.addEventListener('abort', abort, { once: true })
  })
}

type DistillSourceIndex = ReadonlyMap<string, TaskConsoleDistillSource['role']>

async function runDistillationModel(
  group: TaskConsoleGroup,
  expected: TaskConsoleAgentProfile,
  text: string,
  sources: DistillSourceIndex,
  deadline: number,
  signal?: AbortSignal
): Promise<{ output: DistillModelOutput; model: string }> {
  signal?.throwIfAborted()
  if (Date.now() >= deadline) {
    throw modelTimedOut()
  }
  const profile = (await window.api.taskConsole.listPlanProfiles()).find(
    ({ id }) => id === expected.id
  )
  if (
    !profile ||
    profile.updatedAt !== expected.updatedAt ||
    profile.defaultModel !== expected.defaultModel ||
    profile.baseAgent !== expected.baseAgent ||
    profile.planRouteRevision !== expected.planRouteRevision
  ) {
    throw modelExpired()
  }
  signal?.throwIfAborted()
  const { sessionId } = await createTaskConsoleSession({
    worktreeId: group.workspaceId,
    agent: profile.baseAgent,
    model: profile.defaultModel,
    effort: profile.effort,
    profile,
    replyOnly: true
  })
  try {
    signal?.throwIfAborted()
    const result = await sendTaskConsoleTurn({
      sessionId,
      agent: profile.baseAgent,
      model: profile.defaultModel,
      attachments: [],
      text
    })
    const submission = agentSessionSendSubmission(result)
    if (submission?.dispatchState === 'rejected') {
      throw new Error('The distillation model rejected the request. Check the selected preset.')
    }
    if ('queued' in result && ['returned', 'withdrawn'].includes(result.queued.state)) {
      throw new Error('The distillation request left the queue before running.')
    }
    while (Date.now() < deadline) {
      signal?.throwIfAborted()
      const page = await readTaskConsoleHistory(sessionId)
      const turn = page.latestTurn ?? latestStructuredAgentSessionTurn(page.items)
      if (turn && turn.turn.state !== 'running') {
        if (readAgentJournalTurnOutcome(turn.turn) !== 'success') {
          throw new Error('The distillation model did not finish successfully.')
        }
        const output = parseTaskConsoleDistillOutput(
          currentStructuredAgentSessionAnswer(page.items, [], undefined, false, page.fence),
          sources
        )
        const options = await callStructuredAgentSession<AgentSessionOptionsResult>(
          LOCAL_RUNTIME_TARGET,
          'agentSession.options',
          { sessionId }
        ).catch(() => undefined)
        const current = options?.current
        return {
          output,
          model:
            current?.fallbackModel ||
            current?.reportedModel ||
            current?.model ||
            profile.defaultModel ||
            'Provider default (unreported)'
        }
      }
      await waitForDistillationPoll(signal)
    }
    throw modelTimedOut()
  } finally {
    await closeStructuredAgentSession(LOCAL_RUNTIME_TARGET, sessionId).catch(() => {})
  }
}

export async function generateTaskConsoleDistillation(input: {
  group: TaskConsoleGroup
  profileId?: string | null
  target?: DiscussionRoute
  question: string
  messages: readonly TaskConsoleDistillSource[]
  budget: number
  includeModelViews: boolean
  signal?: AbortSignal
}): Promise<TaskConsoleDistillation> {
  const { group, budget, includeModelViews, signal } = input
  const prepared = prepareDistillSources(input)
  signal?.throwIfAborted()
  const api = window.api.taskConsole
  const routing = input.profileId ? null : await api.getRoutingConfig()
  const profiles = await api.listPlanProfiles()
  const profile = profiles.find(({ id }) => id === (input.profileId || routing?.balancedProfileId))
  if (!profile) {
    throw new Error('Select an available distillation or balanced preset in Task Console settings.')
  }
  const usedModel = prepared.batches.length > 0
  const prepRoute = usedModel ? await resolveDiscussionRoute(profile.id) : undefined
  const target = input.target
  const targetPreset = profiles.find(({ id }) => id === target?.profileId)
  if (
    !input.profileId &&
    prepRoute &&
    target &&
    (target.profileId === prepRoute.profileId ||
      (target.baseAgent === prepRoute.baseAgent &&
        target.model === prepRoute.model &&
        targetPreset?.planRouteRevision === profile.planRouteRevision))
  ) {
    throw new Error(
      'The default preparation preset matches the target model. Choose a different preparation preset or explicitly select it.'
    )
  }
  const flagship = profiles.find(({ id }) => id === routing?.flagshipProfileId)
  if (
    usedModel &&
    flagship &&
    (flagship.id === profile.id ||
      (flagship.baseAgent === profile.baseAgent &&
        flagship.defaultModel === profile.defaultModel &&
        flagship.planRouteRevision === profile.planRouteRevision))
  ) {
    throw new Error(
      'The default preparation preset may use the flagship model. Choose a lower-cost preset, or select this preparation preset explicitly.'
    )
  }
  const deadline = Date.now() + DISTILL_DEADLINE_MS
  const usedModels = new Set<string>()
  const summaries: DistillModelOutput[] = []
  const run = async (
    request: Parameters<typeof buildDistillRequest>[0],
    sourceIndex: DistillSourceIndex
  ): Promise<DistillModelOutput> => {
    const prompt = buildDistillRequest(request)
    if (estimateTaskConsoleTokens(prompt) > 16_000) {
      throw new Error(
        'The combined review material exceeds the preparation limit. Narrow the source range and retry.'
      )
    }
    const step = await runDistillationModel(group, profile, prompt, sourceIndex, deadline, signal)
    usedModels.add(step.model)
    return step.output
  }
  const sharedRequest = { question: prepared.question, includeModelViews }
  for (const batch of prepared.batches) {
    summaries.push(
      await run(
        {
          ...sharedRequest,
          batch,
          budget: prepared.batches.length === 1 ? budget : Math.min(budget, 800)
        },
        new Map(batch.map(({ id, role }) => [id, role]))
      )
    )
  }
  let result = summaries[0] ?? {
    context: '',
    modelViews: '',
    evidenceIds: [],
    opinionIds: [],
    budgetWarning: false
  }
  if (summaries.length > 1 && summaries.some(({ context, modelViews }) => context || modelViews)) {
    const reductionSources = new Map<string, TaskConsoleDistillSource['role']>()
    for (const { evidenceIds, opinionIds } of summaries) {
      evidenceIds.forEach((id) => reductionSources.set(id, 'user'))
      opinionIds.forEach((id) => reductionSources.set(id, 'assistant'))
    }
    result = await run({ ...sharedRequest, budget, summaries }, reductionSources)
  }
  signal?.throwIfAborted()
  const distilledTokens = estimateTaskConsoleTokens(
    [result.context, result.modelViews].filter(Boolean).join('\n')
  )
  const cited = new Set(
    [...result.evidenceIds, ...result.opinionIds].flatMap((id) => prepared.sources.get(id) ?? [])
  )
  return {
    context: result.context,
    modelViews: result.modelViews,
    sourceIds: prepared.processedSourceIds.filter((id) => cited.has(id)),
    processedSourceIds: prepared.processedSourceIds,
    originalTokens: prepared.originalTokens,
    distilledTokens,
    budgetWarning:
      distilledTokens > budget ||
      result.budgetWarning ||
      summaries.some((summary) => summary.budgetWarning),
    profileId: profile.id,
    prepRoute,
    model: [...usedModels].join(' / ') || profile.defaultModel || 'Provider default',
    harness: profile.baseAgent,
    usedModel,
    sourceWarning: prepared.sourceWarning,
    redacted: prepared.redacted
  }
}
