import type { TaskConsoleDecisionItem } from './task-console-decisions'
import type { TaskConsoleTask } from './task-console-types'

export type TaskConsoleMailboxKind = 'ask' | 'reply' | 'notify' | 'escalate'
export type TaskConsoleMailboxStatus = 'pending' | 'delivered' | 'answered' | 'escalated'
export type TaskConsoleContractCategory = 'api' | 'constraint' | 'schema' | 'decision'

export type TaskConsoleMailboxMessage = {
  id: string
  kind: TaskConsoleMailboxKind
  fromAlias: string
  toAlias: string
  topic: string
  body: string
  contractKey?: string
  round: number
  maxRounds: number
  status: TaskConsoleMailboxStatus
  replyToId?: string
  sourceTurnKey?: string
  createdAt: number
  updatedAt: number
}

export type TaskConsoleSharedContract = {
  id: string
  key: string
  category: TaskConsoleContractCategory
  title: string
  value: string
  sourceAlias: string
  status: 'active' | 'pending_confirm'
  updatedAt: number
}

export type TaskConsoleMailboxState = {
  messages: TaskConsoleMailboxMessage[]
  contracts: TaskConsoleSharedContract[]
}

export type TaskConsoleMailboxContractDraft = {
  key: string
  category: TaskConsoleContractCategory
  title: string
  value: string
}

export type TaskConsoleMailboxDirective =
  | {
      action: 'ask'
      to: string
      topic: string
      body: string
    }
  | {
      action: 'reply'
      to: string
      replyTo?: string
      topic: string
      body: string
      contract?: TaskConsoleMailboxContractDraft
    }
  | {
      action: 'notify'
      to: string
      topic: string
      body: string
      contract?: TaskConsoleMailboxContractDraft
    }
  | {
      action: 'escalate'
      topic: string
      question: string
      reason: string
      options: string[]
      contract?: TaskConsoleMailboxContractDraft
    }

