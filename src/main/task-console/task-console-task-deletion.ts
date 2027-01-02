import type { TaskConsoleStore } from './task-console-db'

// Keep only identity so an old mention, plan or Git branch cannot bind to a new task.
export function isDeletedTask(
  { db, snapshot }: TaskConsoleStore,
  groupId: string,
  taskId: string
): boolean {
  return db
    ? Boolean(
        db
          .prepare('SELECT 1 FROM task_console_deleted_tasks WHERE group_id=? AND task_id=?')
          .get(groupId, taskId)
      )
    : Boolean(snapshot.deletedTasks?.some((t) => t.groupId === groupId && t.taskId === taskId))
}

export function deleteArchivedTaskRecord(
  { db, snapshot, persist }: TaskConsoleStore,
  groupId: string,
  taskId: string
): boolean {
  if (db) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const result = db
        .prepare(`INSERT INTO task_console_deleted_tasks (group_id,task_id,alias)
 SELECT group_id,id,alias FROM task_console_tasks WHERE group_id=? AND id=? AND is_archived=1 AND status IN ('completed','error')`)
        .run(groupId, taskId)
      if (!result.changes) {
        db.exec('ROLLBACK')
        return false
      }
      db.prepare('DELETE FROM task_console_messages WHERE group_id=? AND task_id=?').run(
        groupId,
        taskId
      )
      db.prepare('DELETE FROM task_console_tasks WHERE group_id=? AND id=?').run(groupId, taskId)
      db.exec('COMMIT')
      return true
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }
  const { tasks, messages, deletedTasks } = snapshot
  const task = tasks.find((t) => t.groupId === groupId && t.id === taskId)
  if (!task?.archived || !['completed', 'error'].includes(task.status)) {
    return false
  }
  snapshot.deletedTasks = [...(deletedTasks ?? []), { groupId, taskId, alias: task.alias }]
  snapshot.tasks = tasks.filter((t) => t !== task)
  snapshot.messages = messages.filter((m) => m.taskId !== taskId || m.groupId !== groupId)
  try {
    persist()
  } catch (error) {
    Object.assign(snapshot, { tasks, messages, deletedTasks })
    throw error
  }
  return true
}

export function setArchived(
  { db, snapshot, persist }: TaskConsoleStore,
  groupId: string,
  taskId: string,
  archived: boolean
): boolean {
  if (db) {
    const flag = archived ? 1 : 0
    const changed = db
      .prepare(
        `UPDATE task_console_tasks SET is_archived = ?
           WHERE group_id = ? AND id = ? AND (? = 0 OR status IN ('completed', 'error'))`
      )
      .run(flag, groupId, taskId, flag)
    return Number(changed.changes) > 0
  }
  const task = snapshot.tasks.find((item) => item.groupId === groupId && item.id === taskId)
  if (!task || (archived && task.status !== 'completed' && task.status !== 'error')) {
    return false
  }
  const previous = task.archived
  task.archived = archived
  try {
    persist()
  } catch (error) {
    task.archived = previous
    throw error
  }
  return true
}
