import { useEffect } from 'react'
import { create } from 'zustand'
import { installWindowVisibilityInterval } from '@/lib/window-activity/window-visibility-interval'
import { cancelTaskConsoleTurn } from './task-console-session-runtime'
import { useTaskConsoleStore } from './task-console-store'

export const DEFAULT_STALL_THRESHOLD_SEC = 180
export const STALL_SNOOZE_MS = 5 * 60_000
const WATCHDOG_INTERVAL_MS = 10_000

export type TaskConsoleSessionActivity = {
  sessionId: string
  groupId: string
  taskId: string | null
  alias: string
  fingerprint: string
  lastActivityAt: number
  lastStepSummary: string | null
  snoozeUntil: number
  alertedForActivityAt: number | null
}

type StallWatchdogStore = {
  sessions: Record<string, TaskConsoleSessionActivity>
  stalledSessionIds: Record<string, number>
}

export const useTaskConsoleStallWatchdogStore = create<StallWatchdogStore>(() => ({
  sessions: {},
  stalledSessionIds: {}
}))

export function clampStallThresholdSec(value?: number): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(60, Math.min(1800, Math.floor(value)))
    : DEFAULT_STALL_THRESHOLD_SEC
}

export function stallEscalationId(sessionId: string): string {
  return `stall:${sessionId}`
}

export function evaluateStalledSessions(
  sessions: Readonly<Record<string, TaskConsoleSessionActivity>>,
  now: number,
  thresholdMs: number
): TaskConsoleSessionActivity[] {
  const stalled: TaskConsoleSessionActivity[] = []
  for (const session of Object.values(sessions)) {
    if (now < session.snoozeUntil) {
      continue
    }
    if (now - session.lastActivityAt >= thresholdMs) {
      stalled.push(session)
    }
  }
  return stalled
}

export function recordTaskConsoleSessionActivity(input: {
  sessionId: string
  groupId: string
  taskId: string | null
  alias: string
  fingerprint: string
  lastStepSummary?: string | null
  now?: number
}): void {
  const now = input.now ?? Date.now()
  let clearedAlert = false
  useTaskConsoleStallWatchdogStore.setState((state) => {
    const prev = state.sessions[input.sessionId]
    if (prev && prev.fingerprint === input.fingerprint) {
      if (prev.lastStepSummary === (input.lastStepSummary ?? null)) {
        return state
      }
      return {
        sessions: {
          ...state.sessions,
          [input.sessionId]: {
            ...prev,
            lastStepSummary: input.lastStepSummary ?? null
          }
        }
      }
    }
    if (prev && prev.alertedForActivityAt !== null) {
      clearedAlert = true
    }
    const nextStalled = { ...state.stalledSessionIds }
    delete nextStalled[input.sessionId]
    return {
      sessions: {
        ...state.sessions,
        [input.sessionId]: {
          sessionId: input.sessionId,
          groupId: input.groupId,
          taskId: input.taskId,
          alias: input.alias,
          fingerprint: input.fingerprint,
          lastActivityAt: now,
          lastStepSummary: input.lastStepSummary ?? null,
          snoozeUntil: 0,
          alertedForActivityAt: null
        }
      },
      stalledSessionIds: nextStalled
    }
  })
  if (clearedAlert) {
    useTaskConsoleStore.getState().resolveEscalation(stallEscalationId(input.sessionId))
  }
}

export async function stopTaskConsoleSessionTurn(sessionId: string): Promise<boolean> {
  const cancelled = await cancelTaskConsoleTurn(sessionId)
  clearTaskConsoleSessionActivity(sessionId)
  return cancelled
}

export function clearTaskConsoleSessionActivity(sessionId: string): void {
  let hadSession = false
  useTaskConsoleStallWatchdogStore.setState((state) => {
    if (!(sessionId in state.sessions) && !(sessionId in state.stalledSessionIds)) {
      return state
    }
    hadSession = true
    const nextSessions = { ...state.sessions }
    delete nextSessions[sessionId]
    const nextStalled = { ...state.stalledSessionIds }
    delete nextStalled[sessionId]
    return { sessions: nextSessions, stalledSessionIds: nextStalled }
  })
  if (hadSession) {
    useTaskConsoleStore.getState().resolveEscalation(stallEscalationId(sessionId))
  }
}

