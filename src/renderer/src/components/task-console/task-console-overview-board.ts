import type {
  TaskConsoleAgentProfile,
  TaskConsoleGroupDetail,
  TaskConsoleRoutingConfig,
  TaskConsoleTask,
  TaskConsoleTaskStatus
} from '../../../../shared/task-console/task-console-types'
import { DEFAULT_CONSOLE_AGENTS } from './task-console-route-candidates'
import { resolveProfileByHandle } from './task-console-session-runtime'

export const OVERVIEW_AGENT_PREFIX = 'agent:'

export const DEFAULT_OVERVIEW_SUMMARY_INSTRUCTIONS = [
  '你是研发任务总控的全局看板归纳助手。请基于以下真实任务状态与结果，输出简洁、客观的中文全局归纳。',
  '严格要求：',
  '1. 只能依据下面提供的事实归纳，绝不编造未出现的进展、测试结果或合并状态；状态以给定字段为准。',
  '2. 仅输出一个合法 JSON 对象（不要额外解释文字），格式如下：',
  '{"headline":"一句话概括整体进展","highlights":["已完成或推进中的关键产出（带上 @alias）"],"risks":["阻塞、失败、待输入或疑似改动重叠风险（无则空数组）"],"nextSteps":["最优先的下一步建议（1-4条）"]}',
  '3. 每个数组最多 6 条，每条不超过 90 字，语言干练直接。'
].join('\n')

export type TaskConsoleOverviewSnapshot = {
  headline: string
  highlights: string[]
  risks: string[]
  nextSteps: string[]
  rawMarkdown?: string
  generatedAt: number
  sourceDigest: string
  selectionId: string
  modelLabel: string
  harness: string
  taskCount: number
}

export type TaskConsoleOverviewStats = {
  total: number
  active: number
  archived: number
  counts: Record<TaskConsoleTaskStatus, number>
}

export type TaskConsoleOverviewOption = {
  id: string
  label: string
  agent: string
  model: string | null
  effort: string
  profile: TaskConsoleAgentProfile | null
}

export function buildOverviewOptions(
  profiles: readonly TaskConsoleAgentProfile[],
  labels = { defaultModel: '默认模型', localModel: '本机默认模型' }
): TaskConsoleOverviewOption[] {
  const profileOptions: TaskConsoleOverviewOption[] = profiles.map((profile) => ({
    id: profile.id,
    label: `@${profile.handle} · ${profile.baseAgent} · ${profile.defaultModel || labels.defaultModel}`,
    agent: profile.baseAgent,
    model: profile.defaultModel || null,
    effort: profile.effort,
    profile
  }))
  const agentOptions: TaskConsoleOverviewOption[] = DEFAULT_CONSOLE_AGENTS.map((agent) => ({
    id: `${OVERVIEW_AGENT_PREFIX}${agent}`,
    label: `${agent} · ${labels.localModel}`,
    agent,
    model: null,
    effort: '',
    profile: null
  }))
  return [...profileOptions, ...agentOptions]
}

export function resolveDefaultOverviewSelection(input: {
  options: readonly TaskConsoleOverviewOption[]
  routingConfig: TaskConsoleRoutingConfig
  profiles: readonly TaskConsoleAgentProfile[]
  masterAgent: string
}): string {
  const has = (id: string | null | undefined): id is string =>
    Boolean(id && input.options.some((option) => option.id === id))
  if (has(input.routingConfig.overviewProfileId)) {
    return input.routingConfig.overviewProfileId
  }
  if (has(input.routingConfig.balancedProfileId)) {
    return input.routingConfig.balancedProfileId
  }
  const masterProfile = resolveProfileByHandle(input.masterAgent, input.profiles)
  if (has(masterProfile?.id)) {
    return masterProfile.id
  }
  const firstProfile = input.options.find((option) => option.profile !== null)
  if (firstProfile) {
    return firstProfile.id
  }
  const masterBase = `${OVERVIEW_AGENT_PREFIX}${masterProfile?.baseAgent ?? input.masterAgent}`
  return has(masterBase) ? masterBase : (input.options[0]?.id ?? `${OVERVIEW_AGENT_PREFIX}dsh`)
}

export function summarizeOverviewStats(
  tasks: readonly TaskConsoleTask[]
): TaskConsoleOverviewStats {
  const counts: Record<TaskConsoleTaskStatus, number> = {
    pending: 0,
    running: 0,
    waiting_input: 0,
    completed: 0,
    error: 0
  }
  let archived = 0
  for (const task of tasks) {
    if (task.archived) {
      archived += 1
      continue
    }
    counts[task.status] += 1
  }
  return {
    total: tasks.length,
    active: tasks.length - archived,
    archived,
    counts
  }
}

