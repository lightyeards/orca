import { createReadStream } from 'node:fs'
import { basename } from 'node:path'
import { createInterface } from 'node:readline'
import type { TaskConsoleTokenUsage } from '../../shared/task-console/task-console-token-usage'

export type TaskConsoleTokenFileSource = 'claude' | 'codex' | 'dsh'

function nonNegativeInt(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

async function forEachJsonlLine(filePath: string, onLine: (line: string) => void): Promise<void> {
  const stream = createReadStream(filePath, { encoding: 'utf8' })
  const reader = createInterface({ input: stream, crlfDelay: Infinity })
  try {
    for await (const line of reader) {
      if (line) {
        onLine(line)
      }
    }
  } finally {
    reader.close()
    stream.destroy()
  }
}

async function readClaudeTokens(
  filePath: string,
  nativeId: string
): Promise<TaskConsoleTokenUsage | undefined> {
  const fallbackSessionId = basename(filePath, '.jsonl')
  const byKey = new Map<
    string,
    { input: number; output: number; cacheRead: number; cacheWrite: number }
  >()
  let anonymousIndex = 0

  await forEachJsonlLine(filePath, (line) => {
    if (!line.includes('assistant')) {
      return
    }
    let parsed: Record<string, unknown> | null = null
    try {
      parsed = asRecord(JSON.parse(line))
    } catch {
      return
    }
    if (!parsed || parsed.type !== 'assistant') {
      return
    }
    const sessionId = typeof parsed.sessionId === 'string' ? parsed.sessionId : fallbackSessionId
    if (sessionId !== nativeId) {
      return
    }
    const message = asRecord(parsed.message)
    const usage = asRecord(message?.usage)
    if (!usage) {
      return
    }
    const input = nonNegativeInt(usage.input_tokens)
    const output = nonNegativeInt(usage.output_tokens)
    const cacheRead = nonNegativeInt(usage.cache_read_input_tokens)
    const cacheWrite = nonNegativeInt(usage.cache_creation_input_tokens)
    if (input + output + cacheRead + cacheWrite === 0) {
      return
    }
    const key =
      (typeof message?.id === 'string' && message.id) ||
      (typeof parsed.requestId === 'string' && parsed.requestId) ||
      (typeof parsed.uuid === 'string' && parsed.uuid) ||
      `anon:${++anonymousIndex}`
    const prev = byKey.get(key)
    if (prev) {
      prev.input = Math.max(prev.input, input)
      prev.output = Math.max(prev.output, output)
      prev.cacheRead = Math.max(prev.cacheRead, cacheRead)
      prev.cacheWrite = Math.max(prev.cacheWrite, cacheWrite)
    } else {
      byKey.set(key, { input, output, cacheRead, cacheWrite })
    }
  })

  const counts = { total: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }
  for (const row of byKey.values()) {
    counts.input += row.input
    counts.output += row.output
    counts.cacheRead += row.cacheRead
    counts.cacheWrite += row.cacheWrite
  }
  // Present all input tokens with cache reads and writes as subsets, matching Codex.
  counts.input += counts.cacheRead + counts.cacheWrite
  counts.total = counts.input + counts.output
  return counts.total > 0 ? counts : undefined
}

async function readCodexTokens(
  filePath: string,
  nativeId: string
): Promise<TaskConsoleTokenUsage | undefined> {
  let sessionId = basename(filePath, '.jsonl')
  let cumulative: TaskConsoleTokenUsage | null = null
  const summed = { total: 0, input: 0, output: 0, cacheRead: 0 }

  await forEachJsonlLine(filePath, (line) => {
    if (!line.includes('session_meta') && !line.includes('token_count')) {
      return
    }
    let parsed: Record<string, unknown> | null = null
    try {
      parsed = asRecord(JSON.parse(line))
    } catch {
      return
    }
    const payload = asRecord(parsed?.payload)
    if (!parsed || !payload) {
      return
    }
    if (parsed.type === 'session_meta' && typeof payload.id === 'string' && payload.id.trim()) {
      sessionId = payload.id.trim()
      return
    }
    if (parsed.type !== 'event_msg' || payload.type !== 'token_count') {
      return
    }
    const info = asRecord(payload.info)
    if (!info) {
      return
    }
    const totalUsage = asRecord(info.total_token_usage)
    if (totalUsage) {
      const input = nonNegativeInt(totalUsage.input_tokens)
      const output = nonNegativeInt(totalUsage.output_tokens)
      const cacheRead = nonNegativeInt(totalUsage.cached_input_tokens)
      const total = nonNegativeInt(totalUsage.total_tokens) || input + output
      if (total > 0) {
        cumulative = { total, input, output, cacheRead }
      }
      return
    }
    const lastUsage = asRecord(info.last_token_usage)
    if (lastUsage) {
      const input = nonNegativeInt(lastUsage.input_tokens)
      const output = nonNegativeInt(lastUsage.output_tokens)
      const cacheRead = nonNegativeInt(lastUsage.cached_input_tokens)
      const total = nonNegativeInt(lastUsage.total_tokens) || input + output
      summed.input += input
      summed.output += output
      summed.cacheRead += cacheRead
      summed.total += total
    }
  })

  if (sessionId !== nativeId) {
    return undefined
  }
  const usage = cumulative ?? (summed.total > 0 ? summed : undefined)
  return usage && usage.total > 0 ? usage : undefined
}

async function readDshTokens(filePath: string): Promise<TaskConsoleTokenUsage | undefined> {
  let total = 0
  await forEachJsonlLine(filePath, (line) => {
    if (!line.includes('assistant/message')) {
      return
    }
    let parsed: Record<string, unknown> | null = null
    try {
      parsed = asRecord(JSON.parse(line))
    } catch {
      return
    }
    if (!parsed || parsed.type !== 'assistant/message') {
      return
    }
    const data = asRecord(parsed.data) ?? parsed
    const usage = asRecord(data.usage)
    if (!usage) {
      return
    }
    const explicit =
      nonNegativeInt(usage.totalTokens) ||
      nonNegativeInt(usage.total_tokens) ||
      nonNegativeInt(usage.total)
    if (explicit > 0) {
      total += explicit
      return
    }
    const parts =
      nonNegativeInt(usage.inputTokens ?? usage.input_tokens ?? usage.input) +
      nonNegativeInt(usage.outputTokens ?? usage.output_tokens ?? usage.output) +
      nonNegativeInt(usage.cacheRead ?? usage.cache_read_input_tokens) +
      nonNegativeInt(usage.cacheWrite ?? usage.cache_creation_input_tokens)
    total += parts
  })
  return total > 0 ? { total } : undefined
}

export async function readTaskConsoleTokenFile(
  provider: TaskConsoleTokenFileSource,
  path: string,
  nativeId: string
): Promise<TaskConsoleTokenUsage | undefined> {
  switch (provider) {
    case 'claude':
      return readClaudeTokens(path, nativeId)
    case 'codex':
      return readCodexTokens(path, nativeId)
    case 'dsh':
      return readDshTokens(path)
  }
}