export function snoozeTaskConsoleSessionStall(
  sessionId: string,
  snoozeMs = STALL_SNOOZE_MS,
  now = Date.now()
): void {
  useTaskConsoleStallWatchdogStore.setState((state) => {
    const prev = state.sessions[sessionId]
    const nextStalled = { ...state.stalledSessionIds }
    delete nextStalled[sessionId]
    if (!prev) {
      return { stalledSessionIds: nextStalled }
    }
    return {
      sessions: {
        ...state.sessions,
        [sessionId]: {
          ...prev,
          snoozeUntil: now + snoozeMs,
          alertedForActivityAt: null
        }
      },
      stalledSessionIds: nextStalled
    }
  })
  useTaskConsoleStore.getState().resolveEscalation(stallEscalationId(sessionId))
}

function formatSilentMinutes(ms: number): string {
  const mins = Math.max(1, Math.round(ms / 60_000))
  return `${mins} 分钟`
}

export function runTaskConsoleStallCheck(groupId: string, now = Date.now()): void {
  const consoleStore = useTaskConsoleStore.getState()
  const thresholdMs = clampStallThresholdSec(consoleStore.routingConfig.stallThresholdSec) * 1000
  const watchdogState = useTaskConsoleStallWatchdogStore.getState()
  const stalled = evaluateStalledSessions(watchdogState.sessions, now, thresholdMs).filter(
    (entry) => entry.groupId === groupId
  )
  if (stalled.length === 0) {
    return
  }
  for (const entry of stalled) {
    useTaskConsoleStallWatchdogStore.setState((state) => {
      const current = state.sessions[entry.sessionId]
      if (!current) {
        return state
      }
      return {
        sessions: {
          ...state.sessions,
          [entry.sessionId]: {
            ...current,
            alertedForActivityAt: current.lastActivityAt
          }
        },
        stalledSessionIds: {
          ...state.stalledSessionIds,
          [entry.sessionId]: current.lastActivityAt
        }
      }
    })
    if (entry.alertedForActivityAt === entry.lastActivityAt) {
      continue
    }
    const silentLabel = formatSilentMinutes(now - entry.lastActivityAt)
    const targetLabel = entry.taskId ? `@${entry.alias}` : '主控模型'
    consoleStore.pushEscalation({
      id: stallEscalationId(entry.sessionId),
      groupId: entry.groupId,
      kind: 'stall',
      sourceAlias: entry.alias,
      sourceTaskId: entry.taskId,
      sessionId: entry.sessionId,
      title: `${targetLabel} 疑似卡顿（已静默 ${silentLabel}）`,
      reason: entry.lastStepSummary
        ? `${targetLabel} 已超过 ${silentLabel} 没有任何新输出或工具进展，最后停留在：${entry.lastStepSummary}`
        : `${targetLabel} 已超过 ${silentLabel} 没有任何新输出或工具进展（可能命令挂起或等待外部响应）。`,
      question: '需要立即中断当前执行、换指示续跑，还是继续等待？',
      options: [
        {
          id: 'cancel_turn',
          label: '中断当前执行（保留已有 Worktree 进度）',
          description: '优雅终止本轮运行，不丢失已改动的文件。',
          action: 'cancel-turn'
        },
        {
          id: 'snooze_stall',
          label: '继续等待（5 分钟后再提醒）',
          description: '若正在执行耗时编译或测试，可延迟本次提醒避免误杀。',
          action: 'snooze-stall'
        },
        ...(entry.taskId
          ? [
              {
                id: 'open_chat',
                label: `去 @${entry.alias} 聊天窗查看实时输出`,
                action: 'open-chat' as const
              }
            ]
          : [])
      ],
      createdAt: now
    })
  }
}

export function useTaskConsoleStallWatchdog(groupId: string | null): void {
  const hasActiveSessions = useTaskConsoleStallWatchdogStore(
    (state) => Object.keys(state.sessions).length > 0
  )

  useEffect(() => {
    if (!groupId || !hasActiveSessions) {
      return
    }
    runTaskConsoleStallCheck(groupId)
    return installWindowVisibilityInterval({
      run: () => runTaskConsoleStallCheck(groupId),
      intervalMs: WATCHDOG_INTERVAL_MS,
      slowWhileUnfocused: false
    })
  }, [groupId, hasActiveSessions])
}
