import { closeStructuredAgentSession } from '@/runtime/native-chat/requests/structured-agent-session-close'
import { agentSessionSendSubmission } from '../../../../shared/agent-session/agent-session-wire'
import { readAgentJournalTurnOutcome } from '../../../../shared/agent-session/lifecycle/records/agent-session-turn-record'
import { currentStructuredAgentSessionAnswer } from '../../../../shared/agent-session/requests/structured-agent-session-current-answer'
import { latestStructuredAgentSessionTurn } from '../../../../shared/agent-session/view/structured-agent-session-live-turn'
import type { AgentSessionPromptResponse } from '../../../../shared/agent-session/requests/prompts/agent-session-question-answer'
import { createNonSecureContextUuid } from '../../../../shared/identifiers/non-secure-context-uuid'
import {
  buildDecisionDistillPrompt,
  mergeTaskConsoleDecisionItems,
  parseDistilledDecisionsOutput,
  parseTaskConsoleDecisionLedger,
  type TaskConsoleDecisionCategory,
  type TaskConsoleDecisionItem,
  type TaskConsoleDecisionLedger
} from '../../../../shared/task-console/task-console-decisions'
import { resolveProfileQuotaTier } from '../../../../shared/task-console/task-console-quota'
import type {
  TaskConsoleAgentProfile,
  TaskConsoleGroupDetail,
  TaskConsolePendingPrompt,
  TaskConsoleTask
} from '../../../../shared/task-console/task-console-types'
import {
  createTaskConsoleSession,
  LOCAL_RUNTIME_TARGET,
  readTaskConsoleHistory,
  resolveProfileByHandle,
  sendTaskConsoleTurn
} from './task-console-session-runtime'
import { useTaskConsoleStore } from './task-console-store'

const waitingWrites = new Map<string, Promise<TaskConsoleDecisionLedger>>()
const DISTILL_DEADLINE_MS = 600_000
const POLL_MS = 750

export async function readTaskConsoleDecisions(
  groupId: string
): Promise<{ ledger: TaskConsoleDecisionLedger; revision: number }> {
  const api = window.api?.taskConsole
  if (!api) {
    return { ledger: { items: [] }, revision: 0 }
  }
  const saved = await api.getWorkflow({ groupId, kind: 'decisions' })
  if (!saved) {
    return { ledger: { items: [] }, revision: 0 }
  }
  const ledger = parseTaskConsoleDecisionLedger(saved.value)
  const confirmedCount = ledger.items.filter((item) => item.status === 'confirmed').length
  useTaskConsoleStore.getState().setGroupDecisionCount(groupId, confirmedCount)
  return { ledger, revision: saved.revision }
}

export function updateTaskConsoleDecisions(
  groupId: string,
  updater: (ledger: TaskConsoleDecisionLedger) => TaskConsoleDecisionLedger
): Promise<TaskConsoleDecisionLedger> {
  const run = (waitingWrites.get(groupId) ?? Promise.resolve(undefined))
    .catch(() => undefined)
    .then(async () => {
      const api = window.api?.taskConsole
      if (!api) {
        return { items: [] }
      }
      const { ledger, revision } = await readTaskConsoleDecisions(groupId)
      const next = updater(ledger)
      if (next === ledger) {
        return ledger
      }
      try {
        await api.saveWorkflow({
          groupId,
          kind: 'decisions',
          expectedRevision: revision,
          value: next
        })
      } catch {
        const latest = await readTaskConsoleDecisions(groupId)
        const retried = updater(latest.ledger)
        await api.saveWorkflow({
          groupId,
          kind: 'decisions',
          expectedRevision: latest.revision,
          value: retried
        })
        const count = retried.items.filter((item) => item.status === 'confirmed').length
        const store = useTaskConsoleStore.getState()
        store.setGroupDecisionCount(groupId, count)
        store.bumpDecisionsRevision()
        return retried
      }
      const count = next.items.filter((item) => item.status === 'confirmed').length
      const store = useTaskConsoleStore.getState()
      store.setGroupDecisionCount(groupId, count)
      store.bumpDecisionsRevision()
      return next
    })
  waitingWrites.set(groupId, run)
  return run.finally(() => {
    if (waitingWrites.get(groupId) === run) {
      waitingWrites.delete(groupId)
    }
  })
}

function summarizePromptResponse(
  prompt: TaskConsolePendingPrompt,
  response: AgentSessionPromptResponse
): { title: string; question: string; decision: string } | null {
  if (prompt.kind !== 'question' || prompt.questions.length === 0) {
    return null
  }
  const firstQuestion = prompt.questions[0]
  const title = (firstQuestion.header || firstQuestion.question || '业务确认').trim().slice(0, 80)
  const questionText = prompt.questions
    .map((q) => q.question.trim())
    .filter(Boolean)
    .join(' / ')
    .slice(0, 600)

  if (response.kind === 'option') {
    const matched = firstQuestion.options.find((opt) => opt.id === response.optionId)
    const label = matched?.label || response.optionId
    const decision = response.feedback ? `${label}（${response.feedback}）` : label
    return { title, question: questionText, decision }
  }
  const parts = response.answers
    .map((ans, idx) => {
      const q = prompt.questions[idx]
      const labels = ans.optionIds.map((id) => q?.options.find((opt) => opt.id === id)?.label ?? id)
      if (ans.other?.trim()) {
        labels.push(ans.other.trim())
      }
      return labels.join('、')
    })
    .filter(Boolean)
  if (parts.length === 0) {
    return null
  }
  return { title, question: questionText, decision: parts.join('；').slice(0, 1200) }
}

