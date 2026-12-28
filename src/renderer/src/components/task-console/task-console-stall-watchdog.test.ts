import { beforeEach, describe, expect, it } from 'vitest'
import {
  clampStallThresholdSec,
  clearTaskConsoleSessionActivity,
  evaluateStalledSessions,
  recordTaskConsoleSessionActivity,
  runTaskConsoleStallCheck,
  snoozeTaskConsoleSessionStall,
  stallEscalationId,
  useTaskConsoleStallWatchdogStore
} from './task-console-stall-watchdog'
import { useTaskConsoleStore } from './task-console-store'

describe('task-console silent stall watchdog', () => {
  beforeEach(() => {
    useTaskConsoleStallWatchdogStore.setState({ sessions: {}, stalledSessionIds: {} })
    useTaskConsoleStore.setState({ escalations: [] })
  })

  it('clamps stall thresholds safely within 60s..1800s', () => {
    expect(clampStallThresholdSec(undefined)).toBe(180)
    expect(clampStallThresholdSec(10)).toBe(60)
    expect(clampStallThresholdSec(5000)).toBe(1800)
    expect(clampStallThresholdSec(300)).toBe(300)
  })

  it('detects silent stalls, snoozes without false re-alerts, and auto-clears when new output arrives', () => {
    const start = 1_000_000
    recordTaskConsoleSessionActivity({
      sessionId: 'sess-1',
      groupId: 'tcg_demo',
      taskId: 'tct_1',
      alias: 'claudeds0001',
      fingerprint: 'items:2|turn:1',
      lastStepSummary: 'Run command · Get-ChildItem',
      now: start
    })

    expect(
      evaluateStalledSessions(
        useTaskConsoleStallWatchdogStore.getState().sessions,
        start + 120_000,
        180_000
      )
    ).toEqual([])

    runTaskConsoleStallCheck('tcg_demo', start + 185_000)
    const firstEscalation = useTaskConsoleStore
      .getState()
      .escalations.find((item) => item.id === stallEscalationId('sess-1'))
    expect(firstEscalation).toBeDefined()
    expect(firstEscalation?.kind).toBe('stall')
    expect(firstEscalation?.reason).toContain('Get-ChildItem')

    // Snoozing removes the escalation and blocks re-alerting during the snooze window.
    snoozeTaskConsoleSessionStall('sess-1', 300_000, start + 186_000)
    expect(useTaskConsoleStore.getState().escalations).toHaveLength(0)
    runTaskConsoleStallCheck('tcg_demo', start + 400_000)
    expect(useTaskConsoleStore.getState().escalations).toHaveLength(0)

    // After snooze expires, alert fires again if still silent.
    runTaskConsoleStallCheck('tcg_demo', start + 500_000)
    expect(useTaskConsoleStore.getState().escalations).toHaveLength(1)

    // New activity fingerprint immediately clears the stall escalation.
    recordTaskConsoleSessionActivity({
      sessionId: 'sess-1',
      groupId: 'tcg_demo',
      taskId: 'tct_1',
      alias: 'claudeds0001',
      fingerprint: 'items:3|turn:1',
      lastStepSummary: 'Edit file · foo.ts',
      now: start + 505_000
    })
    expect(useTaskConsoleStore.getState().escalations).toHaveLength(0)

    clearTaskConsoleSessionActivity('sess-1')
    expect(useTaskConsoleStallWatchdogStore.getState().sessions).toEqual({})
  })
})
