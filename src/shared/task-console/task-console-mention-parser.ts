export type ParsedTaskConsoleInput =
  | { kind: 'spawn'; agent: string; prompt: string }
  | { kind: 'followup'; alias: string; agent: string; prompt: string }
  | { kind: 'route_suggest' | 'route_auto' | 'plan' | 'master'; prompt: string }
  | { kind: 'conflict'; message: string }

export type TaskConsoleAutocompleteItem = {
  mention: string
  kind: 'spawn' | 'followup' | 'route'
  agent: string
  label: string
  description: string
}

const LEADING_MENTION_RE =
  /^\s*@([a-zA-Z\u4e00-\u9fa5][a-zA-Z0-9_\-\u4e00-\u9fa5]*)(?:\s+([\s\S]*))?$/
/** Matches both `claude0001` and `claude1-0001` (for handles ending with a digit like `claude1`). */
const NUMBERED_ALIAS_RE = /^([a-zA-Z][a-zA-Z0-9_-]*?)(?:-)?(\d{4,})$/

const SUGGEST_TOKENS = new Set(['suggest', '智能建议'])
const AUTO_TOKENS = new Set(['auto', '全自动', '自动路由'])
const PLAN_TOKENS = new Set(['plan', '编排'])
const MENTION_TOKEN_RE = /(?:^|\s)@([a-zA-Z\u4e00-\u9fa5][a-zA-Z0-9_\-\u4e00-\u9fa5]*)(?=\s|$)/g

function routeKind(token: string): 'route_suggest' | 'route_auto' | 'plan' | null {
  return SUGGEST_TOKENS.has(token)
    ? 'route_suggest'
    : AUTO_TOKENS.has(token)
      ? 'route_auto'
      : PLAN_TOKENS.has(token)
        ? 'plan'
        : null
}

export function parseTaskConsoleInput(
  rawInput: string,
  existingAliases: readonly string[],
  knownAgents: readonly string[] = []
): ParsedTaskConsoleInput {
  const trimmed = rawInput.trim()
  const match = LEADING_MENTION_RE.exec(trimmed)
  if (!match) {
    return { kind: 'master', prompt: trimmed }
  }

  const token = match[1].toLowerCase()
  const prompt = (match[2] ?? '').trim()
  const route = routeKind(token)
  const normalizedKnown = new Set(knownAgents.map((agent) => agent.toLowerCase()))
  const existingExact = existingAliases.find((alias) => alias.toLowerCase() === token)
  const secondLeading = LEADING_MENTION_RE.exec(prompt)?.[1]?.toLowerCase()
  const dualFollowup =
    existingExact &&
    existingAliases.some(
      (alias) => alias.toLowerCase() === secondLeading && secondLeading !== token
    )
  if (
    dualFollowup ||
    ((route || existingExact || normalizedKnown.has(token)) &&
      Array.from(prompt.matchAll(MENTION_TOKEN_RE)).some((mention) => {
        const next = mention[1].toLowerCase()
        const nextRoute = routeKind(next)
        return (
          (nextRoute !== null && nextRoute !== route) ||
          (normalizedKnown.has(next) && next !== token)
        )
      }))
  ) {
    return {
      kind: 'conflict',
      message: '一条消息只能使用一个派发指令，请选定一个。已有任务编号可以作为引用。'
    }
  }
  if (route) {
    return { kind: route, prompt }
  }

  if (existingExact) {
    const aliasMatch = NUMBERED_ALIAS_RE.exec(existingExact)
    return {
      kind: 'followup',
      alias: existingExact,
      agent: aliasMatch ? aliasMatch[1].toLowerCase() : existingExact.toLowerCase(),
      prompt
    }
  }

  const numberedMatch = NUMBERED_ALIAS_RE.exec(token)
  if (numberedMatch && !normalizedKnown.has(token)) {
    return {
      kind: 'followup',
      alias: token,
      agent: numberedMatch[1].toLowerCase(),
      prompt
    }
  }

  return normalizedKnown.size === 0 || normalizedKnown.has(token)
    ? { kind: 'spawn', agent: token, prompt }
    : { kind: 'master', prompt: trimmed }
}