export async function recordConfirmedPromptDecision(
  prompt: TaskConsolePendingPrompt,
  response: AgentSessionPromptResponse
): Promise<void> {
  const summary = summarizePromptResponse(prompt, response)
  if (!summary) {
    return
  }
  const detail = useTaskConsoleStore.getState().detail
  const linkedTask =
    detail?.group.id === prompt.groupId
      ? detail.tasks.find((task) => task.sessionId === prompt.sessionId)
      : undefined
  const now = Date.now()
  const item: TaskConsoleDecisionItem = {
    id: `tcd_${createNonSecureContextUuid().slice(0, 10)}`,
    category: 'business',
    title: summary.title,
    question: summary.question,
    decision: summary.decision,
    source: 'question-card',
    sourceAlias: prompt.sourceAlias || null,
    sourceTaskId: linkedTask?.id ?? null,
    sourcePromptId: prompt.id,
    status: 'confirmed',
    createdAt: now,
    updatedAt: now
  }
  await updateTaskConsoleDecisions(prompt.groupId, (ledger) => ({
    ...ledger,
    items: mergeTaskConsoleDecisionItems(ledger.items, [item])
  })).catch(() => {})
}

export async function recordDecisionEntry(input: {
  groupId: string
  category: TaskConsoleDecisionCategory
  title: string
  question: string
  decision: string
  rationale?: string
  source: TaskConsoleDecisionItem['source']
  sourceAlias: string | null
  sourceTaskId: string | null
  sourcePromptId?: string | null
}): Promise<TaskConsoleDecisionLedger> {
  const now = Date.now()
  const item: TaskConsoleDecisionItem = {
    id: `tcd_${createNonSecureContextUuid().slice(0, 10)}`,
    category: input.category,
    title: input.title.trim().slice(0, 120),
    question: input.question.trim().slice(0, 800),
    decision: input.decision.trim().slice(0, 1600),
    ...(input.rationale?.trim() ? { rationale: input.rationale.trim().slice(0, 800) } : {}),
    source: input.source,
    sourceAlias: input.sourceAlias,
    sourceTaskId: input.sourceTaskId,
    ...(input.sourcePromptId ? { sourcePromptId: input.sourcePromptId } : {}),
    status: 'confirmed',
    createdAt: now,
    updatedAt: now
  }
  return updateTaskConsoleDecisions(input.groupId, (ledger) => ({
    ...ledger,
    items: mergeTaskConsoleDecisionItems(ledger.items, [item])
  }))
}

export function resolveHighQuotaPresetForHelper(
  preferredProfileId: string | null | undefined,
  masterAgent: string
): {
  agent: string
  model: string | null
  effort: string
  profile: TaskConsoleAgentProfile | null
  label: string
} {
  const state = useTaskConsoleStore.getState()
  const { profiles, routingConfig, ccSwitchEndpointGroups } = state
  const byId = (id?: string | null) => (id ? (profiles.find((p) => p.id === id) ?? null) : null)
  const preferred = byId(preferredProfileId)
  const firstHighQuota =
    profiles.find(
      (profile) =>
        resolveProfileQuotaTier(profile, routingConfig, ccSwitchEndpointGroups).tier === 'high'
    ) ?? null
  const balanced = byId(routingConfig.balancedProfileId)
  const master = resolveProfileByHandle(masterAgent, profiles)
  const chosen = preferred ?? firstHighQuota ?? balanced ?? master ?? profiles[0] ?? null
  if (chosen) {
    return {
      agent: chosen.baseAgent,
      model: chosen.defaultModel || null,
      effort: chosen.effort,
      profile: chosen,
      label: `@${chosen.handle} · ${chosen.defaultModel || chosen.baseAgent}`
    }
  }
  const fallbackAgent = masterAgent || 'dsh'
  return {
    agent: fallbackAgent,
    model: null,
    effort: '',
    profile: null,
    label: fallbackAgent
  }
}

