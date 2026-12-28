import { closeStructuredAgentSession } from '@/runtime/native-chat/requests/structured-agent-session-close'
import { agentSessionSendSubmission } from '../../../../shared/agent-session/agent-session-wire'
import { readAgentJournalTurnOutcome } from '../../../../shared/agent-session/lifecycle/records/agent-session-turn-record'
import { currentStructuredAgentSessionAnswer } from '../../../../shared/agent-session/requests/structured-agent-session-current-answer'
import { latestStructuredAgentSessionTurn } from '../../../../shared/agent-session/view/structured-agent-session-live-turn'
import type { TaskConsoleDecisionItem } from '../../../../shared/task-console/task-console-decisions'
import {
  transitionTaskConsolePlan,
  type TaskConsoleConfirmedPlanRow,
  type TaskConsolePlan
} from '../../../../shared/task-console/task-console-plan'
import {
  resolveMaxCollaborationRounds,
  resolveProfileQuotaTier
} from '../../../../shared/task-console/task-console-quota'
import type {
  TaskConsoleGroup,
  TaskConsoleTask
} from '../../../../shared/task-console/task-console-types'
import {
  readTaskConsoleDecisions,
  resolveHighQuotaPresetForHelper
} from './task-console-decision-service'
import { updateTaskConsolePlan } from './task-console-plan-persistence'
import { taskConsoleWorkOperationKey } from './task-console-planned-send'
import {
  createTaskConsoleSession,
  LOCAL_RUNTIME_TARGET,
  readTaskConsoleHistory,
  sendTaskConsoleTurn
} from './task-console-session-runtime'
import { useTaskConsoleStore } from './task-console-store'

export type TaskConsoleVerifierVerdict = {
  decision: 'pass' | 'fix' | 'escalate'
  summary: string
  issues: string[]
  fixInstructions?: string
  escalationQuestion?: string
  escalationOptions?: string[]
}

const VERIFIER_DEADLINE_MS = 600_000
const POLL_MS = 750
const activeVerifications = new Set<string>()

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

export function parseTaskConsoleVerifierVerdict(raw: string): TaskConsoleVerifierVerdict {
  const trimmed = raw.trim()
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed)
  const candidate = fenced ? fenced[1].trim() : trimmed
  const start = candidate.indexOf('{')
  const end = candidate.lastIndexOf('}')
  if (start !== -1 && end > start) {
    try {
      const parsed: unknown = JSON.parse(candidate.slice(start, end + 1))
      if (isRecord(parsed)) {
        const decision =
          parsed.decision === 'pass' || parsed.decision === 'fix' || parsed.decision === 'escalate'
            ? parsed.decision
            : 'escalate'
        const summary =
          typeof parsed.summary === 'string' && parsed.summary.trim()
            ? parsed.summary.trim().slice(0, 1200)
            : '独立验证已完成。'
        const issues = Array.isArray(parsed.issues)
          ? parsed.issues
              .filter((item): item is string => typeof item === 'string' && Boolean(item.trim()))
              .map((item) => item.trim().slice(0, 300))
              .slice(0, 8)
          : []
        const fixInstructions =
          typeof parsed.fixInstructions === 'string' && parsed.fixInstructions.trim()
            ? parsed.fixInstructions.trim().slice(0, 2000)
            : undefined
        const escalationQuestion =
          typeof parsed.escalationQuestion === 'string' && parsed.escalationQuestion.trim()
            ? parsed.escalationQuestion.trim().slice(0, 600)
            : undefined
        const escalationOptions = Array.isArray(parsed.escalationOptions)
          ? parsed.escalationOptions
              .filter((item): item is string => typeof item === 'string' && Boolean(item.trim()))
              .map((item) => item.trim().slice(0, 160))
              .slice(0, 4)
          : undefined
        return {
          decision,
          summary,
          issues,
          fixInstructions,
          escalationQuestion,
          escalationOptions
        }
      }
    } catch {
      // fall through to safe escalate
    }
  }
  return {
    decision: 'escalate',
    summary: trimmed.slice(0, 600) || 'Verifier 未返回结构化结论，已转交人工确认。',
    issues: []
  }
}

