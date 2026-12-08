import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import SyncDatabase, { isSqliteAvailable } from '../sqlite/sync-database'
import type {
  AppendTaskConsoleMessageInput,
  CreateTaskConsoleGroupInput,
  CreateTaskConsoleProfileInput,
  CreateTaskConsoleTaskInput,
  TaskConsoleAgentProfile,
  TaskConsoleAttachment,
  TaskConsoleGroup,
  TaskConsoleGroupDetail,
  TaskConsoleMessage,
  TaskConsoleRoutingConfig,
  TaskConsoleTask,
  UpdateTaskConsoleProfilePatch,
  UpdateTaskConsoleTaskPatch
} from '../../shared/task-console/task-console-types'

type PersistedSnapshot = {
  routingConfig?: TaskConsoleRoutingConfig
  profiles: TaskConsoleAgentProfile[]
  groups: TaskConsoleGroup[]
  tasks: TaskConsoleTask[]
  messages: TaskConsoleMessage[]
}

type ProfileRow = {
  id: string
  handle: string
  display_name: string
  avatar: string
  system_prompt: string
  prompt_md_path: string | null
  base_agent: string
  default_model: string
  effort: TaskConsoleAgentProfile['effort']
  permission_mode: TaskConsoleAgentProfile['permissionMode']
  env_overrides_json: string
  created_at: number
  updated_at: number
}

type GroupRow = {
  id: string
  title: string
  workspace_id: string
  repo_id: string
  repo_path: string
  base_branch: string
  master_agent: string
  master_session_id: string | null
  created_at: number
  updated_at: number
}

type TaskRow = {
  id: string
  group_id: string
  alias: string
  agent: string
  profile_id: string | null
  model: string | null
  effort: TaskConsoleTask['effort']
  title: string
  prompt: string
  status: TaskConsoleTask['status']
  worktree_id: string | null
  worktree_path: string | null
  branch_name: string | null
  session_id: string | null
  tab_id: string
  surface: TaskConsoleTask['surface']
  task_kind: TaskConsoleTask['taskKind']
  last_summary: string | null
  error_message: string | null
  created_at: number
  updated_at: number
}