export function allocateNextAgentAlias(handle: string, existingAliases: readonly string[]): string {
  const normalized = handle.trim().toLowerCase()
  let maxNumber = 0
  for (const alias of existingAliases) {
    const match = NUMBERED_ALIAS_RE.exec(alias.trim().toLowerCase())
    if (match && match[1] === normalized) {
      const num = Number.parseInt(match[2], 10)
      if (!Number.isNaN(num) && num > maxNumber) {
        maxNumber = num
      }
    }
  }
  const nextNumber = String(maxNumber + 1).padStart(4, '0')
  const separator = /\d$/.test(normalized) ? '-' : ''
  return `${normalized}${separator}${nextNumber}`
}

export function deriveTaskTitle(alias: string, prompt: string, maxChars = 24): string {
  const firstLine = prompt
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.length > 0)
  if (!firstLine) {
    return alias
  }
  if (firstLine.length <= maxChars) {
    return `${alias} · ${firstLine}`
  }
  return `${alias} · ${firstLine.slice(0, maxChars - 1)}…`
}

export function buildTaskConsoleAutocomplete(
  query: string,
  availableAgents: readonly string[],
  existingTasks: readonly { alias: string; agent: string; title: string; status: string }[],
  customProfiles: readonly {
    handle: string
    displayName: string
    baseAgent: string
    defaultModel: string
  }[] = []
): TaskConsoleAutocompleteItem[] {
  const q = query.trim().toLowerCase()
  const items: TaskConsoleAutocompleteItem[] = []
  const seenMentions = new Set<string>()

  const routeCommands: TaskConsoleAutocompleteItem[] = [
    {
      mention: '@suggest',
      kind: 'route',
      agent: 'suggest',
      label: '@suggest / @智能建议',
      description: '智能分析任务并弹出推荐智能体卡片供你确认'
    },
    {
      mention: '@auto',
      kind: 'route',
      agent: 'auto',
      label: '@auto / @全自动',
      description: '自动选定最优智能体并立即创建 Worktree 派发'
    },
    {
      mention: '@plan',
      kind: 'route',
      agent: 'plan',
      label: '@plan / @编排',
      description: '拆分任务，确认清单后批量派发'
    }
  ]
  for (const cmd of routeCommands) {
    if (!q || cmd.mention.includes(q) || cmd.label.toLowerCase().includes(q)) {
      seenMentions.add(cmd.mention)
      items.push(cmd)
    }
  }

  // 1. Active numbered task instances (follow-up)
  for (const task of existingTasks) {
    if (!q || task.alias.toLowerCase().includes(q) || task.title.toLowerCase().includes(q)) {
      const mention = `@${task.alias}`
      seenMentions.add(mention.toLowerCase())
      items.push({
        mention,
        kind: 'followup',
        agent: task.agent,
        label: mention,
        description: `继续引导 · ${task.title} (${task.status})`
      })
    }
  }

  // 2. Custom Bot-style Agent Profiles (e.g. @claude1 DeepSeek, @claude2 GLM)
  for (const profile of customProfiles) {
    const handle = profile.handle.toLowerCase()
    if (routeKind(handle)) {
      continue
    }
    if (
      !q ||
      handle.includes(q) ||
      profile.displayName.toLowerCase().includes(q) ||
      profile.defaultModel.toLowerCase().includes(q)
    ) {
      const mention = `@${handle}`
      if (!seenMentions.has(mention)) {
        seenMentions.add(mention)
        items.push({
          mention,
          kind: 'spawn',
          agent: handle,
          label: mention,
          description: `${profile.displayName} · ${profile.defaultModel}`
        })
      }
    }
  }

  // 3. Built-in base agents
  for (const agent of availableAgents) {
    const normalized = agent.toLowerCase()
    const mention = `@${normalized}`
    if (!seenMentions.has(mention) && (!q || normalized.includes(q))) {
      seenMentions.add(mention)
      items.push({
        mention,
        kind: 'spawn',
        agent: normalized,
        label: mention,
        description: `新建独立 Worktree 与任务标签页`
      })
    }
  }

  return items
}

const REFERENCE_MENTION_RE = /@([a-zA-Z][a-zA-Z0-9_-]*)/g
const READ_ONLY_REVIEW_INTENT_RE =
  /(评审|审查|核对|检查|评估|复核|挑刺|看下|看看.*(遗漏|风险|问题|结论)|review|audit|check|verify)/i