export function buildTaskConsoleVerifierPrompt(input: {
  row: TaskConsoleConfirmedPlanRow
  task: TaskConsoleTask
  round: number
  maxRounds: number
  reviewMaterials: string | null
  decisions: readonly TaskConsoleDecisionItem[]
}): string {
  const confirmedDecisions = input.decisions
    .filter((item) => item.status === 'confirmed')
    .slice(0, 15)
    .map((item) => `- [${item.category}] ${item.title}: ${item.decision}`)
    .join('\n')
  return [
    '你是 Orca 任务总控台的独立代码验收官（Verifier），只做只读审查，不修改任何文件。',
    '请严格对照任务描述、验收条件、已确认业务规则和实际代码改动，做出客观判定。',
    '判定规则：',
    '- `pass`：核心验收条件已满足，无明显 bug、安全风险或遗漏；可放行下游依赖任务。',
    '- `fix`：存在明确的技术缺陷、未满足的验收项或遗漏，应打回原执行任务修复（给出简洁可执行的 fixInstructions）。',
    '- `escalate`：遇到需要用户拍板的业务/需求/交互分歧，或无法由代码侧自行判断的问题（给出 escalationQuestion 和可选 escalationOptions）。',
    '仅输出一个合法 JSON 对象，不要附加额外文字：',
    '{"decision":"pass|fix|escalate","summary":"一句话验收结论","issues":["发现的具体问题，通过时可为空数组"],"fixInstructions":"decision=fix时给执行者的具体修改指令","escalationQuestion":"decision=escalate时向用户提出的具体确认问题","escalationOptions":["建议选项1","建议选项2"]}',
    '',
    `## 当前复核轮次：第 ${input.round}/${input.maxRounds} 轮`,
    `## 执行任务：@${input.task.alias}（${input.row.id}）`,
    `### 任务描述\n${input.row.description}`,
    `### 验收条件\n${input.row.acceptance}`,
    `### 执行者最新汇报\n${input.task.lastSummary?.slice(0, 3000) || '（无文字摘要）'}`,
    ...(confirmedDecisions ? [`### 本集合已确认业务规则\n${confirmedDecisions}`] : []),
    ...(input.reviewMaterials
      ? [`### Worktree Git 改动材料（截断参考）\n${input.reviewMaterials.slice(0, 16000)}`]
      : [])
  ].join('\n\n')
}

export function isPlanRowVerifying(groupId: string, planId: string, rowId: string): boolean {
  return activeVerifications.has(`${groupId}:${planId}:${rowId}`)
}

async function appendVerifierTimeline(
  groupId: string,
  task: TaskConsoleTask,
  activityKind: 'verifier' | 'escalation',
  content: string
): Promise<void> {
  const api = window.api?.taskConsole
  if (!api) {
    return
  }
  const message = await api.appendMessage({
    groupId,
    senderKind: 'system',
    senderAlias: 'verifier',
    targetAlias: task.alias,
    taskId: task.id,
    activityKind,
    content
  })
  useTaskConsoleStore.getState().appendMessageLocal(message)
}