const VALID_KINDS = new Set<TaskConsoleMailboxKind>(['ask', 'reply', 'notify', 'escalate'])
const VALID_STATUSES = new Set<TaskConsoleMailboxStatus>([
  'pending',
  'delivered',
  'answered',
  'escalated'
])
const VALID_CATEGORIES = new Set<TaskConsoleContractCategory>([
  'api',
  'constraint',
  'schema',
  'decision'
])

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function clean(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

function normalizeAlias(value: unknown): string {
  return clean(value, 80).replace(/^@/, '')
}

function normalizeCategory(value: unknown): TaskConsoleContractCategory {
  return typeof value === 'string' && VALID_CATEGORIES.has(value as TaskConsoleContractCategory)
    ? (value as TaskConsoleContractCategory)
    : 'api'
}

function parseContractDraft(value: unknown): TaskConsoleMailboxContractDraft | undefined {
  if (!isRecord(value)) {
    return undefined
  }
  const title = clean(value.title, 120)
  const val = clean(value.value, 2000)
  const key = clean(value.key, 80) || title.toLowerCase().replace(/\s+/g, '-').slice(0, 64)
  if (!key || !val) {
    return undefined
  }
  return {
    key,
    category: normalizeCategory(value.category),
    title: title || key,
    value: val
  }
}

export function parseTaskConsoleMailboxState(value: unknown): TaskConsoleMailboxState {
  if (!isRecord(value)) {
    return { messages: [], contracts: [] }
  }
  const rawMessages = Array.isArray(value.messages) ? value.messages : []
  const rawContracts = Array.isArray(value.contracts) ? value.contracts : []

  const messages: TaskConsoleMailboxMessage[] = []
  const seenMsg = new Set<string>()
  for (const raw of rawMessages) {
    if (!isRecord(raw)) {
      continue
    }
    const id = clean(raw.id, 128)
    const fromAlias = normalizeAlias(raw.fromAlias)
    const toAlias = normalizeAlias(raw.toAlias)
    const topic = clean(raw.topic, 160)
    const body = clean(raw.body, 2000)
    if (!id || !fromAlias || !toAlias || !body || seenMsg.has(id)) {
      continue
    }
    seenMsg.add(id)
    const kind =
      typeof raw.kind === 'string' && VALID_KINDS.has(raw.kind as TaskConsoleMailboxKind)
        ? (raw.kind as TaskConsoleMailboxKind)
        : 'notify'
    const status =
      typeof raw.status === 'string' && VALID_STATUSES.has(raw.status as TaskConsoleMailboxStatus)
        ? (raw.status as TaskConsoleMailboxStatus)
        : 'delivered'
    const createdAt = typeof raw.createdAt === 'number' ? raw.createdAt : Date.now()
    messages.push({
      id,
      kind,
      fromAlias,
      toAlias,
      topic: topic || '协作消息',
      body,
      ...(clean(raw.contractKey, 80) ? { contractKey: clean(raw.contractKey, 80) } : {}),
      round: typeof raw.round === 'number' && raw.round >= 1 ? Math.floor(raw.round) : 1,
      maxRounds:
        typeof raw.maxRounds === 'number' && raw.maxRounds >= 0 ? Math.floor(raw.maxRounds) : 1,
      status,
      ...(clean(raw.replyToId, 128) ? { replyToId: clean(raw.replyToId, 128) } : {}),
      ...(clean(raw.sourceTurnKey, 200) ? { sourceTurnKey: clean(raw.sourceTurnKey, 200) } : {}),
      createdAt,
      updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : createdAt
    })
  }

  const contracts: TaskConsoleSharedContract[] = []
  const seenContract = new Set<string>()
  for (const raw of rawContracts) {
    if (!isRecord(raw)) {
      continue
    }
    const id = clean(raw.id, 128)
    const key = clean(raw.key, 80)
    const title = clean(raw.title, 120)
    const val = clean(raw.value, 2000)
    if (!id || !key || !val || seenContract.has(id)) {
      continue
    }
    seenContract.add(id)
    contracts.push({
      id,
      key,
      category: normalizeCategory(raw.category),
      title: title || key,
      value: val,
      sourceAlias: normalizeAlias(raw.sourceAlias) || 'master',
      status: raw.status === 'pending_confirm' ? 'pending_confirm' : 'active',
      updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : Date.now()
    })
  }

  return { messages: messages.slice(-120), contracts: contracts.slice(0, 100) }
}

export function upsertTaskConsoleContract(
  existing: readonly TaskConsoleSharedContract[],
  incoming: TaskConsoleSharedContract
): TaskConsoleSharedContract[] {
  const normalizedKey = incoming.key.trim().toLowerCase()
  const idx = existing.findIndex(
    (item) => item.id === incoming.id || item.key.trim().toLowerCase() === normalizedKey
  )
  if (idx === -1) {
    return [incoming, ...existing].slice(0, 100)
  }
  return existing.map((item, i) =>
    i === idx
      ? {
          ...item,
          ...incoming,
          id: item.id,
          updatedAt: Math.max(item.updatedAt, incoming.updatedAt)
        }
      : item
  )
}

const MAILBOX_FENCE_RE = /```orca-mailbox\s*([\s\S]*?)```/gi

export function parseTaskConsoleMailboxDirectives(text: string): TaskConsoleMailboxDirective[] {
  if (!text || !text.includes('orca-mailbox')) {
    return []
  }
  const directives: TaskConsoleMailboxDirective[] = []
  for (const match of text.matchAll(MAILBOX_FENCE_RE)) {
    const bodyText = match[1]?.trim()
    if (!bodyText || bodyText.length > 16_000) {
      continue
    }
    let parsed: unknown
    try {
      parsed = JSON.parse(bodyText)
    } catch {
      continue
    }
    const items = Array.isArray(parsed) ? parsed : [parsed]
    for (const raw of items.slice(0, 5)) {
      if (!isRecord(raw)) {
        continue
      }
      const action = clean(raw.action, 20).toLowerCase()
      const topic = clean(raw.topic, 160) || '协作对齐'
      if (action === 'ask') {
        const to = normalizeAlias(raw.to)
        const body = clean(raw.body, 1500)
        if (to && body) {
          directives.push({ action: 'ask', to, topic, body })
        }
      } else if (action === 'reply') {
        const to = normalizeAlias(raw.to)
        const body = clean(raw.body, 1500)
        if (to && body) {
          directives.push({
            action: 'reply',
            to,
            ...(clean(raw.replyTo, 128) ? { replyTo: clean(raw.replyTo, 128) } : {}),
            topic,
            body,
            contract: parseContractDraft(raw.contract)
          })
        }
      } else if (action === 'notify') {
        const body = clean(raw.body, 1500)
        const contract = parseContractDraft(raw.contract)
        if (body || contract) {
          directives.push({
            action: 'notify',
            to: normalizeAlias(raw.to) || 'all',
            topic,
            body: body || contract?.value || topic,
            contract
          })
        }
      } else if (action === 'escalate') {
        const question = clean(raw.question, 600) || clean(raw.body, 600)
        const reason = clean(raw.reason, 1200) || clean(raw.body, 1200)
        if (question || reason) {
          const options = Array.isArray(raw.options)
            ? raw.options
                .filter((opt): opt is string => typeof opt === 'string' && Boolean(opt.trim()))
                .map((opt) => opt.trim().slice(0, 160))
                .slice(0, 4)
            : []
          directives.push({
            action: 'escalate',
            topic,
            question: question || topic,
            reason: reason || question,
            options,
            contract: parseContractDraft(raw.contract)
          })
        }
      }
    }
  }
  return directives.slice(0, 5)
}

export type TaskConsolePlannedSibling = {
  rowId: string
  handle: string
  description: string
  alias?: string | null
  dependsOn?: readonly string[]
}

export function matchPendingMailboxMessages(
  messages: readonly TaskConsoleMailboxMessage[],
  identifiers: readonly (string | null | undefined)[]
): TaskConsoleMailboxMessage[] {
  const keys = new Set(
    identifiers.map((item) => normalizeAlias(item).toLowerCase()).filter((item) => item.length > 0)
  )
  if (keys.size === 0) {
    return []
  }
  return messages.filter(
    (msg) =>
      msg.status === 'pending' &&
      (msg.kind === 'ask' || msg.kind === 'reply') &&
      keys.has(normalizeAlias(msg.toAlias).toLowerCase())
  )
}

export function buildTaskConsoleCollaborationContext(input: {
  currentAlias: string
  currentPlanRowId?: string | null
  contracts: readonly TaskConsoleSharedContract[]
  decisions: readonly TaskConsoleDecisionItem[]
  siblingTasks: readonly Pick<TaskConsoleTask, 'alias' | 'title' | 'status'>[]
  plannedSiblings?: readonly TaskConsolePlannedSibling[]
  pendingMessages?: readonly TaskConsoleMailboxMessage[]
  maxRounds: number
}): string {
  const sections: string[] = []
  const activeContracts = input.contracts.filter((c) => c.status === 'active').slice(0, 15)
  if (activeContracts.length > 0) {
    sections.push(
      `[集合共享契约（请严格遵循）]\n${activeContracts
        .map((c) => `- [${c.category}] ${c.title} (${c.key}, 来源 @${c.sourceAlias}): ${c.value}`)
        .join('\n')}`
    )
  }
  const confirmedDecisions = input.decisions.filter((d) => d.status === 'confirmed').slice(0, 15)
  if (confirmedDecisions.length > 0) {
    sections.push(
      `[已确认业务与功能规则（请勿违背）]\n${confirmedDecisions
        .map((d) => `- [${d.category}] ${d.title}: ${d.decision}`)
        .join('\n')}`
    )
  }
  const pending = (input.pendingMessages ?? []).slice(0, 8)
  if (pending.length > 0) {
    sections.push(
      `[待处理的跨任务异步信箱消息（请在本轮回复中回应或附带 orca-mailbox reply 块）]\n${pending
        .map(
          (msg) =>
            `- [消息ID:${msg.id} · 第${msg.round}/${msg.maxRounds}轮] 来自 @${msg.fromAlias}（主题：${msg.topic}）：${msg.body}`
        )
        .join('\n')}`
    )
  }
  const peers = input.siblingTasks.filter((task) => task.alias !== input.currentAlias).slice(0, 12)
  const peerAliasSet = new Set(peers.map((task) => task.alias.toLowerCase()))
  const plannedPeers = (input.plannedSiblings ?? [])
    .filter((sibling) => {
      if (input.currentPlanRowId && sibling.rowId === input.currentPlanRowId) {
        return false
      }
      if (sibling.alias && sibling.alias === input.currentAlias) {
        return false
      }
      if (sibling.alias && peerAliasSet.has(sibling.alias.toLowerCase())) {
        return false
      }
      return true
    })
    .slice(0, 12)
  if (
    peers.length > 0 ||
    plannedPeers.length > 0 ||
    activeContracts.length > 0 ||
    pending.length > 0
  ) {
    const peerList = peers.map((p) => `@${p.alias}(${p.title})`).join('、')
    const plannedList = plannedPeers
      .map((p) => {
        const ref = p.alias ? `@${p.alias}/${p.rowId}` : p.rowId
        const desc = p.description.replace(/\s+/g, ' ').trim().slice(0, 48)
        const dep = p.dependsOn?.length ? `，依赖 ${p.dependsOn.join(',')}` : ''
        return `${ref}(@${p.handle} · ${desc}${dep})`
      })
      .join('、')
    sections.push(
      [
        `[可选跨任务异步协作协议 · 当前额度档位最多 ${input.maxRounds} 轮自动对齐]`,
        peerList ? `同集合并行子任务：${peerList}` : '',
        plannedList
          ? `同编排清单兄弟任务（可直接用行号如 t2 或 @别名 发起 ask，目标启动后自动投递）：${plannedList}`
          : '',
        '仅在确实需要向同集合其他子任务核对接口/契约、发布共享契约，或遇到需要用户拍板的业务分歧时，可在回复末尾附带 ```orca-mailbox JSON 代码块：',
        '- 询问同集合任务：{"action":"ask","to":"@目标别名或清单行号(如t2)","topic":"简短主题","body":"具体技术问题"}',
        '- 回复并沉淀契约：{"action":"reply","to":"@发起别名","replyTo":"原消息ID","topic":"主题","body":"结论","contract":{"key":"slug","category":"api|constraint|schema|decision","title":"契约名","value":"规范内容"}}',
        '- 发布契约通知：{"action":"notify","to":"all","topic":"主题","body":"说明","contract":{...}}',
        '- 遇到业务/产品决策需要用户拍板：{"action":"escalate","topic":"简短标题","question":"需要用户确认的具体问题","reason":"上下文与影响","options":["方案A","方案B"]}'
      ]
        .filter(Boolean)
        .join('\n')
    )
  }
  return sections.join('\n\n')
}
