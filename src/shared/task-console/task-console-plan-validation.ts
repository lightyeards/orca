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

function readJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

function planPayload(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value
  }
  if (object(value) && Object.hasOwn(value, 'tasks')) {
    if (Object.keys(value).length !== 1) {
      throw new TaskConsolePlanError('JSON 任务清单对象只能包含 tasks 字段。')
    }
    return value.tasks
  }
  return value
}

function isUnlabeledPlan(input: unknown): boolean {
  const rows = object(input) && Object.hasOwn(input, 'tasks') ? input.tasks : input
  return (
    Array.isArray(rows) &&
    rows.some(
      (row: unknown) =>
        object(row) &&
        (Object.hasOwn(row, 'acceptance') || Object.hasOwn(row, 'dependsOn')) &&
        (Object.hasOwn(row, 'profileId') ||
          (Object.hasOwn(row, 'id') && Object.hasOwn(row, 'description')))
    )
  )
}

function findInlinePlans(text: string): unknown[] {
  const candidates: unknown[] = []
  const stack: string[] = []
  let start = 0
  let quoted = false
  let escaped = false
  for (let index = 0; index < text.length; index++) {
    const ch = text[index]
    if (!stack.length) {
      if (ch === '[' || ch === '{') {
        start = index
        stack.push(ch === '[' ? ']' : '}')
      }
      continue
    }
    if (quoted) {
      if (escaped) {
        escaped = false
      } else if (ch === '\\') {
        escaped = true
      } else if (ch === '"') {
        quoted = false
      }
      continue
    }
    if (ch === '"') {
      quoted = true
    } else if (ch === '[' || ch === '{') {
      stack.push(ch === '[' ? ']' : '}')
    } else if (ch === ']' || ch === '}') {
      if (ch !== stack.pop()) {
        stack.length = 0
      } else if (!stack.length) {
        const value = readJson(text.slice(start, index + 1))
        const rowArray =
          Array.isArray(value) &&
          value.some(
            (item: unknown) => object(item) && ROW_FIELDS.some((key) => Object.hasOwn(item, key))
          )
        if (rowArray || (object(value) && Object.hasOwn(value, 'tasks'))) {
          candidates.push(value)
        }
      }
    }
  }
  return candidates
}

export function parseTaskConsolePlanOutput(text: string): TaskConsolePlanRow[] {
  if (text.length > 160_000) {
    throw new TaskConsolePlanError('规划模型输出过长。')
  }
  const direct = readJson(text)
  if (direct !== undefined) {
    return validateTaskConsolePlanRows(planPayload(direct))
  }
  const candidates: unknown[] = []
  const appendRaw = (prose: string): void => {
    for (const candidate of findInlinePlans(prose)) {
      candidates.push(candidate)
    }
  }
  const invalidJson = () => new TaskConsolePlanError('规划模型未返回有效的 JSON 任务清单。')
  const lines = /^ {0,3}(`{3,}|~{3,})([^\r\n]*)\r?$/gm
  let fence: { marker: string; language: string; start: number } | null = null
  let rawStart = 0
  for (const line of text.matchAll(lines)) {
    const [, marker, suffix] = line
    const end = line.index + line[0].length
    if (!fence) {
      appendRaw(text.slice(rawStart, line.index))
      fence = { marker, language: suffix.trim().toLowerCase(), start: end }
    } else if (
      marker[0] === fence.marker[0] &&
      marker.length >= fence.marker.length &&
      !suffix.trim()
    ) {
      if (fence.language === 'json' || fence.language === '') {
        const value = readJson(text.slice(fence.start, line.index))
        if (fence.language === 'json' && value === undefined) {
          throw invalidJson()
        }
        if (fence.language === 'json' || isUnlabeledPlan(value)) {
          candidates.push(value)
        }
      }
      fence = null
      rawStart = end
    }
  }
  if (fence) {
    throw invalidJson()
  }
  appendRaw(text.slice(rawStart))
  if (candidates.length > 1) {
    throw new TaskConsolePlanError('规划模型返回了多份 JSON 清单，请重新生成一份。')
  }
  if (!candidates.length) {
    throw invalidJson()
  }
  return validateTaskConsolePlanRows(planPayload(candidates[0]))
}