function pushVerifierEscalation(input: {
  groupId: string
  planId: string
  row: TaskConsoleConfirmedPlanRow
  task: TaskConsoleTask
  title: string
  reason: string
  question?: string
  extraOptions?: string[]
}): void {
  const customOptions = (input.extraOptions ?? []).map((label, idx) => ({
    id: `opt_${idx + 1}`,
    label,
    action: 'reply' as const
  }))
  useTaskConsoleStore.getState().pushEscalation({
    id: `verifier:${input.planId}:${input.row.id}:${Date.now()}`,
    groupId: input.groupId,
    kind: 'verifier',
    sourceAlias: input.task.alias,
    sourceTaskId: input.task.id,
    title: input.title,
    reason: input.reason,
    question: input.question,
    planId: input.planId,
    planRowId: input.row.id,
    options: [
      ...customOptions,
      {
        id: 'accept_override',
        label: '我已核对，直接放行该任务并继续下游编排',
        action: 'accept'
      },
      {
        id: 'open_chat',
        label: `去 @${input.task.alias} 聊天窗详聊并补充说明`,
        action: 'open-chat'
      }
    ],
    createdAt: Date.now()
  })
}

async function sendVerifierFixFollowup(
  task: TaskConsoleTask,
  round: number,
  maxRounds: number,
  instructions: string
): Promise<{ fixSendKey: string; baselineTurnId: string | null }> {
  if (!task.sessionId) {
    throw new Error(`@${task.alias} 没有活跃会话，无法自动打回修复。`)
  }
  const page = await readTaskConsoleHistory(task.sessionId).catch(() => null)
  const latest = page ? (page.latestTurn ?? latestStructuredAgentSessionTurn(page.items)) : null
  const fixSendKey = taskConsoleWorkOperationKey(task, `verifier-fix:${round}:${Date.now()}`)
  const result = await sendTaskConsoleTurn({
    sessionId: task.sessionId,
    text: [
      `[独立 Verifier 第 ${round}/${maxRounds} 轮验收未通过，请按以下要求修复后提交到当前 Worktree 分支]`,
      instructions
    ].join('\n\n'),
    attachments: [],
    stableSendKey: fixSendKey
  })
  const submission = agentSessionSendSubmission(result)
  if (submission?.dispatchState === 'rejected' || submission?.dispatchState === 'unknown') {
    throw new Error(submission.reason || '未能确认打回指令已送达执行者会话。')
  }
  return { fixSendKey, baselineTurnId: latest?.itemId ?? null }
}