const STANDALONE_CHECK_INTENT_RE =
  /(检查.*(?:bug|问题|错误|报错|原因|日志|异常|逻辑|代码)|排查|定位.*(?:bug|问题|原因|报错|故障)|诊断|分析.*(?:bug|原因|报错|崩溃|异常|内存|性能)|审查|复核|核查|为什么(?:报错|失败|崩|卡|不行|不工作)|只读|不要改代码|别改代码|inspect|diagnose|investigate|audit|root cause|find.*bug|check.*bug|why.*(?:fail|error|crash|broken))/i
const CODE_MODIFY_INTENT_RE =
  /(修复|修改|改一下|改下|改动|改造|实现|新增|添加|编写|重构|优化并|解决并|删除|移除|补齐|加上|换成|替换|升级|fix|implement|refactor|rewrite|add|create|update|modify|edit|patch|remove|delete|write)/i
const PLAN_BEFORE_MODIFY_RE =
  /(?:先(?:给出?|提供|出|写|列|整理|分析|评估)[^，。；\n]{0,16}(?:方案|计划|思路|建议)[^，。；\n]{0,16}(?:确认|同意|批准|看|审|再(?:改|修|做|动|进行|执行|实施))|确认后再(?:改|修|做|动|进行|执行|实施)|暂不(?:修改|改动|改代码)|先不要(?:改|修|动手)|plan\s+first|propose\s+a\s+(?:fix|plan)\s+before)/i

export function extractReferencedTaskAliases(
  prompt: string,
  existingAliases: readonly string[]
): string[] {
  if (!prompt || existingAliases.length === 0) {
    return []
  }
  const byLower = new Map(existingAliases.map((a) => [a.toLowerCase(), a]))
  const found: string[] = []
  const seen = new Set<string>()
  for (const match of prompt.matchAll(REFERENCE_MENTION_RE)) {
    const canonical = byLower.get(match[1].toLowerCase())
    if (canonical && !seen.has(canonical)) {
      seen.add(canonical)
      found.push(canonical)
    }
  }
  return found
}

export function isReadOnlyReferenceIntent(
  prompt: string,
  referencedAliases: readonly string[]
): boolean {
  return referencedAliases.length > 0 && READ_ONLY_REVIEW_INTENT_RE.test(prompt)
}

export function isReadOnlyCheckIntent(prompt: string): boolean {
  const trimmed = prompt.trim()
  if (!trimmed) {
    return false
  }
  if (PLAN_BEFORE_MODIFY_RE.test(trimmed)) {
    return true
  }
  return (
    STANDALONE_CHECK_INTENT_RE.test(trimmed) &&
    !CODE_MODIFY_INTENT_RE.test(
      trimmed.replace(
        /(?:不要|禁止|不得|无需|不允许|请勿|别)\s*(?:修改|改动|编写|删除|改)\s*(?:任何)?(?:代码|文件)/gu,
        ''
      )
    )
  )
}

export function buildCrossAgentReferenceContext(
  referencedTasks: readonly {
    alias: string
    agent: string
    prompt: string
    lastSummary: string | null
    worktreePath: string | null
    branchName: string | null
  }[],
  readOnly: boolean
): string {
  if (referencedTasks.length === 0) {
    return ''
  }
  const blocks = referencedTasks.map((task) => {
    const lines = [
      `### 引用任务 @${task.alias} (${task.agent})`,
      `- 原始任务：${task.prompt}`,
      `- 工作目录：${task.worktreePath ?? '未分配'}`,
      `- 分支：${task.branchName ?? '无独立分支'}`,
      `- 最新结论摘要：${task.lastSummary ?? '（尚未生成摘要，请直接检查其工作目录改动）'}`
    ]
    return lines.join('\n')
  })
  const guard = readOnly
    ? '[只读核验约束] 本次为跨智能体核验任务，依据随附的 Git 快照和参考结论评审，只输出核验结论及建议。'
    : '[跨智能体参考上下文] 请结合以下被引用任务的结论继续执行。'
  return `${guard}\n\n${blocks.join('\n\n')}`
}
