import type { TaskConsolePlanRow } from './task-console-plan-types'

export class TaskConsolePlanError extends Error {
  constructor(
    message: string,
    readonly rowId?: string
  ) {
    super(message)
    this.name = 'TaskConsolePlanError'
  }
}

const MAX_ROWS = 24
const ROW_ID = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/
const ROW_FIELDS = ['id', 'description', 'profileId', 'acceptance', 'dependsOn']

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

export function readTaskConsolePlanString(value: unknown, max: number): string | null {
  const result = typeof value === 'string' ? value.trim() : ''
  if (!result || result.length > max) {
    return null
  }
  return Array.from(result).some((character) => {
    const code = character.charCodeAt(0)
    return (code < 32 && code !== 9 && code !== 10 && code !== 13) || code === 127
  })
    ? null
    : result
}

export function validateTaskConsolePlanRows(input: unknown): TaskConsolePlanRow[] {
  if (!Array.isArray(input) || !input.length || input.length > MAX_ROWS) {
    throw new TaskConsolePlanError('编排清单必须包含 1 到 24 项任务。')
  }
  const byId = new Map<string, TaskConsolePlanRow>()
  for (const raw of input) {
    if (
      !object(raw) ||
      Object.keys(raw).length !== ROW_FIELDS.length ||
      ROW_FIELDS.some((field) => !Object.hasOwn(raw, field))
    ) {
      throw new TaskConsolePlanError('编排条目包含缺失或未知字段。')
    }
    const id = readTaskConsolePlanString(raw.id, 64)
    if (!id || !ROW_ID.test(id) || Object.hasOwn(Object.prototype, id) || byId.has(id)) {
      throw new TaskConsolePlanError('编排条目 ID 无效或重复。', id ?? undefined)
    }
    const description = readTaskConsolePlanString(raw.description, 4000)
    const acceptance = readTaskConsolePlanString(raw.acceptance, 2000)
    const profileId = readTaskConsolePlanString(raw.profileId, 200)
    if (!description || !acceptance || !profileId || /\s/.test(profileId)) {
      throw new TaskConsolePlanError('请填写任务描述、Agent 预设和验收条件。', id)
    }
    if (!Array.isArray(raw.dependsOn) || raw.dependsOn.length >= MAX_ROWS) {
      throw new TaskConsolePlanError('编排依赖必须是任务 ID 列表。', id)
    }
    const dependsOn = raw.dependsOn.map((item: unknown) => {
      if (typeof item !== 'string' || !ROW_ID.test(item)) {
        throw new TaskConsolePlanError('依赖项的任务 ID 无效。', id)
      }
      return item
    })
    if (new Set(dependsOn).size !== dependsOn.length) {
      throw new TaskConsolePlanError('同一个前置任务不能重复引用。', id)
    }
    byId.set(id, { id, description, profileId, acceptance, dependsOn })
  }

  const visiting = new Set<string>()
  const visited = new Set<string>()
  function visit(id: string): void {
    if (visited.has(id)) {
      return
    }
    visiting.add(id)
    for (const dependency of byId.get(id)?.dependsOn ?? []) {
      if (!byId.has(dependency)) {
        throw new TaskConsolePlanError(`找不到依赖任务 ${dependency}。`, id)
      }
      if (visiting.has(dependency)) {
        throw new TaskConsolePlanError(`任务 ${id} 与 ${dependency} 形成循环依赖。`, id)
      }
      visit(dependency)
    }
    visiting.delete(id)
    visited.add(id)
  }
  for (const id of byId.keys()) {
    visit(id)
  }
  return [...byId.values()]
}

export function parseTaskConsolePlanOutput(text: string): TaskConsolePlanRow[] {
  if (text.length > 160_000) {
    throw new TaskConsolePlanError('规划模型输出过长。')
  }
  const trimmed = text.trim()
  const fenced = /^```(?:json)?\s*\r?\n([\s\S]*?)\r?\n```$/i.exec(trimmed)
  let parsed: unknown
  try {
    parsed = JSON.parse(fenced?.[1] ?? trimmed)
  } catch {
    throw new TaskConsolePlanError('规划模型未返回有效的 JSON 任务清单。')
  }
  return validateTaskConsolePlanRows(parsed)
}
