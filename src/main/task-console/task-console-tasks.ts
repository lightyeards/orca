import { deleteArchivedTaskRecord, isDeletedTask, setArchived } from './task-console-task-deletion'
import { randomUUID } from 'node:crypto'
import { taskConsolePlannedTasks } from './task-console-planned-tasks'
import type { TaskConsoleStore } from './task-console-db'
import type {
  AppendTaskConsoleMessageInput,
  RecoverTaskConsoleTaskInput,
  CreateTaskConsoleTaskInput,
  TaskConsoleMessage,
  TaskConsoleTask,
  UpdateTaskConsoleTaskPatch
} from '../../shared/task-console/task-console-types'
import { mapTask, mapMessage, type TaskRow, type MessageRow } from './task-console-db-schema'

export function taskConsoleTasks(store: TaskConsoleStore) {
  const { db, snapshot, persist } = store
  function insertTask(input: CreateTaskConsoleTaskInput, id: string): TaskConsoleTask {
    const now = Date.now()
    const task: TaskConsoleTask = {
      id,
      groupId: input.groupId,
      alias: input.alias,
      agent: input.agent,
      profileId: input.profileId ?? null,
      model: input.model ?? null,
      effort: input.effort ?? '',
      title: input.title,
      prompt: input.prompt,
      status: 'running',
      archived: false,
      worktreeId: input.worktreeId ?? null,
      worktreePath: input.worktreePath ?? null,
      branchName: input.branchName ?? null,
      sessionId: input.sessionId ?? null,
      tabId: input.tabId,
      surface: input.surface ?? 'native-chat',
      taskKind: input.taskKind ?? 'work',
      lastSummary: null,
      errorMessage: null,
      createdAt: now,
      updatedAt: now
    }

    if (db) {
      db.prepare(
        `INSERT INTO task_console_tasks
           (id, group_id, alias, agent, profile_id, model, effort, title, prompt, status, worktree_id, worktree_path, branch_name, session_id, tab_id, surface, task_kind, last_summary, error_message, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        task.id,
        task.groupId,
        task.alias,
        task.agent,
        task.profileId,
        task.model,
        task.effort,
        task.title,
        task.prompt,
        task.status,
        task.worktreeId,
        task.worktreePath,
        task.branchName,
        task.sessionId,
        task.tabId,
        task.surface,
        task.taskKind,
        task.lastSummary,
        task.errorMessage,
        task.createdAt,
        task.updatedAt
      )
      db.prepare('UPDATE task_console_groups SET updated_at = ? WHERE id = ?').run(
        now,
        input.groupId
      )
    } else {
      snapshot.tasks.push(task)
      const g = snapshot.groups.find((item) => item.id === input.groupId)
      const previousUpdatedAt = g?.updatedAt
      if (g) {
        g.updatedAt = now
      }
      try {
        persist()
      } catch (error) {
        snapshot.tasks.pop()
        if (g && previousUpdatedAt !== undefined) {
          g.updatedAt = previousUpdatedAt
        }
        throw error
      }
    }
    return task
  }

  function updateTask(
    taskId: string,
    patch: UpdateTaskConsoleTaskPatch,
    expectedSessionId?: string,
    recovery?: RecoverTaskConsoleTaskInput
  ): TaskConsoleTask | null {
    const now = Date.now()
    if ('agent' in patch || 'profileId' in patch) {
      throw new Error('任务创建后不能更换 Agent 或 Bot。')
    }
    if ('archived' in patch || 'taskKind' in patch) {
      throw new Error('Use the task archive operation to change archive state.')
    }
    if ('tokenHistory' in patch) {
      throw new Error('Token history is updated from provider sessions.')
    }
    const { executionTurnMs, ...fields } = patch
    if (executionTurnMs && expectedSessionId === undefined) {
      throw new Error('Task execution timing requires the originating session ID.')
    }
    const timingOnly = executionTurnMs !== undefined && Object.keys(fields).length === 0
    const applyPatch = (task: TaskConsoleTask): TaskConsoleTask => ({
      ...task,
      ...fields,
      ...(recovery
        ? { archived: false, taskKind: recovery.checkOnly ? 'reference' : task.taskKind }
        : {}),
      ...(executionTurnMs
        ? { executionTurnMs: { ...task.executionTurnMs, ...executionTurnMs } }
        : {}),
      ...(task.sessionId && fields.sessionId !== undefined && fields.sessionId !== task.sessionId
        ? {
            tokenHistory: {
              ...task.tokenHistory,
              previousSessionIds: [
                ...new Set([...(task.tokenHistory?.previousSessionIds ?? []), task.sessionId])
              ],
              incomplete: true
            }
          }
        : {}),
      updatedAt: timingOnly ? task.updatedAt : now
    })
    const eligible = (task: TaskConsoleTask) =>
      !recovery ||
      (task.groupId === recovery.groupId &&
        task.status === 'error' &&
        task.updatedAt === recovery.expectedUpdatedAt &&
        task.taskKind !== 'integration' &&
        (!recovery.checkOnly ||
          (task.taskKind === 'work' && !task.worktreeId && !task.sessionId && !task.branchName)))
    if (db) {
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the table schema defines these task columns.
      const existing = db.prepare('SELECT * FROM task_console_tasks WHERE id = ?').get(taskId) as
        | TaskRow
        | undefined
      if (
        !existing ||
        (expectedSessionId !== undefined && existing.session_id !== expectedSessionId)
      ) {
        return null
      }
      const prior = mapTask(existing)
      if (!eligible(prior)) {
        return null
      }
      const next = applyPatch(prior)
      const changed = db
        .prepare(
          `UPDATE task_console_tasks
           SET status = ?, task_kind = ?, is_archived = CASE WHEN ? THEN 0 ELSE is_archived END, model = ?, effort = ?, worktree_id = ?, worktree_path = ?, branch_name = ?, session_id = ?, surface = ?, last_summary = ?, error_message = ?, execution_turn_ms_json = ?, token_history_json = ?, updated_at = ?
           WHERE id = ? AND (? = 0 OR (status = 'error' AND updated_at = ?))`
        )
        .run(
          next.status,
          next.taskKind,
          recovery ? 1 : 0,
          next.model,
          next.effort,
          next.worktreeId,
          next.worktreePath,
          next.branchName,
          next.sessionId,
          next.surface,
          next.lastSummary,
          next.errorMessage,
          JSON.stringify(next.executionTurnMs ?? {}),
          JSON.stringify(next.tokenHistory ?? {}),
          next.updatedAt,
          taskId,
          recovery ? 1 : 0,
          prior.updatedAt
        )
      if (!changed.changes) {
        return null
      }
      if (!timingOnly) {
        db.prepare('UPDATE task_console_groups SET updated_at = ? WHERE id = ?').run(
          now,
          next.groupId
        )
      }
      return next
    }

    const idx = snapshot.tasks.findIndex((t) => t.id === taskId)
    if (
      idx === -1 ||
      !eligible(snapshot.tasks[idx]) ||
      (expectedSessionId !== undefined && snapshot.tasks[idx].sessionId !== expectedSessionId)
    ) {
      return null
    }
    const next = applyPatch(snapshot.tasks[idx])
    snapshot.tasks[idx] = next
    const g = snapshot.groups.find((item) => item.id === next.groupId)
    if (g && !timingOnly) {
      g.updatedAt = now
    }
    persist()
    return next
  }

  function appendMessage(input: AppendTaskConsoleMessageInput): TaskConsoleMessage {
    const now = Date.now()
    if (input.taskId && isDeletedTask(store, input.groupId, input.taskId)) {
      throw new Error('任务已删除。')
    }
    const source = input.source
    const message: TaskConsoleMessage = {
      id: source
        ? JSON.stringify([input.groupId, source.sessionId, source.itemId])
        : `tcm_${randomUUID().slice(0, 8)}`,
      groupId: input.groupId,
      senderKind: input.senderKind,
      senderAlias: input.senderAlias,
      targetAlias: input.targetAlias ?? null,
      content: input.content,
      attachments: (input.attachments ?? []).map(
        ({ previewDataUrl: _preview, ...metadata }) => metadata
      ),
      taskId: input.taskId ?? null,
      ...(input.activityKind ? { activityKind: input.activityKind } : {}),
      createdAt: source?.observedAt ?? now
    }

    if (db) {
      const inserted = db
        .prepare(
          `INSERT INTO task_console_messages
           (id, group_id, sender_kind, sender_alias, target_alias, content, attachments_json, task_id, activity_kind, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING`
        )
        .run(
          message.id,
          message.groupId,
          message.senderKind,
          message.senderAlias,
          message.targetAlias,
          message.content,
          JSON.stringify(message.attachments),
          message.taskId,
          message.activityKind ?? null,
          message.createdAt
        )
      if (inserted.changes === 0) {
        const select = db.prepare('SELECT * FROM task_console_messages WHERE id = ?')
        // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the conflicting message already exists in this table.
        return mapMessage(select.get(message.id) as MessageRow)
      }
      db.prepare('UPDATE task_console_groups SET updated_at = ? WHERE id = ?').run(
        now,
        input.groupId
      )
    } else {
      const existing = snapshot.messages.find((item) => item.id === message.id)
      if (existing) {
        return existing
      }
      snapshot.messages.push(message)
      const g = snapshot.groups.find((item) => item.id === input.groupId)
      if (g) {
        g.updatedAt = now
      }
      persist()
    }
    return message
  }

  return {
    ...taskConsolePlannedTasks(store, insertTask),
    updateTask,
    recoverTask: (input: RecoverTaskConsoleTaskInput) =>
      updateTask(
        input.taskId,
        { sessionId: null, status: 'running', errorMessage: null },
        undefined,
        input
      ),
    deleteArchivedTask: (groupId: string, taskId: string) =>
      deleteArchivedTaskRecord(store, groupId, taskId),
    setTaskArchived: (groupId: string, taskId: string, archived: boolean) =>
      setArchived(store, groupId, taskId, archived),
    appendMessage
  }
}
