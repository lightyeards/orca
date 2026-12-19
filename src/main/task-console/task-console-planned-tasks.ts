import { isDeletedTask } from './task-console-task-deletion'
import { createHash, randomUUID } from 'node:crypto'
import {
  allocateNextAgentAlias,
  deriveTaskTitle
} from '../../shared/task-console/task-console-mention-parser'
import type {
  CreateTaskConsoleTaskInput,
  TaskConsoleTask
} from '../../shared/task-console/task-console-types'
import type { TaskConsoleStore } from './task-console-db'
import { mapTask, type TaskRow } from './task-console-db-schema'

const SUGGESTION_DISPATCH_KEY = /^suggestion:[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/

function plannedTaskId(groupId: string, dispatchKey: string): string {
  return `tct_plan_${createHash('sha256')
    .update(JSON.stringify([groupId, dispatchKey]))
    .digest('hex')
    .slice(0, 32)}`
}

export function taskConsolePlannedTasks(
  store: TaskConsoleStore,
  insertTask: (input: CreateTaskConsoleTaskInput, id: string) => TaskConsoleTask
) {
  const { db, snapshot } = store
  function createTask(input: CreateTaskConsoleTaskInput): TaskConsoleTask {
    const retired = db
      ? db
          .prepare('SELECT alias FROM task_console_deleted_tasks WHERE group_id=?')
          .all(input.groupId)
          .map((row) => String(row.alias))
      : (snapshot.deletedTasks ?? []).filter((t) => t.groupId === input.groupId).map((t) => t.alias)
    if (!input.dispatchKey) {
      if (retired.includes(input.alias)) {
        const handle = input.plannedAliasHandle ?? input.alias.replace(/-?\d{4,}$/, '')
        const live = db
          ? db
              .prepare('SELECT alias FROM task_console_tasks WHERE group_id=?')
              .all(input.groupId)
              .map((row) => String(row.alias))
          : snapshot.tasks.filter((t) => t.groupId === input.groupId).map((t) => t.alias)
        const alias = allocateNextAgentAlias(handle, [...live, ...retired])
        return insertTask(
          {
            ...input,
            alias,
            title: deriveTaskTitle(alias, input.prompt || input.title),
            tabId: `tc_tab_${input.groupId}_${alias}`
          },
          `tct_${randomUUID().slice(0, 8)}`
        )
      }
      return insertTask(input, `tct_${randomUUID().slice(0, 8)}`)
    }
    if (typeof input.dispatchKey !== 'string' || input.dispatchKey.length > 160) {
      throw new Error('编排条目 ID 无效。')
    }
    const id = plannedTaskId(input.groupId, input.dispatchKey)
    if (isDeletedTask(store, input.groupId, id)) {
      throw new Error('此编排任务已删除，请重新编排。')
    }
    if (!db) {
      const prior = snapshot.tasks.find((task) => task.id === id)
      if (prior) {
        return checkDispatchIdentity(prior, input)
      }
      return insertPlannedTask(
        input,
        id,
        snapshot.tasks
          .filter((task) => task.groupId === input.groupId)
          .map((task) => task.alias)
          .concat(retired)
      )
    }
    db.exec('BEGIN IMMEDIATE;')
    try {
      const prior = findPlannedTask(input.groupId, input.dispatchKey)
      const task = prior
        ? checkDispatchIdentity(prior, input)
        : insertPlannedTask(
            input,
            id,
            db
              .prepare('SELECT alias FROM task_console_tasks WHERE group_id = ?')
              .all(input.groupId)
              .map((entry) => String(entry.alias))
              .concat(retired)
          )
      db.exec('COMMIT;')
      return task
    } catch (error) {
      db.exec('ROLLBACK;')
      throw error
    }
  }

  function findPlannedTask(groupId: string, dispatchKey: string): TaskConsoleTask | null {
    if (typeof dispatchKey !== 'string' || dispatchKey.length > 160) {
      throw new Error('编排条目 ID 无效。')
    }
    const id = plannedTaskId(groupId, dispatchKey)
    if (!db) {
      return snapshot.tasks.find((task) => task.groupId === groupId && task.id === id) ?? null
    }
    const row = db
      .prepare('SELECT * FROM task_console_tasks WHERE group_id = ? AND id = ?')
      .get(groupId, id)
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: only the task table is selected.
    return row ? mapTask(row as TaskRow) : null
  }

  function checkDispatchIdentity(
    task: TaskConsoleTask,
    input: CreateTaskConsoleTaskInput
  ): TaskConsoleTask {
    if (
      task.groupId !== input.groupId ||
      task.profileId !== (input.profileId ?? null) ||
      task.agent !== input.agent ||
      task.taskKind !== (input.taskKind ?? 'work') ||
      task.prompt !== input.prompt
    ) {
      throw new Error('此派发请求已绑定其他任务，停止以免重复派发。')
    }
    return task
  }

  function insertPlannedTask(
    input: CreateTaskConsoleTaskInput,
    id: string,
    aliases: string[]
  ): TaskConsoleTask {
    const identifiedSuggestion = SUGGESTION_DISPATCH_KEY.test(input.dispatchKey ?? '')
    if ((!input.profileId && !identifiedSuggestion) || !/^[a-z0-9_-]+$/.test(input.alias)) {
      throw new Error('编排任务需要有效的 Agent 预设。')
    }
    let alias = input.alias
    if (aliases.includes(alias)) {
      const handle = input.plannedAliasHandle
      if (!handle || !/^[a-z0-9_-]+$/.test(handle)) {
        throw new Error('编排任务编号已被使用，请重试。')
      }
      alias = allocateNextAgentAlias(handle, aliases)
    }
    return insertTask(
      {
        ...input,
        alias,
        title:
          alias === input.alias ? input.title : deriveTaskTitle(alias, input.prompt || '图片任务'),
        tabId: `tc_tab_${input.groupId}_${alias}`
      },
      id
    )
  }

  return { createTask, findPlannedTask }
}
