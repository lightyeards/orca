export type ParsedTaskConsoleInput =
  | {
      kind: 'spawn'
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
      kind: 'master'
      prompt: string
    }

export type TaskConsoleAutocompleteItem = {
  mention: string
  kind: 'spawn' | 'followup'
  agent: string
  label: string
  description: string
}

const LEADING_MENTION_RE = /^\s*@([a-zA-Z][a-zA-Z0-9_-]*)(?:\s+([\s\S]*))?$/
const NUMBERED_ALIAS_RE = /^([a-zA-Z][a-zA-Z0-9_-]*?)(\d{4,})$/

/**
 * Parse a composer message in the Master Console:
 * - `@claude 任务A` -> spawn a new agent instance (e.g. claude0001)
 * - `@claude0001 补充要求` -> route follow-up to existing numbered instance
 * - `没有@的内容` -> send directly to the Master Console's own model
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

  const match = LEADING_MENTION_RE.exec(trimmed)
  if (!match) {
    return { kind: 'master', prompt: trimmed }
  }

  const token = match[1].toLowerCase()
  const prompt = (match[2] ?? '').trim()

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

  const numberedMatch = NUMBERED_ALIAS_RE.exec(token)
  if (numberedMatch) {
    return {
      kind: 'followup',
      alias: token,
      agent: numberedMatch[1].toLowerCase(),
      prompt
    }
  }

  const normalizedKnown = knownAgents.map((a) => a.toLowerCase())
  if (normalizedKnown.length > 0 && !normalizedKnown.includes(token)) {
    // Unknown @mention falls through to spawn only if it looks like an agent id;
    // keep behavior predictable by spawning with normalized token when explicitly prefixed with @.
    return { kind: 'spawn', agent: token, prompt }
  }

  return { kind: 'spawn', agent: token, prompt }
}

/**
 * Allocate the next group-scoped 4-digit alias for an agent, e.g.:
 * allocateNextAgentAlias('claude', []) -> 'claude0001'
 * allocateNextAgentAlias('claude', ['claude0001', 'codex0001']) -> 'claude0002'
 */
export function allocateNextAgentAlias(agent: string, existingAliases: readonly string[]): string {
  const normalizedAgent = agent.trim().toLowerCase()
  let maxNumber = 0
  for (const alias of existingAliases) {
    const match = NUMBERED_ALIAS_RE.exec(alias.trim().toLowerCase())
    if (match && match[1] === normalizedAgent) {
      const num = Number.parseInt(match[2], 10)
      if (!Number.isNaN(num) && num > maxNumber) {
        maxNumber = num
      }
    }
  }
  const nextNumber = String(maxNumber + 1).padStart(4, '0')
  return `${normalizedAgent}${nextNumber}`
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
  existingTasks: readonly { alias: string; agent: string; title: string; status: string }[]
): TaskConsoleAutocompleteItem[] {
  const q = query.trim().toLowerCase()
  const items: TaskConsoleAutocompleteItem[] = []

  for (const task of existingTasks) {
    if (!q || task.alias.toLowerCase().includes(q) || task.title.toLowerCase().includes(q)) {
      items.push({
        mention: `@${task.alias}`,
        kind: 'followup',
        agent: task.agent,
        label: `@${task.alias}`,
        description: `继续引导 · ${task.title} (${task.status})`
      })
    }
  }

  for (const agent of availableAgents) {
    const normalized = agent.toLowerCase()
    if (!q || normalized.includes(q)) {
      items.push({
        mention: `@${normalized}`,
        kind: 'spawn',
        agent: normalized,
        label: `@${normalized}`,
        description: `新建独立 Worktree 与任务标签页`
      })
    }
  }

  return items
}
