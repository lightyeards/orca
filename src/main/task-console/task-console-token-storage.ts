import {
  mergeTaskConsoleTokenSamples,
  type TaskConsoleTokenHistory,
  type TaskConsoleTokenSamples
} from '../../shared/task-console/task-console-token-usage'
import type { TaskConsoleStore } from './task-console-db'
import type { TaskConsoleTask } from '../../shared/task-console/task-console-types'
import { taskConsoleGroups } from './task-console-groups'

export type TaskConsoleTokenHistoryUpdate = {
  taskId: string
  sessionId: string | null
  samples: TaskConsoleTokenSamples
  incomplete: boolean
}

export function taskConsoleTokenStorage(store: TaskConsoleStore) {
  const { db, persist } = store
  const { listGroupTasks } = taskConsoleGroups(store)
  return {
    saveTokenHistories(groupId: string, updates: TaskConsoleTokenHistoryUpdate[]) {
      const byId = new Map(updates.map((update) => [update.taskId, update]))
      const histories: Record<string, TaskConsoleTokenHistory> = {}
      const compare = (task: TaskConsoleTask): TaskConsoleTokenHistory | null => {
        const update = byId.get(task.id)
        if (!update || update.sessionId !== task.sessionId) {
          return null
        }
        const previous = task.tokenHistory
        const history = {
          ...previous,
          samples: mergeTaskConsoleTokenSamples(previous?.samples, update.samples),
          incomplete: update.incomplete
        }
        histories[task.id] = history
        return JSON.stringify(history) === JSON.stringify(previous ?? {}) ? null : history
      }

      if (db) {
        db.exec('BEGIN IMMEDIATE;')
        try {
          const write = db.prepare(
            'UPDATE task_console_tasks SET token_history_json = ? WHERE id = ?'
          )
          for (const task of listGroupTasks(groupId)) {
            const history = compare(task)
            if (history) {
              write.run(JSON.stringify(history), task.id)
            }
          }
          db.exec('COMMIT;')
        } catch (error) {
          db.exec('ROLLBACK;')
          throw error
        }
      } else {
        let changed = false
        for (const task of listGroupTasks(groupId)) {
          const history = compare(task)
          if (history) {
            task.tokenHistory = history
            changed = true
          }
        }
        if (changed) {
          persist()
        }
      }
      return histories
    }
  }
}