export function computeOverviewDigest(detail: TaskConsoleGroupDetail): string {
  const taskPart = detail.tasks
    .map((task) =>
      [
        task.id,
        task.status,
        task.archived ? '1' : '0',
        task.updatedAt,
        task.branchName ?? '',
        (task.lastSummary ?? '').slice(0, 120),
        (task.errorMessage ?? '').slice(0, 120)
      ].join('|')
    )
    .join('\n')
  const latestMessage = detail.messages.at(-1)
  const msgPart = latestMessage ? `${latestMessage.id}:${latestMessage.createdAt}` : ''
  const raw = `${detail.group.id}#${detail.tasks.length}#${msgPart}\n${taskPart}`
  let hash = 2166136261
  for (let i = 0; i < raw.length; i += 1) {
    hash ^= raw.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return `v1_${(hash >>> 0).toString(16)}_${detail.tasks.length}`
}

function clip(value: string | null | undefined, max: number): string {
  const trimmed = (value ?? '').trim()
  return trimmed.length <= max ? trimmed : `${trimmed.slice(0, max - 1)}…`
}

export function buildOverviewSummaryPrompt(
  detail: TaskConsoleGroupDetail,
  reviewSnippet?: string | null,
  customInstructions?: string | null
): string {
  const activeTasks = detail.tasks.filter((task) => !task.archived)
  const stats = summarizeOverviewStats(detail.tasks)
  const taskLines = activeTasks.slice(0, 30).map((task) => {
    const parts = [
      `- [@${task.alias}] 状态=${task.status} | 引擎=${task.agent}${task.model ? `(${task.model})` : ''}${task.branchName ? ` | 分支=${task.branchName}` : ''}`,
      `  标题: ${clip(task.title, 120)}`,
      `  指令: ${clip(task.prompt, 280)}`
    ]
    if (task.lastSummary) {
      parts.push(`  最新结果: ${clip(task.lastSummary, 500)}`)
    }
    if (task.errorMessage) {
      parts.push(`  报错: ${clip(task.errorMessage, 300)}`)
    }
    return parts.join('\n')
  })
  const recentMessages = detail.messages
    .filter((msg) => msg.senderKind === 'user' || msg.senderKind === 'master')
    .slice(-8)
    .map((msg) => `- [${msg.senderAlias}] ${clip(msg.content, 240)}`)

  const instructions = customInstructions?.trim() || DEFAULT_OVERVIEW_SUMMARY_INSTRUCTIONS

  return [
    instructions,
    '',
    `## 任务集：${detail.group.title}`,
    `基准分支：${detail.group.baseBranch || '无'} | 活跃任务：${stats.active}（运行中 ${stats.counts.running} / 待输入 ${stats.counts.waiting_input} / 排队 ${stats.counts.pending} / 已完成 ${stats.counts.completed} / 失败 ${stats.counts.error}，已归档 ${stats.archived}）`,
    '',
    '## 任务列表',
    taskLines.length > 0 ? taskLines.join('\n') : '（当前暂无活跃子任务）',
    ...(recentMessages.length > 0 ? ['', '## 最近总控对话要点', recentMessages.join('\n')] : []),
    ...(reviewSnippet ? ['', '## 改动文件与 Diff 摘录（截断参考）', clip(reviewSnippet, 4000)] : [])
  ].join('\n')
}

function asStringList(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return []
  }
  return value
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 8)
}

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim()
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed)
  const candidate = fenced ? fenced[1].trim() : trimmed
  const start = candidate.indexOf('{')
  const end = candidate.lastIndexOf('}')
  if (start === -1 || end <= start) {
    return null
  }
  try {
    const parsed: unknown = JSON.parse(candidate.slice(start, end + 1))
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null
  } catch {
    return null
  }
}

export function parseOverviewModelOutput(
  raw: string
): Pick<
  TaskConsoleOverviewSnapshot,
  'headline' | 'highlights' | 'risks' | 'nextSteps' | 'rawMarkdown'
> {
  const trimmed = raw.trim()
  if (!trimmed) {
    throw new Error('总结模型未返回有效内容，请更换模型或重试。')
  }
  const parsed = extractJsonObject(trimmed)
  if (parsed) {
    const headline = typeof parsed.headline === 'string' ? parsed.headline.trim() : ''
    const highlights = asStringList(parsed.highlights)
    const risks = asStringList(parsed.risks)
    const nextSteps = asStringList(parsed.nextSteps)
    if (headline || highlights.length > 0 || risks.length > 0 || nextSteps.length > 0) {
      return {
        headline: headline || '已完成当前任务集归纳',
        highlights,
        risks,
        nextSteps
      }
    }
  }
  return {
    headline:
      trimmed
        .split('\n')[0]
        .replace(/^#+\s*/, '')
        .slice(0, 120) || 'AI 全局归纳',
    highlights: [],
    risks: [],
    nextSteps: [],
    rawMarkdown: trimmed
  }
}

export function parsePersistedOverviewSnapshot(value: unknown): TaskConsoleOverviewSnapshot | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null
  }
  const record = value as Record<string, unknown>
  if (typeof record.headline !== 'string' || typeof record.generatedAt !== 'number') {
    return null
  }
  return {
    headline: record.headline,
    highlights: asStringList(record.highlights),
    risks: asStringList(record.risks),
    nextSteps: asStringList(record.nextSteps),
    ...(typeof record.rawMarkdown === 'string' ? { rawMarkdown: record.rawMarkdown } : {}),
    generatedAt: record.generatedAt,
    sourceDigest: typeof record.sourceDigest === 'string' ? record.sourceDigest : '',
    selectionId: typeof record.selectionId === 'string' ? record.selectionId : '',
    modelLabel: typeof record.modelLabel === 'string' ? record.modelLabel : '',
    harness: typeof record.harness === 'string' ? record.harness : '',
    taskCount: typeof record.taskCount === 'number' ? record.taskCount : 0
  }
}
