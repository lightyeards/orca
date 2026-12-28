import type { TaskConsoleGroupDetail, TaskConsoleTask } from './task-console-types'

export type TaskConsoleDecisionCategory = 'business' | 'ux' | 'contract' | 'architecture' | 'risk'

export type TaskConsoleDecisionStatus = 'confirmed' | 'superseded'

export type TaskConsoleDecisionSource = 'question-card' | 'chat-distill' | 'mailbox' | 'manual'

export type TaskConsoleDecisionItem = {
  id: string
  category: TaskConsoleDecisionCategory
  title: string
  question: string
  decision: string
  rationale?: string
  source: TaskConsoleDecisionSource
  sourceAlias: string | null
  sourceTaskId: string | null
  sourcePromptId?: string | null
  status: TaskConsoleDecisionStatus
  createdAt: number
  updatedAt: number
}

export type TaskConsoleDecisionLedger = {
  items: TaskConsoleDecisionItem[]
  lastDistilledAt?: number | null
  lastDistilledModel?: string | null
}

const VALID_CATEGORIES = new Set<TaskConsoleDecisionCategory>([
  'business',
  'ux',
  'contract',
  'architecture',
  'risk'
])
const VALID_SOURCES = new Set<TaskConsoleDecisionSource>([
  'question-card',
  'chat-distill',
  'mailbox',
  'manual'
])
const VALID_STATUSES = new Set<TaskConsoleDecisionStatus>(['confirmed', 'superseded'])

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function cleanText(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

function normalizeCategory(value: unknown): TaskConsoleDecisionCategory {
  return typeof value === 'string' && VALID_CATEGORIES.has(value as TaskConsoleDecisionCategory)
    ? (value as TaskConsoleDecisionCategory)
    : 'business'
}

function normalizeSource(value: unknown): TaskConsoleDecisionSource {
  return typeof value === 'string' && VALID_SOURCES.has(value as TaskConsoleDecisionSource)
    ? (value as TaskConsoleDecisionSource)
    : 'manual'
}

function normalizeStatus(value: unknown): TaskConsoleDecisionStatus {
  return typeof value === 'string' && VALID_STATUSES.has(value as TaskConsoleDecisionStatus)
    ? (value as TaskConsoleDecisionStatus)
    : 'confirmed'
}

export function parseTaskConsoleDecisionLedger(value: unknown): TaskConsoleDecisionLedger {
  if (!isRecord(value)) {
    return { items: [] }
  }
  const rawItems = Array.isArray(value.items) ? value.items : []
  const items: TaskConsoleDecisionItem[] = []
  const seen = new Set<string>()
  for (const raw of rawItems) {
    if (!isRecord(raw)) {
      continue
    }
    const id = cleanText(raw.id, 128)
    const title = cleanText(raw.title, 200)
    const decision = cleanText(raw.decision, 2000)
    if (!id || !title || !decision || seen.has(id)) {
      continue
    }
    seen.add(id)
    const question = cleanText(raw.question, 1000)
    const rationale = cleanText(raw.rationale, 1000)
    const sourceAlias = cleanText(raw.sourceAlias, 120) || null
    const sourceTaskId = cleanText(raw.sourceTaskId, 120) || null
    const sourcePromptId = cleanText(raw.sourcePromptId, 200) || null
    const createdAt = typeof raw.createdAt === 'number' ? raw.createdAt : Date.now()
    const updatedAt = typeof raw.updatedAt === 'number' ? raw.updatedAt : createdAt
    items.push({
      id,
      category: normalizeCategory(raw.category),
      title,
      question,
      decision,
      ...(rationale ? { rationale } : {}),
      source: normalizeSource(raw.source),
      sourceAlias,
      sourceTaskId,
      ...(sourcePromptId ? { sourcePromptId } : {}),
      status: normalizeStatus(raw.status),
      createdAt,
      updatedAt
    })
  }
  return {
    items,
    ...(typeof value.lastDistilledAt === 'number'
      ? { lastDistilledAt: value.lastDistilledAt }
      : {}),
    ...(typeof value.lastDistilledModel === 'string' && value.lastDistilledModel.trim()
      ? { lastDistilledModel: value.lastDistilledModel.trim().slice(0, 160) }
      : {})
  }
}

function decisionFingerprint(item: Pick<TaskConsoleDecisionItem, 'title' | 'sourceAlias'>): string {
  const title = item.title.toLowerCase().replace(/\s+/g, '')
  const alias = (item.sourceAlias ?? '').toLowerCase()
  return `${alias}::${title}`
}

export function mergeTaskConsoleDecisionItems(
  existing: readonly TaskConsoleDecisionItem[],
  incoming: readonly TaskConsoleDecisionItem[]
): TaskConsoleDecisionItem[] {
  const result = [...existing]
  for (const next of incoming) {
    const byPromptIndex = next.sourcePromptId
      ? result.findIndex((item) => item.sourcePromptId === next.sourcePromptId)
      : -1
    if (byPromptIndex !== -1) {
      const prev = result[byPromptIndex]
      result[byPromptIndex] = {
        ...prev,
        ...next,
        id: prev.id,
        createdAt: prev.createdAt,
        updatedAt: Math.max(prev.updatedAt, next.updatedAt)
      }
      continue
    }
    const fingerprint = decisionFingerprint(next)
    const duplicateIndex = result.findIndex(
      (item) => decisionFingerprint(item) === fingerprint && item.status === 'confirmed'
    )
    if (duplicateIndex !== -1) {
      const prev = result[duplicateIndex]
      // Preserve manual edits unless the incoming item itself is an explicit update.
      if (prev.source === 'manual' && next.source === 'chat-distill') {
        continue
      }
      result[duplicateIndex] = {
        ...prev,
        ...next,
        id: prev.id,
        createdAt: prev.createdAt,
        updatedAt: Math.max(prev.updatedAt, next.updatedAt)
      }
      continue
    }
    result.unshift(next)
  }
  return result.slice(0, 200)
}

const CATEGORY_HEADINGS: Record<TaskConsoleDecisionCategory, string> = {
  business: '业务规则',
  ux: '交互与体验',
  contract: '接口与契约',
  architecture: '架构约束',
  risk: '风险与兜底'
}

export function formatDecisionLedgerMarkdown(input: {
  groupTitle: string
  repoPath: string
  items: readonly TaskConsoleDecisionItem[]
}): string {
  const confirmed = input.items.filter((item) => item.status === 'confirmed')
  const superseded = input.items.filter((item) => item.status === 'superseded')
  const lines: string[] = [
    `# ${input.groupTitle} · 业务与功能确认清单`,
    '',
    `- 项目目录：\`${input.repoPath}\``,
    `- 生效确认项：${confirmed.length} 条${superseded.length > 0 ? `（另有 ${superseded.length} 条已替代）` : ''}`,
    `- 导出时间：${new Date().toLocaleString('zh-CN', { hour12: false })}`,
    ''
  ]

  if (confirmed.length === 0) {
    lines.push('_当前暂无已确认条目。_')
    return lines.join('\n')
  }

  const order: TaskConsoleDecisionCategory[] = [
    'business',
    'ux',
    'contract',
    'architecture',
    'risk'
  ]
  for (const category of order) {
    const bucket = confirmed.filter((item) => item.category === category)
    if (bucket.length === 0) {
      continue
    }
    lines.push(`## ${CATEGORY_HEADINGS[category]}（${bucket.length}）`, '')
    for (const item of bucket) {
      const sourceTag = item.sourceAlias ? `@${item.sourceAlias}` : '主控'
      lines.push(`### ${item.title}`)
      if (item.question) {
        lines.push(`- **确认问题**：${item.question}`)
      }
      lines.push(`- **确认结论**：${item.decision}`)
      if (item.rationale) {
        lines.push(`- **补充依据**：${item.rationale}`)
      }
      lines.push(
        `- **来源**：${sourceTag} · ${new Date(item.updatedAt).toLocaleString('zh-CN', { hour12: false })}`,
        ''
      )
    }
  }

  if (superseded.length > 0) {
    lines.push(`## 已替代历史决策（${superseded.length}）`, '')
    for (const item of superseded) {
      lines.push(`- ~~${item.title}~~：${item.decision}`)
    }
    lines.push('')
  }

  return lines.join('\n')
}

export function buildDecisionDistillPrompt(
  detail: TaskConsoleGroupDetail,
  existingItems: readonly TaskConsoleDecisionItem[],
  focusTask?: TaskConsoleTask | null,
  focusTranscript?: string | null
): string {
  const existingSummary = existingItems
    .filter((item) => item.status === 'confirmed')
    .slice(0, 30)
    .map((item) => `- [${item.category}] ${item.title}: ${item.decision}`)
    .join('\n')
  const taskLines = detail.tasks
    .filter((task) => !task.archived)
    .slice(0, 20)
    .map(
      (task) =>
        `- @${task.alias} (${task.status}): ${task.prompt.slice(0, 220)}${task.lastSummary ? `\n  最新摘要: ${task.lastSummary.slice(0, 500)}` : ''}`
    )
    .join('\n')
  const messageLines = detail.messages
    .filter((msg) => msg.senderKind === 'user' || msg.senderKind === 'master')
    .slice(-16)
    .map(
      (msg) =>
        `- [${msg.senderAlias} -> ${msg.targetAlias ?? 'master'}] ${msg.content.slice(0, 320)}`
    )
    .join('\n')

  return [
    '你是研发任务总控台的「业务与功能确认清单」提炼助手。请从下面的对话和任务上下文中，只提取**用户已经明确拍板或确认过**的业务规则、交互决策、接口契约、架构约束或风险兜底策略。',
    '严格要求：',
    '1. 绝不编造未经用户确认的结论；纯代码实现细节（例如改了哪个变量名）不要写入清单。',
    '2. 跳过已经存在于「已有确认清单」中且无变化的条目；若用户推翻/更新了旧结论，可输出更新后的条目。',
    '3. 仅输出合法 JSON 对象，不要附加解释文字：',
    '{"decisions":[{"category":"business|ux|contract|architecture|risk","title":"简短标题(<=30字)","question":"当初需要确认的问题","decision":"用户拍板的明确结论","rationale":"可选补充理由","sourceAlias":"关联任务别名(如claude0001或master)"}]}',
    '4. 如果没有新增确认结论，输出 {"decisions":[]}。',
    '',
    `## 集合体：${detail.group.title}`,
    ...(existingSummary ? ['', '## 已有确认清单（勿重复）', existingSummary] : []),
    ...(focusTask && focusTranscript
      ? [
          '',
          `## 重点对话（刚在 @${focusTask.alias} 聊天窗完成确认）`,
          focusTranscript.slice(0, 8000)
        ]
      : []),
    ...(taskLines ? ['', '## 集合子任务概览', taskLines] : []),
    ...(messageLines ? ['', '## 总控时间线摘录', messageLines] : [])
  ].join('\n')
}

export type DistilledDecisionDraft = {
  category: TaskConsoleDecisionCategory
  title: string
  question: string
  decision: string
  rationale?: string
  sourceAlias: string | null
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
    return isRecord(parsed) ? parsed : null
  } catch {
    return null
  }
}

export function parseDistilledDecisionsOutput(raw: string): DistilledDecisionDraft[] {
  const parsed = extractJsonObject(raw)
  if (!parsed || !Array.isArray(parsed.decisions)) {
    return []
  }
  const drafts: DistilledDecisionDraft[] = []
  for (const entry of parsed.decisions.slice(0, 20)) {
    if (!isRecord(entry)) {
      continue
    }
    const title = cleanText(entry.title, 120)
    const decision = cleanText(entry.decision, 1500)
    if (!title || !decision) {
      continue
    }
    const question = cleanText(entry.question, 600)
    const rationale = cleanText(entry.rationale, 600)
    const rawAlias = cleanText(entry.sourceAlias, 80).replace(/^@/, '')
    drafts.push({
      category: normalizeCategory(entry.category),
      title,
      question,
      decision,
      ...(rationale ? { rationale } : {}),
      sourceAlias: rawAlias || null
    })
  }
  return drafts
}
