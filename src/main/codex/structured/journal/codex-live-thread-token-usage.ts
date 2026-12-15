import {
  readTokenCount,
  type TaskConsoleTokenUsage
} from '../../../../shared/task-console/task-console-token-usage'
import { readRecord } from '../../app-server/codex-item-field-readers'
import { readCodexThreadTokenTotal } from '../background-work/codex-subagent-activity'

const MAX_LIVE_THREADS = 512
const samples = new Map<string, TaskConsoleTokenUsage>()

export function recordCodexLiveThreadTokenUsage(params: unknown): void {
  const usage = readCodexThreadTokenTotal(params)
  if (!usage || readTokenCount(usage.totalTokens) === undefined || usage.totalTokens === 0) {
    return
  }
  const previous = samples.get(usage.threadId)
  if (previous && previous.total > usage.totalTokens) {
    return
  }
  const totals = readRecord(readRecord(readRecord(params).tokenUsage).total)
  const input = readTokenCount(totals.inputTokens)
  const output = readTokenCount(totals.outputTokens)
  const cacheRead = readTokenCount(totals.cachedInputTokens)
  samples.delete(usage.threadId)
  samples.set(usage.threadId, {
    ...(previous?.total === usage.totalTokens ? previous : undefined),
    total: usage.totalTokens,
    ...(input === undefined ? {} : { input }),
    ...(output === undefined ? {} : { output }),
    ...(cacheRead === undefined ? {} : { cacheRead })
  })
  const oldest = samples.keys().next()
  if (samples.size > MAX_LIVE_THREADS && !oldest.done) {
    samples.delete(oldest.value)
  }
}

export function getCodexLiveThreadTokenUsage(threadId: string): TaskConsoleTokenUsage | undefined {
  return samples.get(threadId)
}