type MessageRow = {
  id: string
  group_id: string
  sender_kind: TaskConsoleMessage['senderKind']
  sender_alias: string
  target_alias: string | null
  content: string
  attachments_json: string
  task_id: string | null
  created_at: number
}

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS task_console_settings (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS task_console_agent_profiles (
  id TEXT PRIMARY KEY,
  handle TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  avatar TEXT NOT NULL DEFAULT '🤖',
  system_prompt TEXT NOT NULL DEFAULT '',
  prompt_md_path TEXT,
  base_agent TEXT NOT NULL,
  default_model TEXT NOT NULL,
  effort TEXT NOT NULL DEFAULT 'high',
  permission_mode TEXT NOT NULL DEFAULT 'default',
  env_overrides_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS task_console_groups (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  workspace_id TEXT NOT NULL,
  repo_id TEXT NOT NULL,
  repo_path TEXT NOT NULL,
  base_branch TEXT NOT NULL,
  master_agent TEXT NOT NULL,
  master_session_id TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS task_console_tasks (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL,
  alias TEXT NOT NULL,
  agent TEXT NOT NULL,
  profile_id TEXT,
  model TEXT,
  effort TEXT NOT NULL DEFAULT 'high',
  title TEXT NOT NULL,
  prompt TEXT NOT NULL,
  status TEXT NOT NULL,
  worktree_id TEXT,
  worktree_path TEXT,
  branch_name TEXT,
  session_id TEXT,
  tab_id TEXT NOT NULL,
  surface TEXT NOT NULL,
  task_kind TEXT NOT NULL DEFAULT 'work',
  last_summary TEXT,
  error_message TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE(group_id, alias),
  FOREIGN KEY (group_id) REFERENCES task_console_groups(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS task_console_messages (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL,
  sender_kind TEXT NOT NULL,
  sender_alias TEXT NOT NULL,
  target_alias TEXT,
  content TEXT NOT NULL,
  attachments_json TEXT NOT NULL DEFAULT '[]',
  task_id TEXT,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (group_id) REFERENCES task_console_groups(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_tc_tasks_group ON task_console_tasks(group_id, created_at);
CREATE INDEX IF NOT EXISTS idx_tc_messages_group ON task_console_messages(group_id, created_at);
`

function parseJsonObject(raw: string): Record<string, string> {
  try {
    const parsed: unknown = JSON.parse(raw)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, string>
    }
    return {}
  } catch {
    return {}
  }
}

function mapProfile(row: ProfileRow): TaskConsoleAgentProfile {
  return {
    id: row.id,
    handle: row.handle,
    displayName: row.display_name,
    avatar: row.avatar,
    systemPrompt: row.system_prompt,
    promptMdPath: row.prompt_md_path ?? null,
    baseAgent: row.base_agent,
    defaultModel: row.default_model,
    effort: row.effort,
    permissionMode: row.permission_mode,
    envOverrides: parseJsonObject(row.env_overrides_json),
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

function mapGroup(row: GroupRow): TaskConsoleGroup {
  return {
    id: row.id,
    title: row.title,
    workspaceId: row.workspace_id,
    repoId: row.repo_id,
    repoPath: row.repo_path,
    baseBranch: row.base_branch,
    masterAgent: row.master_agent,
    masterSessionId: row.master_session_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

function mapTask(row: TaskRow): TaskConsoleTask {
  return {
    id: row.id,
    groupId: row.group_id,
    alias: row.alias,
    agent: row.agent,
    profileId: row.profile_id,
    model: row.model,
    effort: row.effort ?? 'high',
    title: row.title,
    prompt: row.prompt,
    status: row.status,
    worktreeId: row.worktree_id,
    worktreePath: row.worktree_path,
    branchName: row.branch_name,
    sessionId: row.session_id,
    tabId: row.tab_id,
    surface: row.surface,
    taskKind: row.task_kind ?? 'work',
    lastSummary: row.last_summary,
    errorMessage: row.error_message,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

function parseAttachments(raw: string): TaskConsoleAttachment[] {
  try {
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as TaskConsoleAttachment[]) : []
  } catch {
    return []
  }
}

function mapMessage(row: MessageRow): TaskConsoleMessage {
  return {
    id: row.id,
    groupId: row.group_id,
    senderKind: row.sender_kind,
    senderAlias: row.sender_alias,
    targetAlias: row.target_alias,
    content: row.content,
    attachments: parseAttachments(row.attachments_json),
    taskId: row.task_id,
    createdAt: row.created_at
  }
}

/**
 * Standalone persistence store for Task Console.
 * Uses Orca's built-in node:sqlite wrapper (SyncDatabase) when available,
 * and falls back cleanly to a standalone JSON file in non-SQLite test runtimes.
 */
export class TaskConsoleDatabase {
  private readonly db: SyncDatabase | null
  private readonly jsonFallbackPath: string
  private memorySnapshot: PersistedSnapshot

  constructor(baseDir: string) {
    mkdirSync(baseDir, { recursive: true })
    const dbPath = join(baseDir, 'task-console.db')
    this.jsonFallbackPath = join(baseDir, 'task-console.json')
    this.memorySnapshot = { profiles: [], groups: [], tasks: [], messages: [] }

    if (isSqliteAvailable()) {
      mkdirSync(dirname(dbPath), { recursive: true })
      const db = new SyncDatabase(dbPath, { timeout: 5000 })
      db.exec('PRAGMA journal_mode = WAL;')
      db.exec('PRAGMA foreign_keys = ON;')
      db.exec(SCHEMA_SQL)
      this.db = db
    } else {
      this.db = null
      this.loadJsonFallback()
    }
  }

  private loadJsonFallback(): void {
    if (!existsSync(this.jsonFallbackPath)) {
      return
    }
    try {
      const parsed = JSON.parse(readFileSync(this.jsonFallbackPath, 'utf8')) as Partial<PersistedSnapshot>
      this.memorySnapshot = {
        routingConfig: parsed.routingConfig,
        profiles: Array.isArray(parsed.profiles) ? parsed.profiles : [],
        groups: Array.isArray(parsed.groups) ? parsed.groups : [],
        tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
        messages: Array.isArray(parsed.messages) ? parsed.messages : []
      }
    } catch {
      this.memorySnapshot = { profiles: [], groups: [], tasks: [], messages: [] }
    }
  }

  private persistJsonFallback(): void {
    if (this.db) {
      return
    }
    writeFileSync(this.jsonFallbackPath, JSON.stringify(this.memorySnapshot, null, 2), 'utf8')
  }

  // --- Routing Model Config (@suggest vs @auto) ---

  getRoutingConfig(): TaskConsoleRoutingConfig {
    const defaults: TaskConsoleRoutingConfig = {
      suggestAgent: 'master',
      suggestModel: '',
      autoAgent: 'local-rules',
      autoModel: ''
    }
    if (this.db) {
      const row = this.db
        .prepare("SELECT value_json FROM task_console_settings WHERE key = 'routing_config'")
        .get() as { value_json: string } | undefined
      if (!row) {
        return defaults
      }
      try {
        return { ...defaults, ...(JSON.parse(row.value_json) as Partial<TaskConsoleRoutingConfig>) }
      } catch {
        return defaults
      }
    }
    return { ...defaults, ...(this.memorySnapshot.routingConfig ?? {}) }
  }

  saveRoutingConfig(patch: Partial<TaskConsoleRoutingConfig>): TaskConsoleRoutingConfig {
    const next: TaskConsoleRoutingConfig = {
      ...this.getRoutingConfig(),
      ...patch
    }
    const now = Date.now()
    if (this.db) {
      this.db
        .prepare(
          `INSERT INTO task_console_settings (key, value_json, updated_at)
           VALUES ('routing_config', ?, ?)
           ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`
        )
        .run(JSON.stringify(next), now)
    } else {
      this.memorySnapshot.routingConfig = next
      this.persistJsonFallback()
    }
    return next
  }

  // --- Bot-style Agent Profiles ---

  listProfiles(): TaskConsoleAgentProfile[] {
    if (this.db) {
      const rows = this.db
        .prepare('SELECT * FROM task_console_agent_profiles ORDER BY created_at ASC')
        .all() as ProfileRow[]
      return rows.map(mapProfile)
    }
    return [...this.memorySnapshot.profiles].sort((a, b) => a.createdAt - b.createdAt)
  }

  createProfile(input: CreateTaskConsoleProfileInput): TaskConsoleAgentProfile {
    const now = Date.now()
    const profile: TaskConsoleAgentProfile = {
      id: `tcp_${randomUUID().slice(0, 8)}`,
      handle: input.handle.trim().toLowerCase().replace(/[^a-z0-9_-]/g, ''),
      displayName: input.displayName.trim() || input.handle.trim(),
      avatar: input.avatar?.trim() || '🤖',
      systemPrompt: input.systemPrompt?.trim() ?? '',
      promptMdPath: input.promptMdPath?.trim() || null,
      baseAgent: input.baseAgent.trim().toLowerCase() || 'claude',
      defaultModel: input.defaultModel.trim(),
      effort: input.effort ?? 'high',
      permissionMode: input.permissionMode ?? 'default',
      envOverrides: input.envOverrides ?? {},
      createdAt: now,
      updatedAt: now
    }

    if (this.db) {
      this.db
        .prepare(
          `INSERT INTO task_console_agent_profiles
           (id, handle, display_name, avatar, system_prompt, prompt_md_path, base_agent, default_model, effort, permission_mode, env_overrides_json, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          profile.id,
          profile.handle,
          profile.displayName,
          profile.avatar,
          profile.systemPrompt,
          profile.promptMdPath,
          profile.baseAgent,
          profile.defaultModel,
          profile.effort,
          profile.permissionMode,
          JSON.stringify(profile.envOverrides),
          profile.createdAt,
          profile.updatedAt
        )
    } else {
      this.memorySnapshot.profiles = this.memorySnapshot.profiles.filter(
        (p) => p.handle !== profile.handle
      )
      this.memorySnapshot.profiles.push(profile)
      this.persistJsonFallback()
    }
    return profile
  }

  updateProfile(
    profileId: string,
    patch: UpdateTaskConsoleProfilePatch
  ): TaskConsoleAgentProfile | null {
    const now = Date.now()
    if (this.db) {
      const existing = this.db
        .prepare('SELECT * FROM task_console_agent_profiles WHERE id = ?')
        .get(profileId) as ProfileRow | undefined
      if (!existing) {
        return null
      }
      const prev = mapProfile(existing)
      const next: TaskConsoleAgentProfile = {
        ...prev,
        ...(patch.handle !== undefined ? { handle: patch.handle.trim().toLowerCase() } : {}),
        ...(patch.displayName !== undefined ? { displayName: patch.displayName.trim() } : {}),
        ...(patch.avatar !== undefined ? { avatar: patch.avatar } : {}),
        ...(patch.systemPrompt !== undefined ? { systemPrompt: patch.systemPrompt } : {}),
        ...(patch.promptMdPath !== undefined ? { promptMdPath: patch.promptMdPath } : {}),
        ...(patch.baseAgent !== undefined ? { baseAgent: patch.baseAgent.trim().toLowerCase() } : {}),
        ...(patch.defaultModel !== undefined ? { defaultModel: patch.defaultModel.trim() } : {}),
        ...(patch.effort !== undefined ? { effort: patch.effort } : {}),
        ...(patch.permissionMode !== undefined ? { permissionMode: patch.permissionMode } : {}),
        ...(patch.envOverrides !== undefined ? { envOverrides: patch.envOverrides } : {}),
        updatedAt: now
      }
      this.db
        .prepare(
          `UPDATE task_console_agent_profiles
           SET handle = ?, display_name = ?, avatar = ?, system_prompt = ?, prompt_md_path = ?, base_agent = ?, default_model = ?, effort = ?, permission_mode = ?, env_overrides_json = ?, updated_at = ?
           WHERE id = ?`
        )
        .run(
          next.handle,
          next.displayName,
          next.avatar,
          next.systemPrompt,
          next.promptMdPath,
          next.baseAgent,
          next.defaultModel,
          next.effort,
          next.permissionMode,
          JSON.stringify(next.envOverrides),
          next.updatedAt,
          profileId
        )
      return next
    }

    const idx = this.memorySnapshot.profiles.findIndex((p) => p.id === profileId)
    if (idx < 0) {
      return null
    }
    const next: TaskConsoleAgentProfile = {
      ...this.memorySnapshot.profiles[idx],
      ...patch,
      updatedAt: now
    }
    this.memorySnapshot.profiles[idx] = next
    this.persistJsonFallback()
    return next
  }

  deleteProfile(profileId: string): boolean {
    if (this.db) {
      const res = this.db
        .prepare('DELETE FROM task_console_agent_profiles WHERE id = ?')
        .run(profileId)
      return Number(res.changes) > 0
    }
    const before = this.memorySnapshot.profiles.length
    this.memorySnapshot.profiles = this.memorySnapshot.profiles.filter((p) => p.id !== profileId)
    this.persistJsonFallback()
    return this.memorySnapshot.profiles.length < before
  }

  // --- Task Collections (Groups) ---

  listGroups(searchQuery?: string): TaskConsoleGroup[] {
    const q = searchQuery?.trim().toLowerCase() ?? ''
    if (this.db) {
      if (!q) {
        const rows = this.db
          .prepare('SELECT * FROM task_console_groups ORDER BY updated_at DESC')
          .all() as GroupRow[]
        return rows.map(mapGroup)
      }
      const like = `%${q}%`
      const rows = this.db
        .prepare(
          `SELECT DISTINCT g.* FROM task_console_groups g
           LEFT JOIN task_console_tasks t ON t.group_id = g.id
           WHERE lower(g.title) LIKE ? OR lower(g.repo_path) LIKE ? OR lower(COALESCE(t.alias, '')) LIKE ? OR lower(COALESCE(t.title, '')) LIKE ?
           ORDER BY g.updated_at DESC`
        )
        .all(like, like, like, like) as GroupRow[]
      return rows.map(mapGroup)
    }

    const groups = [...this.memorySnapshot.groups].sort((a, b) => b.updatedAt - a.updatedAt)
    if (!q) {
      return groups
    }
    return groups.filter((group) => {
      if (group.title.toLowerCase().includes(q) || group.repoPath.toLowerCase().includes(q)) {
        return true
      }
      return this.memorySnapshot.tasks.some(
        (task) =>
          task.groupId === group.id &&
          (task.alias.toLowerCase().includes(q) || task.title.toLowerCase().includes(q))
      )
    })
  }

  createGroup(input: CreateTaskConsoleGroupInput): TaskConsoleGroup {
    const now = Date.now()
    const group: TaskConsoleGroup = {
      id: `tcg_${randomUUID().slice(0, 8)}`,
      title: input.title.trim() || '新任务集合',
      workspaceId: input.workspaceId,
      repoId: input.repoId,
      repoPath: input.repoPath,
      baseBranch: input.baseBranch || 'main',
      masterAgent: input.masterAgent || 'claude',
      masterSessionId: null,
      createdAt: now,
      updatedAt: now
    }

    if (this.db) {
      this.db
        .prepare(
          `INSERT INTO task_console_groups
           (id, title, workspace_id, repo_id, repo_path, base_branch, master_agent, master_session_id, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          group.id,
          group.title,
          group.workspaceId,
          group.repoId,
          group.repoPath,
          group.baseBranch,
          group.masterAgent,
          group.masterSessionId,
          group.createdAt,
          group.updatedAt
        )
    } else {
      this.memorySnapshot.groups.push(group)
      this.persistJsonFallback()
    }
    return group
  }

  updateGroup(
    groupId: string,
    patch: { title?: string; masterAgent?: string; masterSessionId?: string | null }
  ): TaskConsoleGroup | null {
    const existing = this.getGroup(groupId)
    if (!existing) {
      return null
    }
    const updated: TaskConsoleGroup = {
      ...existing,
      ...(patch.title !== undefined ? { title: patch.title } : {}),
      ...(patch.masterAgent !== undefined ? { masterAgent: patch.masterAgent } : {}),
      ...(patch.masterSessionId !== undefined ? { masterSessionId: patch.masterSessionId } : {}),
      updatedAt: Date.now()
    }
    if (this.db) {
      this.db
        .prepare(
          `UPDATE task_console_groups
           SET title = ?, master_agent = ?, master_session_id = ?, updated_at = ?
           WHERE id = ?`
        )
        .run(
          updated.title,
          updated.masterAgent,
          updated.masterSessionId,
          updated.updatedAt,
          groupId
        )
    } else {
      const idx = this.memorySnapshot.groups.findIndex((g) => g.id === groupId)
      if (idx >= 0) {
        this.memorySnapshot.groups[idx] = updated
        this.persistJsonFallback()
      }
    }
    return updated
  }

  deleteGroup(groupId: string): boolean {
    if (this.db) {
      const res = this.db.prepare('DELETE FROM task_console_groups WHERE id = ?').run(groupId)
      return Number(res.changes) > 0
    }
    const before = this.memorySnapshot.groups.length
    this.memorySnapshot.groups = this.memorySnapshot.groups.filter((g) => g.id !== groupId)
    this.memorySnapshot.tasks = this.memorySnapshot.tasks.filter((t) => t.groupId !== groupId)
    this.memorySnapshot.messages = this.memorySnapshot.messages.filter((m) => m.groupId !== groupId)
    this.persistJsonFallback()
    return this.memorySnapshot.groups.length < before
  }

  getGroup(groupId: string): TaskConsoleGroup | null {
    if (this.db) {
      const row = this.db
        .prepare('SELECT * FROM task_console_groups WHERE id = ?')
        .get(groupId) as GroupRow | undefined
      return row ? mapGroup(row) : null
    }
    return this.memorySnapshot.groups.find((g) => g.id === groupId) ?? null
  }

  getGroupDetail(groupId: string): TaskConsoleGroupDetail | null {
    const group = this.getGroup(groupId)
    if (!group) {
      return null
    }
    if (this.db) {
      const tasks = (
        this.db
          .prepare('SELECT * FROM task_console_tasks WHERE group_id = ? ORDER BY created_at ASC')
          .all(groupId) as TaskRow[]
      ).map(mapTask)
      const messages = (
        this.db
          .prepare('SELECT * FROM task_console_messages WHERE group_id = ? ORDER BY created_at ASC')
          .all(groupId) as MessageRow[]
      ).map(mapMessage)
      return { group, tasks, messages }
    }
    return {
      group,
      tasks: this.memorySnapshot.tasks
        .filter((t) => t.groupId === groupId)
        .sort((a, b) => a.createdAt - b.createdAt),
      messages: this.memorySnapshot.messages
        .filter((m) => m.groupId === groupId)
        .sort((a, b) => a.createdAt - b.createdAt)
    }
  }

  // --- Dispatched Tasks ---

  createTask(input: CreateTaskConsoleTaskInput): TaskConsoleTask {
    const now = Date.now()
    const task: TaskConsoleTask = {
      id: `tct_${randomUUID().slice(0, 8)}`,
      groupId: input.groupId,
      alias: input.alias,
      agent: input.agent,
      profileId: input.profileId ?? null,
      model: input.model ?? null,
      effort: input.effort ?? 'high',
      title: input.title,
      prompt: input.prompt,
      status: 'running',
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

    if (this.db) {
      this.db
        .prepare(
          `INSERT INTO task_console_tasks
           (id, group_id, alias, agent, profile_id, model, effort, title, prompt, status, worktree_id, worktree_path, branch_name, session_id, tab_id, surface, task_kind, last_summary, error_message, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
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
      this.db
        .prepare('UPDATE task_console_groups SET updated_at = ? WHERE id = ?')
        .run(now, input.groupId)
    } else {
      this.memorySnapshot.tasks.push(task)
      const g = this.memorySnapshot.groups.find((item) => item.id === input.groupId)
      if (g) {
        g.updatedAt = now
      }
      this.persistJsonFallback()
    }
    return task
  }

  updateTask(taskId: string, patch: UpdateTaskConsoleTaskPatch): TaskConsoleTask | null {
    const now = Date.now()
    if (this.db) {
      const existing = this.db
        .prepare('SELECT * FROM task_console_tasks WHERE id = ?')
        .get(taskId) as TaskRow | undefined
      if (!existing) {
        return null
      }
      const next: TaskConsoleTask = {
        ...mapTask(existing),
        ...patch,
        updatedAt: now
      }
      this.db
        .prepare(
          `UPDATE task_console_tasks
           SET status = ?, profile_id = ?, model = ?, effort = ?, worktree_id = ?, worktree_path = ?, branch_name = ?, session_id = ?, surface = ?, last_summary = ?, error_message = ?, updated_at = ?
           WHERE id = ?`
        )
        .run(
          next.status,
          next.profileId,
          next.model,
          next.effort,
          next.worktreeId,
          next.worktreePath,
          next.branchName,
          next.sessionId,
          next.surface,
          next.lastSummary,
          next.errorMessage,
          next.updatedAt,
          taskId
        )
      this.db
        .prepare('UPDATE task_console_groups SET updated_at = ? WHERE id = ?')
        .run(now, next.groupId)
      return next
    }

    const idx = this.memorySnapshot.tasks.findIndex((t) => t.id === taskId)
    if (idx < 0) {
      return null
    }
    const next: TaskConsoleTask = {
      ...this.memorySnapshot.tasks[idx],
      ...patch,
      updatedAt: now
    }
    this.memorySnapshot.tasks[idx] = next
    const g = this.memorySnapshot.groups.find((item) => item.id === next.groupId)
    if (g) {
      g.updatedAt = now
    }
    this.persistJsonFallback()
    return next
  }

  appendMessage(input: AppendTaskConsoleMessageInput): TaskConsoleMessage {
    const now = Date.now()
    const message: TaskConsoleMessage = {
      id: `tcm_${randomUUID().slice(0, 8)}`,
      groupId: input.groupId,
      senderKind: input.senderKind,
      senderAlias: input.senderAlias,
      targetAlias: input.targetAlias ?? null,
      content: input.content,
      attachments: input.attachments ?? [],
      taskId: input.taskId ?? null,
      createdAt: now
    }

    if (this.db) {
      this.db
        .prepare(
          `INSERT INTO task_console_messages
           (id, group_id, sender_kind, sender_alias, target_alias, content, attachments_json, task_id, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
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
          message.createdAt
        )
      this.db
        .prepare('UPDATE task_console_groups SET updated_at = ? WHERE id = ?')
        .run(now, input.groupId)
    } else {
      this.memorySnapshot.messages.push(message)
      const g = this.memorySnapshot.groups.find((item) => item.id === input.groupId)
      if (g) {
        g.updatedAt = now
      }
      this.persistJsonFallback()
    }
    return message
  }

  close(): void {
    this.db?.close()
  }
}
