import { randomUUID } from 'node:crypto'
import type { TaskConsoleStore } from './task-console-db'
import type {
  CreateTaskConsoleGroupInput,
  TaskConsoleGroup,
  TaskConsoleGroupDetail,
  TaskConsoleTask,
  UpdateTaskConsoleGroupPatch
} from '../../shared/task-console/task-console-types'
import {
  mapGroup,
  mapTask,
  mapMessage,
  type GroupRow,
  type TaskRow,
  type MessageRow
} from './task-console-db-schema'

export function taskConsoleGroups({ db, snapshot, persist }: TaskConsoleStore) {
  function listGroups(searchQuery?: string): TaskConsoleGroup[] {
    const q = searchQuery?.trim().toLowerCase() ?? ''
    if (db) {
      if (!q) {
        // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the table schema defines these group columns.
        const rows = db
          .prepare('SELECT * FROM task_console_groups ORDER BY updated_at DESC')
          .all() as GroupRow[]
        return rows.map(mapGroup)
      }
      const like = `%${q}%`
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: only the group table's columns are selected.
      const rows = db
        .prepare(
          `SELECT DISTINCT g.* FROM task_console_groups g
           LEFT JOIN task_console_tasks t ON t.group_id = g.id
           WHERE lower(g.title) LIKE ? OR lower(g.repo_path) LIKE ? OR lower(COALESCE(t.alias, '')) LIKE ? OR lower(COALESCE(t.title, '')) LIKE ?
           ORDER BY g.updated_at DESC`
        )
        .all(like, like, like, like) as GroupRow[]
      return rows.map(mapGroup)
    }

    const groups = [...snapshot.groups].sort((a, b) => b.updatedAt - a.updatedAt)
    if (!q) {
      return groups
    }
    return groups.filter((group) => {
      if (group.title.toLowerCase().includes(q) || group.repoPath.toLowerCase().includes(q)) {
        return true
      }
      return snapshot.tasks.some(
        (task) =>
          task.groupId === group.id &&
          (task.alias.toLowerCase().includes(q) || task.title.toLowerCase().includes(q))
      )
    })
  }

  function createGroup(input: CreateTaskConsoleGroupInput): TaskConsoleGroup {
    const now = Date.now()
    const group: TaskConsoleGroup = {
      id: `tcg_${randomUUID().slice(0, 8)}`,
      title: input.title.trim() || '新任务集合',
      workspaceId: input.workspaceId,
      repoId: input.repoId,
      repoPath: input.repoPath,
      ...(input.outerWorkspacePath ? { outerWorkspacePath: input.outerWorkspacePath } : {}),
      baseBranch: input.baseBranch ?? 'main',
      masterAgent: input.masterAgent || 'claude',
      masterModel: input.masterModel ?? null,
      masterEffort: input.masterEffort ?? null,
      masterSessionId: null,
      createdAt: now,
      updatedAt: now
    }

    if (db) {
      db.prepare(
        `INSERT INTO task_console_groups
           (id, title, workspace_id, repo_id, repo_path, outer_workspace_path, base_branch, master_agent, master_model, master_effort, master_session_id, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        group.id,
        group.title,
        group.workspaceId,
        group.repoId,
        group.repoPath,
        group.outerWorkspacePath ?? null,
        group.baseBranch,
        group.masterAgent,
        group.masterModel ?? null,
        group.masterEffort ?? null,
        group.masterSessionId,
        group.createdAt,
        group.updatedAt
      )
    } else {
      snapshot.groups.push(group)
      persist()
    }
    return group
  }

  function updateGroup(
    groupId: string,
    patch: UpdateTaskConsoleGroupPatch
  ): TaskConsoleGroup | null {
    const existing = getGroup(groupId)
    if (!existing) {
      return null
    }
    const updated: TaskConsoleGroup = {
      ...existing,
      ...(patch.title !== undefined ? { title: patch.title } : {}),
      ...(patch.workspaceId !== undefined ? { workspaceId: patch.workspaceId } : {}),
      ...(patch.repoPath !== undefined ? { repoPath: patch.repoPath } : {}),
      ...(patch.baseBranch !== undefined ? { baseBranch: patch.baseBranch } : {}),
      ...(patch.masterAgent !== undefined ? { masterAgent: patch.masterAgent } : {}),
      ...(patch.masterModel !== undefined ? { masterModel: patch.masterModel } : {}),
      ...(patch.masterEffort !== undefined ? { masterEffort: patch.masterEffort } : {}),
      ...(patch.masterSessionId !== undefined ? { masterSessionId: patch.masterSessionId } : {}),
      updatedAt: Date.now()
    }
    if (db) {
      db.prepare(
        `UPDATE task_console_groups
           SET title = ?, workspace_id = ?, repo_path = ?, base_branch = ?, master_agent = ?, master_model = ?, master_effort = ?, master_session_id = ?, updated_at = ?
           WHERE id = ?`
      ).run(
        updated.title,
        updated.workspaceId,
        updated.repoPath,
        updated.baseBranch,
        updated.masterAgent,
        updated.masterModel ?? null,
        updated.masterEffort ?? null,
        updated.masterSessionId,
        updated.updatedAt,
        groupId
      )
    } else {
      const idx = snapshot.groups.findIndex((g) => g.id === groupId)
      if (idx !== -1) {
        snapshot.groups[idx] = updated
        persist()
      }
    }
    return updated
  }

  function deleteGroup(groupId: string): boolean {
    if (db) {
      const res = db.prepare('DELETE FROM task_console_groups WHERE id = ?').run(groupId)
      return Number(res.changes) > 0
    }
    const before = snapshot.groups.length
    snapshot.groups = snapshot.groups.filter((g) => g.id !== groupId)
    snapshot.deletedTasks = snapshot.deletedTasks?.filter((t) => t.groupId !== groupId)
    snapshot.tasks = snapshot.tasks.filter((t) => t.groupId !== groupId)
    snapshot.messages = snapshot.messages.filter((m) => m.groupId !== groupId)
    delete snapshot.workflows?.[`${groupId}:plan`]
    delete snapshot.workflows?.[`${groupId}:flagship`]
    persist()
    return snapshot.groups.length < before
  }

  function getGroup(groupId: string): TaskConsoleGroup | null {
    if (db) {
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: this table's columns match GroupRow.
      const row = db.prepare('SELECT * FROM task_console_groups WHERE id = ?').get(groupId) as
        | GroupRow
        | undefined
      return row ? mapGroup(row) : null
    }
    return snapshot.groups.find((g) => g.id === groupId) ?? null
  }

  function listGroupTasks(groupId: string): TaskConsoleTask[] {
    if (db) {
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the table schema defines these task columns.
      const rows = db
        .prepare('SELECT * FROM task_console_tasks WHERE group_id = ? ORDER BY created_at ASC')
        .all(groupId) as TaskRow[]
      return rows.map(mapTask)
    }
    return snapshot.tasks
      .filter((task) => task.groupId === groupId)
      .sort((a, b) => a.createdAt - b.createdAt)
  }

  function getGroupDetail(groupId: string): TaskConsoleGroupDetail | null {
    const group = getGroup(groupId)
    if (!group) {
      return null
    }
    const tasks = listGroupTasks(groupId)
    if (db) {
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the table schema defines these message columns.
      const messages = db
        .prepare('SELECT * FROM task_console_messages WHERE group_id = ? ORDER BY created_at ASC')
        .all(groupId) as MessageRow[]
      return { group, tasks, messages: messages.map(mapMessage) }
    }
    return {
      group,
      tasks,
      messages: snapshot.messages
        .filter((m) => m.groupId === groupId)
        .sort((a, b) => a.createdAt - b.createdAt)
    }
  }

  // --- Dispatched Tasks ---

  return {
    listGroups,
    createGroup,
    updateGroup,
    deleteGroup,
    getGroup,
    getGroupDetail,
    listGroupTasks
  }
}
