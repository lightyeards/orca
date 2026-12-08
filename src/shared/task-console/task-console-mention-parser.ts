export type ParsedTaskConsoleInput =
  | {
      kind: 'spawn'
      /** Base agent id or custom profile handle (e.g. `claude`, `claude1`, `claude2`) */
      agent: string
      prompt: string
    }
  | {
      kind: 'followup'
      alias: string
      agent: string
      prompt: string
    }
  | {
      kind: 'route_suggest'
      prompt: string
    }
  | {
      kind: 'route_auto'
      prompt: string
    }
  | {
      kind: 'conflict'
      message: string
    }
  | {
      kind: 'master'
      prompt: string
    }

export type TaskConsoleAutocompleteItem = {
  mention: string
  kind: 'spawn' | 'followup' | 'route'
  agent: string
  label: string
  description: string
}

const LEADING_MENTION_RE = /^\s*@([a-zA-Z\u4e00-\u9fa5][a-zA-Z0-9_\-\u4e00-\u9fa5]*)(?:\s+([\s\S]*))?$/
/** Matches both `claude0001` and `claude1-0001` (for handles ending with a digit like `claude1`). */
const NUMBERED_ALIAS_RE = /^([a-zA-Z][a-zA-Z0-9_-]*?)(?:-)?(\d{4,})$/

const SUGGEST_TOKENS = new Set(['suggest', '智能建议'])
const AUTO_TOKENS = new Set(['auto', '全自动', '自动路由'])
const ANY_SUGGEST_RE = /(?:^|\s)@(?:suggest|智能建议)(?=\s|$)/i
const ANY_AUTO_RE = /(?:^|\s)@(?:auto|全自动|自动路由)(?=\s|$)/i

/**
 * Parse a composer message in the Master Console:
 * - `@suggest 任务A` / `@智能建议 任务A` -> suggest candidate agents via native Question Card
 * - `@auto 任务A` / `@全自动 任务A` -> automatically route & spawn the top candidate agent
 * - `@suggest` and `@auto` are mutually exclusive and rejected if both appear in one message
 * - `@claude 任务A` / `@claude1 任务A` -> spawn a new numbered agent instance
 * - `@claude0001 补充要求` / `@claude1-0001 补充要求` -> follow-up to existing instance
 * - plain text without `@` -> defaults to Master Console chat (or active routing mode switch)
 */
export function parseTaskConsoleInput(
  rawInput: string,
  existingAliases: readonly string[],
  knownAgents: readonly string[] = []
): ParsedTaskConsoleInput {
  const trimmed = rawInput.trim()
  if (!trimmed) {
    return { kind: 'master', prompt: '' }
  }

  // Enforce mutual exclusion: @suggest and @auto cannot coexist in the same command
  if (ANY_SUGGEST_RE.test(trimmed) && ANY_AUTO_RE.test(trimmed)) {
    return {
      kind: 'conflict',
      message: '「@suggest / @智能建议」与「@auto / @全自动」互斥，不能同时使用，请只保留一个指令。'
    }
  }

  const match = LEADING_MENTION_RE.exec(trimmed)
  if (!match) {
    return { kind: 'master', prompt: trimmed }
  }

  const token = match[1].toLowerCase()
  const prompt = (match[2] ?? '').trim()

  if (SUGGEST_TOKENS.has(token)) {
    return { kind: 'route_suggest', prompt }
  }
  if (AUTO_TOKENS.has(token)) {
    return { kind: 'route_auto', prompt }
  }

  const existingExact = existingAliases.find((alias) => alias.toLowerCase() === token)
  if (existingExact) {
    const aliasMatch = NUMBERED_ALIAS_RE.exec(existingExact)
    return {
      kind: 'followup',
      alias: existingExact,
      agent: aliasMatch ? aliasMatch[1].toLowerCase() : existingExact.toLowerCase(),
      prompt
    }
  }

  const normalizedKnown = knownAgents.map((a) => a.toLowerCase())
  if (normalizedKnown.includes(token)) {
    return { kind: 'spawn', agent: token, prompt }
  }

  const numberedMatch = NUMBERED_ALIAS_RE.exec(token)
  if (numberedMatch) {
    return {
      kind: 'followup',
      alias: token,
      agent: numberedMatch[1].toLowerCase(),
      prompt
    }
  }

  return { kind: 'spawn', agent: token, prompt }
}

/**
 * Allocate the next group-scoped 4-digit alias for an agent or custom profile handle:
 * - `claude` -> `claude0001`, `claude0002`
 * - `claude1` (ends with digit) -> `claude1-0001`, `claude1-0002`
 */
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

/**
 * Build a concise tab/card title from the user's task prompt.
 */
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

/**
 * Generate autocomplete candidates when typing `@...` in the Master Console composer.
 */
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

  // 0. Smart routing directives (mutually exclusive: @suggest vs @auto)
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