export async function runTaskConsolePlanVerifier(input: {
  group: TaskConsoleGroup
  plan: TaskConsolePlan
  row: TaskConsoleConfirmedPlanRow
  task: TaskConsoleTask
  onPlansUpdated: (plans: TaskConsolePlan[]) => void
  onPumpAfterAccept: () => void
}): Promise<void> {
  const { group, plan, row, task, onPlansUpdated, onPumpAfterAccept } = input
  const key = `${group.id}:${plan.id}:${row.id}`
  if (activeVerifications.has(key)) {
    return
  }
  const record = plan.records[row.id]
  if (!record || record.state !== 'awaiting-acceptance') {
    return
  }
  activeVerifications.add(key)

  const state = useTaskConsoleStore.getState()
  const { routingConfig, ccSwitchEndpointGroups } = state
  const helper = resolveHighQuotaPresetForHelper(routingConfig.verifierProfileId, group.masterAgent)
  const quota = resolveProfileQuotaTier(helper.profile, routingConfig, ccSwitchEndpointGroups)
  const maxRounds = resolveMaxCollaborationRounds(quota.tier, routingConfig)
  const currentRounds = record.verifier?.rounds ?? 0
  const nextRound = currentRounds + 1

  try {
    onPlansUpdated(
      await updateTaskConsolePlan(group.id, plan.id, (current) =>
        current.records[row.id]?.state === 'awaiting-acceptance'
          ? transitionTaskConsolePlan(current, row.id, {
              type: 'verify-start',
              taskId: task.id,
              maxRounds,
              verifierLabel: helper.label
            })
          : current
      )
    )

    let artifact: { worktreeId: string; commit?: string; outputRef?: string }
    try {
      artifact = await window.api.taskConsole.readPlanArtifact({
        groupId: group.id,
        taskId: task.id
      })
    } catch (artifactError) {
      const reason = artifactError instanceof Error ? artifactError.message : String(artifactError)
      if (nextRound <= maxRounds && task.sessionId) {
        const sent = await sendVerifierFixFollowup(
          task,
          nextRound,
          maxRounds,
          `当前 Worktree 无法直接通过产物校验（原因：${reason}）。请核对改动、完成必要提交并保持工作区干净。`
        )
        onPlansUpdated(
          await updateTaskConsolePlan(group.id, plan.id, (current) =>
            transitionTaskConsolePlan(current, row.id, {
              type: 'verify-reject',
              taskId: task.id,
              reason,
              escalate: false,
              fixSendKey: sent.fixSendKey,
              baselineTurnId: sent.baselineTurnId
            })
          )
        )
        await appendVerifierTimeline(
          group.id,
          task,
          'verifier',
          `独立 Verifier（${helper.label}）第 ${nextRound}/${maxRounds} 轮检查：${reason}，已自动通知 @${task.alias} 处理。`
        )
      } else {
        onPlansUpdated(
          await updateTaskConsolePlan(group.id, plan.id, (current) =>
            transitionTaskConsolePlan(current, row.id, {
              type: 'verify-reject',
              taskId: task.id,
              reason,
              escalate: true
            })
          )
        )
        pushVerifierEscalation({
          groupId: group.id,
          planId: plan.id,
          row,
          task,
          title: `@${task.alias} 产物校验未通过`,
          reason,
          question: '请确认是否继续在聊天窗处理或直接放行。'
        })
      }
      return
    }

    const [reviewMaterials, decisionRead] = await Promise.all([
      group.baseBranch
        ? window.api.taskConsole
            .readReviewMaterials({ groupId: group.id, taskIds: [task.id] })
            .catch(() => null)
        : Promise.resolve(null),
      readTaskConsoleDecisions(group.id).catch(() => ({ ledger: { items: [] }, revision: 0 }))
    ])

    const prompt = buildTaskConsoleVerifierPrompt({
      row,
      task,
      round: nextRound,
      maxRounds,
      reviewMaterials,
      decisions: decisionRead.ledger.items
    })

    const { sessionId } = await createTaskConsoleSession({
      worktreeId: group.workspaceId,
      agent: helper.agent,
      model: helper.model,
      effort: helper.effort,
      profile: helper.profile,
      replyOnly: true
    })

    let verdict: TaskConsoleVerifierVerdict
    try {
      const sent = await sendTaskConsoleTurn({
        sessionId,
        agent: helper.agent,
        model: helper.model,
        attachments: [],
        text: prompt
      })
      const submission = agentSessionSendSubmission(sent)
      if (submission?.dispatchState === 'rejected') {
        throw new Error(submission.reason || '独立 Verifier 拒绝了本次检查请求。')
      }
      const deadline = Date.now() + VERIFIER_DEADLINE_MS
      let answer: string | null = null
      while (Date.now() < deadline) {
        const page = await readTaskConsoleHistory(sessionId)
        const turn = page.latestTurn ?? latestStructuredAgentSessionTurn(page.items)
        if (turn && turn.turn.state !== 'running') {
          if (readAgentJournalTurnOutcome(turn.turn) !== 'success') {
            throw new Error('独立 Verifier 会话未成功完成。')
          }
          answer = currentStructuredAgentSessionAnswer(page.items, [], undefined, false, page.fence)
          break
        }
        await new Promise((resolve) => setTimeout(resolve, POLL_MS))
      }
      if (answer === null) {
        throw new Error('独立 Verifier 验收超时，已转为人工确认。')
      }
      verdict = parseTaskConsoleVerifierVerdict(answer)
    } finally {
      await closeStructuredAgentSession(LOCAL_RUNTIME_TARGET, sessionId).catch(() => {})
    }

    if (verdict.decision === 'pass') {
      const verifiedArtifact = await window.api.taskConsole.readPlanArtifact({
        groupId: group.id,
        taskId: task.id
      })
      if (
        verifiedArtifact.worktreeId !== artifact.worktreeId ||
        verifiedArtifact.commit !== artifact.commit ||
        verifiedArtifact.outputRef !== artifact.outputRef
      ) {
        throw new Error('验收期间任务产物发生变化，请重新复核。')
      }
      const evidence = `[独立 Verifier ${helper.label} 第 ${nextRound} 轮通过] ${verdict.summary}`
      onPlansUpdated(
        await updateTaskConsolePlan(group.id, plan.id, (current) =>
          transitionTaskConsolePlan(current, row.id, {
            type: 'accept',
            taskId: task.id,
            evidence,
            artifact: verifiedArtifact,
            verifierLabel: helper.label
          })
        )
      )
      await appendVerifierTimeline(
        group.id,
        task,
        'verifier',
        `独立 Verifier（${helper.label}）第 ${nextRound} 轮复核通过：${verdict.summary}${verifiedArtifact.commit ? `（commit ${verifiedArtifact.commit.slice(0, 7)}）` : ''}，已自动放行下游依赖任务。`
      )
      onPumpAfterAccept()
      return
    }

    const issueSummary =
      verdict.issues.length > 0
        ? `${verdict.summary}\n${verdict.issues.map((item) => `• ${item}`).join('\n')}`
        : verdict.summary

    if (verdict.decision === 'fix' && nextRound <= maxRounds && task.sessionId) {
      const fixText = verdict.fixInstructions || issueSummary
      const sent = await sendVerifierFixFollowup(task, nextRound, maxRounds, fixText)
      onPlansUpdated(
        await updateTaskConsolePlan(group.id, plan.id, (current) =>
          transitionTaskConsolePlan(current, row.id, {
            type: 'verify-reject',
            taskId: task.id,
            reason: issueSummary,
            escalate: false,
            fixSendKey: sent.fixSendKey,
            baselineTurnId: sent.baselineTurnId
          })
        )
      )
      await appendVerifierTimeline(
        group.id,
        task,
        'verifier',
        `独立 Verifier（${helper.label}）第 ${nextRound}/${maxRounds} 轮发现问题，已自动打回 @${task.alias} 修复：${verdict.summary}`
      )
      return
    }

    onPlansUpdated(
      await updateTaskConsolePlan(group.id, plan.id, (current) =>
        transitionTaskConsolePlan(current, row.id, {
          type: 'verify-reject',
          taskId: task.id,
          reason: issueSummary,
          escalate: true
        })
      )
    )
    await appendVerifierTimeline(
      group.id,
      task,
      'escalation',
      `独立 Verifier（${helper.label}）已将 @${task.alias} 升级至底部确认卡：${verdict.escalationQuestion || verdict.summary}`
    )
    pushVerifierEscalation({
      groupId: group.id,
      planId: plan.id,
      row,
      task,
      title:
        verdict.decision === 'escalate'
          ? `@${task.alias} 需要业务确认`
          : `@${task.alias} 已达自动修复上限（${nextRound}/${maxRounds} 轮）`,
      reason: issueSummary,
      question: verdict.escalationQuestion || '请决定是否直接放行、给出补充指导或进入聊天窗处理。',
      extraOptions: verdict.escalationOptions
    })
  } catch (reason) {
    const message = reason instanceof Error ? reason.message : String(reason)
    await updateTaskConsolePlan(group.id, plan.id, (current) =>
      current.records[row.id]?.state === 'awaiting-acceptance'
        ? transitionTaskConsolePlan(current, row.id, {
            type: 'verify-reject',
            taskId: task.id,
            reason: message,
            escalate: true
          })
        : current
    )
      .then(onPlansUpdated)
      .catch(() => {})
    pushVerifierEscalation({
      groupId: group.id,
      planId: plan.id,
      row,
      task,
      title: `@${task.alias} 自动验收未能完成`,
      reason: message
    })
  } finally {
    activeVerifications.delete(key)
  }
}
