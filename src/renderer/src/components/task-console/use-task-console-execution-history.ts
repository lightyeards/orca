import { useEffect } from 'react'
import { taskConsoleSettledTurnUpdates } from './task-console-execution-time'
import { readTaskConsoleHistory } from './task-console-session-runtime'
import { useTaskConsoleStore } from './task-console-store'

/** Recover settled turns that ended while the collection was closed and fell outside the live window. */
export function useTaskConsoleExecutionHistory(
  taskId: string | undefined,
  sessionId: string,
  hasMoreHistory: boolean
): void {
  useEffect(() => {
    if (!taskId || !hasMoreHistory) {
      return
    }

    let cancelled = false
    const recover = async (): Promise<void> => {
      let page = await readTaskConsoleHistory(sessionId)
      const recovered = new Map<string, number>()
      while (!cancelled) {
        for (const [id, duration] of Object.entries(
          taskConsoleSettledTurnUpdates(sessionId, page.items, page.latestTurn, undefined)
        )) {
          // Prefer the newest page if an overlapping root turn is returned again.
          if (!recovered.has(id)) {
            recovered.set(id, duration)
          }
        }
        const oldest = page.window.oldest
        if (!page.hasOlder || !oldest) {
          break
        }
        const previous = await readTaskConsoleHistory(sessionId, oldest)
        if (!previous.window.oldest || previous.window.oldest.sequence >= oldest.sequence) {
          break
        }
        page = previous
      }
      const current = () =>
        useTaskConsoleStore
          .getState()
          .detail?.tasks.find((task) => task.id === taskId && task.sessionId === sessionId)
      const task = current()
      if (cancelled || !task) {
        return
      }
      const executionTurnMs = Object.fromEntries(
        [...recovered].filter(([id]) => task.executionTurnMs?.[id] === undefined)
      )
      if (Object.keys(executionTurnMs).length === 0) {
        return
      }
      const updated = await window.api.taskConsole.updateTask({
        taskId,
        expectedSessionId: sessionId,
        patch: { executionTurnMs }
      })
      if (!cancelled && updated && current()) {
        useTaskConsoleStore.getState().upsertTask(updated)
      }
    }
    // A missing historical page still leaves live and previously recorded timings available.
    void recover().catch(() => {})
    return () => {
      cancelled = true
    }
  }, [hasMoreHistory, sessionId, taskId])
}
