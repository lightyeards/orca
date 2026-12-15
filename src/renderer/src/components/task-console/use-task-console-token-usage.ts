import { useEffect, useEffectEvent, useMemo, useRef } from 'react'
import { create } from 'zustand'
import { installWindowVisibilityInterval } from '@/lib/window-activity/window-visibility-interval'
import type { TaskConsoleTask } from '../../../../shared/task-console/task-console-types'
import type {
  TaskConsoleTokenHistory,
  TaskConsoleTokenSamples
} from '../../../../shared/task-console/task-console-token-usage'

const LIVE_INTERVAL_MS = 1000
// Let providers commit their final transcript rows, and batch turns that finish together.
const SETTLEMENT_DELAY_MS = 750

export const useTaskConsoleTokenHistory = create<Record<string, TaskConsoleTokenHistory>>(
  () => ({})
)
export const useTaskConsoleLiveTokenSamples = create<Record<string, TaskConsoleTokenSamples>>(
  () => ({})
)

function useTaskConsoleTokenHistoryRefresh(
  groupId: string,
  tasks: readonly TaskConsoleTask[]
): void {
  const submit = useRef<(tasks: readonly TaskConsoleTask[]) => void>(() => {})
  useEffect(() => {
    const refresh = window.api?.taskConsole?.refreshTokenHistory
    if (!refresh) {
      return
    }
    const revisions = new Map<string, { sessionId: string; settled: boolean; turns: number }>()
    const pending = new Set<string>()
    let timeout: ReturnType<typeof setTimeout> | undefined
    let inFlight = false
    let disposed = false

    const schedule = (): void => {
      if (!disposed && !inFlight && !timeout && pending.size > 0) {
        timeout = setTimeout(() => {
          timeout = undefined
          inFlight = true
          const taskIds = [...pending]
          pending.clear()
          void refresh({ groupId, taskIds })
            .then(
              (histories) => {
                if (!disposed) {
                  useTaskConsoleTokenHistory.setState(histories)
                }
              },
              () => {
                // Preserve persisted readings if the optional transcript refresh is unavailable.
              }
            )
            .finally(() => {
              inFlight = false
              schedule()
            })
        }, SETTLEMENT_DELAY_MS)
      }
    }

    submit.current = (nextTasks) => {
      for (const task of nextTasks) {
        if (task.sessionId) {
          const settled = task.status === 'completed' || task.status === 'error'
          const turns = Object.keys(task.executionTurnMs ?? {}).length
          const previous = revisions.get(task.id)
          if (
            previous?.sessionId !== task.sessionId ||
            (settled && (!previous.settled || turns !== previous.turns))
          ) {
            pending.add(task.id)
          }
          revisions.set(task.id, { sessionId: task.sessionId, settled, turns })
        }
      }
      schedule()
    }
    return () => {
      disposed = true
      clearTimeout(timeout)
      useTaskConsoleTokenHistory.setState({}, true)
    }
  }, [groupId])
  useEffect(() => submit.current(tasks), [groupId, tasks])
}

export function useTaskConsoleTokenUsage(
  groupId: string,
  tasks: readonly TaskConsoleTask[],
  visible: boolean
): void {
  useTaskConsoleTokenHistoryRefresh(groupId, tasks)
  const activeSessions = useMemo(
    () =>
      tasks.flatMap((task) =>
        !task.archived &&
        task.agent === 'codex' &&
        task.sessionId &&
        (task.status === 'running' || task.status === 'waiting_input')
          ? [task.sessionId]
          : []
      ),
    [tasks]
  )
  const hasActiveSessions = activeSessions.length > 0
  const getActiveSessions = useEffectEvent(() => activeSessions)
  useEffect(() => () => useTaskConsoleLiveTokenSamples.setState({}, true), [groupId])
  useEffect(() => {
    const readLiveTokens = window.api?.taskConsole?.readLiveTokens
    if (!visible || !hasActiveSessions || !readLiveTokens) {
      return
    }
    let disposed = false
    let inFlight = false
    const run = (): void => {
      if (inFlight) {
        return
      }
      inFlight = true
      void readLiveTokens(getActiveSessions())
        .then(
          (samples) => {
            if (!disposed) {
              useTaskConsoleLiveTokenSamples.setState((current) => {
                const changed = Object.entries(samples).filter(
                  ([id, usage]) => JSON.stringify(current[id]) !== JSON.stringify(usage)
                )
                return changed.length > 0 ? { ...current, ...Object.fromEntries(changed) } : current
              }, true)
            }
          },
          () => {}
        )
        .finally(() => {
          inFlight = false
        })
    }
    const stop = installWindowVisibilityInterval({
      run,
      intervalMs: LIVE_INTERVAL_MS,
      slowWhileUnfocused: true
    })
    return () => {
      disposed = true
      stop()
    }
  }, [groupId, hasActiveSessions, visible])
}
