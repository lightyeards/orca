import type { TaskConsolePendingPrompt } from '../../../../shared/task-console/task-console-types'

export type TaskConsoleDiscussionRunPhase =
  | { kind: 'preparing-context' }
  | { kind: 'waiting-approval'; title: string }
  | { kind: 'waiting-answer'; title: string }
  | { kind: 'activity'; text: string }
  | { kind: 'responding' }

export function resolveTaskConsoleDiscussionRunPhase(input: {
  busyDistill: boolean
  active: boolean
  waitingPrompt?: TaskConsolePendingPrompt | null
  activityText?: string | null
}): TaskConsoleDiscussionRunPhase | null {
  if (input.busyDistill) {
    return { kind: 'preparing-context' }
  }
  const waiting = input.waitingPrompt
  if (waiting) {
    if (waiting.kind === 'approval') {
      return {
        kind: 'waiting-approval',
        title: waiting.approval?.title.trim() || waiting.sourceLabel
      }
    }
    return {
      kind: 'waiting-answer',
      title: waiting.questions[0]?.question.trim() || waiting.sourceLabel
    }
  }
  if (!input.active) {
    return null
  }
  const activity = input.activityText?.trim()
  return activity ? { kind: 'activity', text: activity } : { kind: 'responding' }
}

export function formatTaskConsoleDiscussionElapsed(
  now: number,
  startedAt: number | undefined
): string | null {
  if (!Number.isFinite(now) || startedAt === undefined || !Number.isFinite(startedAt)) {
    return null
  }
  if (startedAt <= 0 || now < startedAt) {
    return null
  }
  const seconds = Math.floor((now - startedAt) / 1000)
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const remainder = seconds % 60
  const pad = (value: number): string => String(value).padStart(2, '0')
  return hours > 0
    ? `${hours}:${pad(minutes)}:${pad(remainder)}`
    : `${pad(minutes)}:${pad(remainder)}`
}
