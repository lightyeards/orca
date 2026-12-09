export type TaskConsoleTokenUsage = {
  total: number
  input?: number
  output?: number
  cacheRead?: number
  cacheWrite?: number
}

/** Cumulative provider counters, keyed by provider and its native session ID. */
export type TaskConsoleTokenSamples = Record<string, TaskConsoleTokenUsage>

export type TaskConsoleTokenHistory = {
  previousSessionIds?: string[]
  samples?: TaskConsoleTokenSamples
  incomplete?: boolean
}

export function readTokenCount(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined
}

export function mergeTaskConsoleTokenSamples(
  saved: TaskConsoleTokenSamples | undefined,
  incoming: TaskConsoleTokenSamples
): TaskConsoleTokenSamples {
  const merged = { ...saved }
  for (const [key, sample] of Object.entries(incoming)) {
    const previous = merged[key]
    if (!previous || sample.total > previous.total) {
      merged[key] = sample
    } else if (sample.total === previous.total) {
      merged[key] = { ...previous, ...sample }
    }
  }
  return merged
}

export function sumTaskConsoleTokenSamples(
  samples: TaskConsoleTokenSamples
): TaskConsoleTokenUsage | null {
  const entries = Object.values(samples)
  if (entries.length === 0) {
    return null
  }
  const sum = (field: keyof TaskConsoleTokenUsage): number | undefined =>
    entries.every((entry) => entry[field] !== undefined)
      ? entries.reduce((total, entry) => total + (entry[field] ?? 0), 0)
      : undefined
  return {
    total: entries.reduce((total, entry) => total + entry.total, 0),
    input: sum('input'),
    output: sum('output'),
    cacheRead: sum('cacheRead'),
    cacheWrite: sum('cacheWrite')
  }
}
