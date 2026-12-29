import { callStructuredAgentSession } from '@/runtime/native-chat/requests/structured-agent-session-call'
import { closeStructuredAgentSession } from '@/runtime/native-chat/requests/structured-agent-session-close'
import { agentSessionSendSubmission } from '../../../../shared/agent-session/agent-session-wire'
import { readAgentJournalTurnOutcome } from '../../../../shared/agent-session/lifecycle/records/agent-session-turn-record'
import type { AgentSessionOptionsResult } from '../../../../shared/agent-session/options/protocol/agent-session-options-result'
import { currentStructuredAgentSessionAnswer } from '../../../../shared/agent-session/requests/structured-agent-session-current-answer'
import { latestStructuredAgentSessionTurn } from '../../../../shared/agent-session/view/structured-agent-session-live-turn'
import type { TaskConsoleGroupDetail } from '../../../../shared/task-console/task-console-types'
import {
  buildOverviewSummaryPrompt,
  computeOverviewDigest,
  parseOverviewModelOutput,
  type TaskConsoleOverviewOption,
  type TaskConsoleOverviewSnapshot
} from './task-console-overview-board'
import {
  createTaskConsoleSession,
  LOCAL_RUNTIME_TARGET,
  readTaskConsoleHistory,
  sendTaskConsoleTurn
} from './task-console-session-runtime'

const OVERVIEW_DEADLINE_MS = 600_000
const POLL_INTERVAL_MS = 750

function waitPoll(signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason)
      return
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, POLL_INTERVAL_MS)
    const onAbort = (): void => {
      clearTimeout(timer)
      reject(signal?.reason)
    }
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

async function readOptionalReviewSnippet(detail: TaskConsoleGroupDetail): Promise<string | null> {
  const api = window.api?.taskConsole
  if (!api?.readReviewMaterials || !detail.group.baseBranch) {
    return null
  }
  const taskIds = detail.tasks
    .filter((task) => !task.archived && task.taskKind !== 'reference' && task.worktreePath)
    .slice(0, 6)
    .map((task) => task.id)
  if (taskIds.length === 0) {
    return null
  }
  try {
    const raw = await api.readReviewMaterials({ groupId: detail.group.id, taskIds })
    const parsed = JSON.parse(raw) as {
      materials?: {
        alias?: string
        branch?: string
        files?: { path: string; change?: string }[]
      }[]
    }
    if (!Array.isArray(parsed.materials) || parsed.materials.length === 0) {
      return null
    }
    return parsed.materials
      .map((item) => {
        const fileList = (item.files ?? [])
          .slice(0, 15)
          .map((file) => `${file.change ?? 'M'} ${file.path}`)
          .join(', ')
        return `- @${item.alias ?? 'task'} (${item.branch ?? ''}): ${fileList || '无未提交改动'}`
      })
      .join('\n')
  } catch {
    return null
  }
}

export async function generateTaskConsoleOverview(input: {
  detail: TaskConsoleGroupDetail
  option: TaskConsoleOverviewOption
  customPrompt?: string | null
  signal?: AbortSignal
}): Promise<TaskConsoleOverviewSnapshot> {
  const { detail, option, customPrompt, signal } = input
  signal?.throwIfAborted()
  const sourceDigest = computeOverviewDigest(detail)
  const reviewSnippet = await readOptionalReviewSnippet(detail)
  signal?.throwIfAborted()
  const prompt = buildOverviewSummaryPrompt(detail, reviewSnippet, customPrompt)
  const deadline = Date.now() + OVERVIEW_DEADLINE_MS

  const { sessionId } = await createTaskConsoleSession({
    worktreeId: detail.group.workspaceId,
    agent: option.agent,
    model: option.model,
    effort: option.effort,
    profile: option.profile,
    replyOnly: true
  })

  try {
    signal?.throwIfAborted()
    const sent = await sendTaskConsoleTurn({
      sessionId,
      agent: option.agent,
      model: option.model,
      attachments: [],
      text: prompt
    })
    const submission = agentSessionSendSubmission(sent)
    if (submission?.dispatchState === 'rejected') {
      throw new Error('总结模型拒绝了本次请求，请检查所选预设配置。')
    }
    if ('queued' in sent && ['returned', 'withdrawn'].includes(sent.queued.state)) {
      throw new Error('总结请求在执行前离开队列，请重试。')
    }
    while (Date.now() < deadline) {
      signal?.throwIfAborted()
      const page = await readTaskConsoleHistory(sessionId)
      const turn = page.latestTurn ?? latestStructuredAgentSessionTurn(page.items)
      if (turn && turn.turn.state !== 'running') {
        if (readAgentJournalTurnOutcome(turn.turn) !== 'success') {
          throw new Error('总结模型未能正常完成本次归纳，请重试或切换其他模型。')
        }
        const answer = currentStructuredAgentSessionAnswer(
          page.items,
          [],
          undefined,
          false,
          page.fence
        )
        const parsed = parseOverviewModelOutput(answer)
        const options = await callStructuredAgentSession<AgentSessionOptionsResult>(
          LOCAL_RUNTIME_TARGET,
          'agentSession.options',
          { sessionId }
        ).catch(() => undefined)
        const current = options?.current
        const resolvedModel =
          current?.fallbackModel ||
          current?.reportedModel ||
          current?.model ||
          option.model ||
          '默认模型'
        return {
          ...parsed,
          generatedAt: Date.now(),
          sourceDigest,
          selectionId: option.id,
          modelLabel: option.profile
            ? `@${option.profile.handle} · ${resolvedModel}`
            : `${option.agent} · ${resolvedModel}`,
          harness: option.agent,
          taskCount: detail.tasks.filter((task) => !task.archived).length
        }
      }
      await waitPoll(signal)
    }
    throw new Error('AI 归纳超时（超过 10 分钟），请改用更快的模型（如 Flash / low 推理）重试。')
  } finally {
    await closeStructuredAgentSession(LOCAL_RUNTIME_TARGET, sessionId).catch(() => {})
  }
}