async function readTaskTranscriptExcerpt(task: TaskConsoleTask): Promise<string | null> {
  if (!task.sessionId) {
    return null
  }
  try {
    const page = await readTaskConsoleHistory(task.sessionId)
    const lines: string[] = []
    for (const item of page.items.slice(-24)) {
      if (item.body.kind !== 'message') {
        continue
      }
      const text = item.body.blocks
        .flatMap((block) => (block.type === 'text' ? [block.text] : []))
        .join('\n')
        .trim()
      if (!text) {
        continue
      }
      if (item.body.role === 'user') {
        lines.push(`[用户] ${text.slice(0, 600)}`)
      } else if (item.body.role === 'assistant') {
        lines.push(`[@${task.alias}] ${text.slice(0, 600)}`)
      }
    }
    return lines.length > 0 ? lines.join('\n') : null
  } catch {
    return null
  }
}

export async function distillTaskConsoleDecisions(input: {
  detail: TaskConsoleGroupDetail
  focusTaskId?: string | null
  signal?: AbortSignal
}): Promise<{ ledger: TaskConsoleDecisionLedger; added: number }> {
  const { detail, focusTaskId, signal } = input
  signal?.throwIfAborted()
  const { ledger } = await readTaskConsoleDecisions(detail.group.id)
  const focusTask = focusTaskId
    ? (detail.tasks.find((task) => task.id === focusTaskId) ?? null)
    : null
  const focusTranscript = focusTask ? await readTaskTranscriptExcerpt(focusTask) : null
  signal?.throwIfAborted()

  const { routingConfig } = useTaskConsoleStore.getState()
  const helper = resolveHighQuotaPresetForHelper(
    routingConfig.decisionSummarizerProfileId,
    detail.group.masterAgent
  )
  const prompt = buildDecisionDistillPrompt(detail, ledger.items, focusTask, focusTranscript)
  const { sessionId } = await createTaskConsoleSession({
    worktreeId: detail.group.workspaceId,
    agent: helper.agent,
    model: helper.model,
    effort: helper.effort,
    profile: helper.profile,
    replyOnly: true
  })

  try {
    signal?.throwIfAborted()
    const sent = await sendTaskConsoleTurn({
      sessionId,
      agent: helper.agent,
      model: helper.model,
      attachments: [],
      text: prompt
    })
    const submission = agentSessionSendSubmission(sent)
    if (submission?.dispatchState === 'rejected') {
      throw new Error(submission.reason || '确认清单提炼模型拒绝了请求。')
    }
    const deadline = Date.now() + DISTILL_DEADLINE_MS
    while (Date.now() < deadline) {
      signal?.throwIfAborted()
      const page = await readTaskConsoleHistory(sessionId)
      const turn = page.latestTurn ?? latestStructuredAgentSessionTurn(page.items)
      if (turn && turn.turn.state !== 'running') {
        if (readAgentJournalTurnOutcome(turn.turn) !== 'success') {
          throw new Error('确认清单提炼会话未成功完成，请重试或更换提炼预设。')
        }
        const answer = currentStructuredAgentSessionAnswer(
          page.items,
          [],
          undefined,
          false,
          page.fence
        )
        const drafts = parseDistilledDecisionsOutput(answer)
        const now = Date.now()
        const incoming: TaskConsoleDecisionItem[] = drafts.map((draft) => {
          const matchedTask =
            (draft.sourceAlias
              ? detail.tasks.find(
                  (task) => task.alias.toLowerCase() === draft.sourceAlias?.toLowerCase()
                )
              : undefined) ?? focusTask
          return {
            id: `tcd_${createNonSecureContextUuid().slice(0, 10)}`,
            category: draft.category,
            title: draft.title,
            question: draft.question,
            decision: draft.decision,
            ...(draft.rationale ? { rationale: draft.rationale } : {}),
            source: 'chat-distill',
            sourceAlias: draft.sourceAlias ?? matchedTask?.alias ?? 'master',
            sourceTaskId: matchedTask?.id ?? null,
            status: 'confirmed',
            createdAt: now,
            updatedAt: now
          }
        })
        const updated = await updateTaskConsoleDecisions(detail.group.id, (current) => ({
          items: mergeTaskConsoleDecisionItems(current.items, incoming),
          lastDistilledAt: now,
          lastDistilledModel: helper.label
        }))
        return { ledger: updated, added: incoming.length }
      }
      await new Promise<void>((resolve, reject) => {
        if (signal?.aborted) {
          reject(signal.reason)
          return
        }
        const timer = setTimeout(() => {
          signal?.removeEventListener('abort', onAbort)
          resolve()
        }, POLL_MS)
        const onAbort = (): void => {
          clearTimeout(timer)
          reject(signal?.reason)
        }
        signal?.addEventListener('abort', onAbort, { once: true })
      })
    }
    throw new Error('确认清单提炼超时，请稍后重试。')
  } finally {
    await closeStructuredAgentSession(LOCAL_RUNTIME_TARGET, sessionId).catch(() => {})
  }
}

export function downloadDecisionLedgerMarkdown(groupTitle: string, markdown: string): void {
  const safeName =
    groupTitle
      .trim()
      .replace(/[\\/:*?"<>|]+/g, '-')
      .slice(0, 64) || 'task-console'
  const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `${safeName}-确认清单.md`
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
