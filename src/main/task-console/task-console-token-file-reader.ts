import { stat } from 'node:fs/promises'
import type { TaskConsoleTokenUsage } from '../../shared/task-console/task-console-token-usage'
import { parseDshSessionFile } from '../ai-vault/scanners/dsh/session-scanner-dsh-parser'
import { parseClaudeUsageFile } from '../claude-usage/transcript-record-parser'
import { parseCodexUsageFile } from '../codex-usage/codex-rollout-file-parse'

export type TaskConsoleTokenFileSource = 'claude' | 'codex' | 'dsh'

export async function readTaskConsoleTokenFile(
  provider: TaskConsoleTokenFileSource,
  path: string,
  nativeId: string
): Promise<TaskConsoleTokenUsage | undefined> {
  switch (provider) {
    case 'claude': {
      const counts = { total: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }
      for (const turn of await parseClaudeUsageFile(path)) {
        if (turn.sessionId === nativeId) {
          counts.input += turn.inputTokens
          counts.output += turn.outputTokens
          counts.cacheRead += turn.cacheReadTokens
          counts.cacheWrite += turn.cacheWriteTokens
        }
      }
      // Like Codex, present all input tokens with cache reads and writes as subsets.
      counts.input += counts.cacheRead + counts.cacheWrite
      counts.total = counts.input + counts.output
      return counts.total > 0 ? counts : undefined
    }
    case 'codex': {
      const rollout = await parseCodexUsageFile(path, () => null)
      const usage = rollout.sessions.find((session) => session.sessionId === nativeId)
      return usage && usage.totalTokens > 0
        ? {
            total: usage.totalTokens,
            input: usage.totalInputTokens,
            output: usage.totalOutputTokens,
            cacheRead: usage.totalCachedInputTokens
          }
        : undefined
    }
    case 'dsh': {
      const { mtimeMs } = await stat(path)
      const usage = await parseDshSessionFile({
        path,
        mtimeMs,
        modifiedAt: new Date(mtimeMs).toISOString()
      })
      return usage && usage.totalTokens > 0 ? { total: usage.totalTokens } : undefined
    }
  }
}
