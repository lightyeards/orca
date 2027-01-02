import type { TaskConsoleTask } from '../../shared/task-console/task-console-types'
import {
  mergeTaskConsoleTokenSamples,
  readTokenCount,
  type TaskConsoleTokenSamples
} from '../../shared/task-console/task-console-token-usage'
import { getCodexLiveThreadTokenUsage } from '../codex/structured/journal/codex-live-thread-token-usage'
import { peekOpenedAgentSessionRecordStore } from '../runtime/agent-session/records/agent-session-record-store-slot'
import type { TaskConsoleTokenHistoryUpdate } from './task-console-token-storage'

const READ_CONCURRENCY = 4

function sampleKey(provider: string, nativeId: string): string {
  return JSON.stringify([provider, nativeId])
}

export function readTaskConsoleLiveTokens(
  sessionIds: readonly string[]
): Record<string, TaskConsoleTokenSamples> {
  const store = peekOpenedAgentSessionRecordStore()
  const result: Record<string, TaskConsoleTokenSamples> = {}
  for (const sessionId of sessionIds) {
    const record = store?.getRecord(sessionId)
    if (record?.provider !== 'codex') {
      continue
    }
    const samples: TaskConsoleTokenSamples = {}
    for (const { handle } of record.providerHandleChain) {
      if (handle.agent === 'codex') {
        const sample = getCodexLiveThreadTokenUsage(handle.nativeId)
        if (sample) {
          samples[sampleKey(handle.agent, handle.nativeId)] = sample
        }
      }
    }
    if (Object.keys(samples).length > 0) {
      result[sessionId] = samples
    }
  }
  return result
}

function taskSessionIds(task: TaskConsoleTask): Set<string> {
  const ids = new Set<string>()
  if (task.sessionId) {
    ids.add(task.sessionId)
  }
  for (const id of task.tokenHistory?.previousSessionIds ?? []) {
    ids.add(id)
  }
  // Earlier builds kept the old session in per-turn timings after a model handoff.
  for (const key of Object.keys(task.executionTurnMs ?? {})) {
    try {
      const parts: unknown = JSON.parse(key)
      if (Array.isArray(parts) && typeof parts[0] === 'string') {
        ids.add(parts[0])
      }
    } catch {
      // Ignore an invalid legacy timing key.
    }
  }
  return ids
}

async function collectTaskTokens(
  baseDir: string,
  task: TaskConsoleTask
): Promise<TaskConsoleTokenHistoryUpdate> {
  const { readTaskConsoleTranscriptTokens } = await import('./task-console-token-transcripts')
  const store = peekOpenedAgentSessionRecordStore()
  const ids = taskSessionIds(task)
  const updates: TaskConsoleTokenSamples = {}
  const seen = new Set<string>()
  let incomplete = ids.size === 0
  for (const id of ids) {
    const record = store?.getRecord(id)
    if (!record || record.providerHandleChain.length === 0) {
      incomplete = true
      continue
    }
    for (const { handle } of record.providerHandleChain.toReversed()) {
      const key = sampleKey(handle.agent, handle.nativeId)
      if (seen.has(key)) {
        continue
      }
      seen.add(key)
      const previous = task.tokenHistory?.samples?.[key]
      // An outgoing session's settled snapshot stays valid after a switch creates a new session.
      if (id !== task.sessionId && previous && !task.tokenHistory?.incomplete) {
        continue
      }
      const live =
        handle.agent === 'codex' ? getCodexLiveThreadTokenUsage(handle.nativeId) : undefined
      const history = await readTaskConsoleTranscriptTokens(
        baseDir,
        record,
        handle.agent,
        handle.nativeId,
        task.worktreePath ?? ''
      ).catch(() => undefined)
      if (history && readTokenCount(history.total) !== undefined) {
        updates[key] = history
      }
      if (live) {
        Object.assign(updates, mergeTaskConsoleTokenSamples(updates, { [key]: live }))
      }
      if (!updates[key] && !previous) {
        incomplete = true
      }
    }
  }
  return { taskId: task.id, sessionId: task.sessionId, samples: updates, incomplete }
}

export async function collectTaskConsoleTokenHistories(
  baseDir: string,
  tasks: TaskConsoleTask[]
): Promise<TaskConsoleTokenHistoryUpdate[]> {
  const updates: TaskConsoleTokenHistoryUpdate[] = []
  for (let i = 0; i < tasks.length; i += READ_CONCURRENCY) {
    updates.push(
      ...(await Promise.all(
        tasks.slice(i, i + READ_CONCURRENCY).map((task) => collectTaskTokens(baseDir, task))
      ))
    )
  }
  return updates
}
