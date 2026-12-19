import type {
  TaskConsoleAgentProfile,
  TaskConsoleAttachment,
  TaskConsoleGroup,
  TaskConsoleMessage,
  TaskConsoleRoutingConfig,
  TaskConsoleTask,
  TaskConsoleWorkflowRecord
} from '../../shared/task-console/task-console-types'
export type SessionEnvOverrideEntry = {
  profileId: string | null
  envOverrides: Record<string, string>
  createdAt: number
  updatedAt: number
}

export type PersistedSnapshot = {
  deletedTasks?: { groupId: string; taskId: string; alias: string }[]
  workflows?: Record<string, TaskConsoleWorkflowRecord>
  routingConfig?: TaskConsoleRoutingConfig
  profiles: TaskConsoleAgentProfile[]
  groups: TaskConsoleGroup[]
  tasks: TaskConsoleTask[]
  messages: TaskConsoleMessage[]
  sessionEnvOverrides?: Record<string, SessionEnvOverrideEntry>
}

export type ProfileRow = {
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

export type GroupRow = {
  id: string
  title: string
  workspace_id: string
  repo_id: string
  repo_path: string
  outer_workspace_path: string | null
  base_branch: string
  master_agent: string
  master_model: string | null
  master_effort: string | null
  master_session_id: string | null
  created_at: number
  updated_at: number
}

export type TaskRow = {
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
  is_archived: number
  worktree_id: string | null
  worktree_path: string | null
  branch_name: string | null
  session_id: string | null
  tab_id: string
  surface: TaskConsoleTask['surface']
  task_kind: TaskConsoleTask['taskKind']
  last_summary: string | null
  error_message: string | null
  execution_turn_ms_json: string
  token_history_json: string
  created_at: number
  updated_at: number
}

export type MessageRow = {
  id: string
  group_id: string
  sender_kind: TaskConsoleMessage['senderKind']
  sender_alias: string
  target_alias: string | null
  content: string
  attachments_json: string
  task_id: string | null
  activity_kind: TaskConsoleMessage['activityKind'] | null
  created_at: number
}

export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS task_console_settings (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS task_console_agent_profiles (
  id TEXT PRIMARY KEY,
  handle TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  avatar TEXT NOT NULL DEFAULT 'mascot:A1',
  system_prompt TEXT NOT NULL DEFAULT '',
  prompt_md_path TEXT,
  base_agent TEXT NOT NULL,
  default_model TEXT NOT NULL,
  effort TEXT NOT NULL DEFAULT '',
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
  outer_workspace_path TEXT,
  base_branch TEXT NOT NULL,
  master_agent TEXT NOT NULL,
  master_model TEXT,
  master_effort TEXT,
  master_session_id TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS task_console_workflows (
  group_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  revision INTEGER NOT NULL,
  value_json TEXT NOT NULL,
  PRIMARY KEY (group_id, kind),
  FOREIGN KEY (group_id) REFERENCES task_console_groups(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS task_console_tasks (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL,
  alias TEXT NOT NULL,
  agent TEXT NOT NULL,
  profile_id TEXT,
  model TEXT,
  effort TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  prompt TEXT NOT NULL,
  status TEXT NOT NULL,
  is_archived INTEGER NOT NULL DEFAULT 0,
  worktree_id TEXT,
  worktree_path TEXT,
  branch_name TEXT,
  session_id TEXT,
  tab_id TEXT NOT NULL,
  surface TEXT NOT NULL,
  task_kind TEXT NOT NULL DEFAULT 'work',
  last_summary TEXT,
  error_message TEXT,
  execution_turn_ms_json TEXT NOT NULL DEFAULT '{}',
  token_history_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE(group_id, alias),
  FOREIGN KEY (group_id) REFERENCES task_console_groups(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS task_console_deleted_tasks (
  group_id TEXT NOT NULL REFERENCES task_console_groups(id) ON DELETE CASCADE,
  task_id TEXT PRIMARY KEY,
  alias TEXT NOT NULL,
  UNIQUE(group_id, alias)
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
  activity_kind TEXT,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (group_id) REFERENCES task_console_groups(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS task_console_session_env_overrides (
  session_id TEXT PRIMARY KEY,
  profile_id TEXT,
  env_overrides_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_tc_tasks_group ON task_console_tasks(group_id, created_at);
CREATE INDEX IF NOT EXISTS idx_tc_messages_group ON task_console_messages(group_id, created_at);
`

export function parseJsonObject(raw: string): Record<string, string> {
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

export function mapProfile(row: ProfileRow): TaskConsoleAgentProfile {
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

export function mapGroup(row: GroupRow): TaskConsoleGroup {
  return {
    id: row.id,
    title: row.title,
    workspaceId: row.workspace_id,
    repoId: row.repo_id,
    repoPath: row.repo_path,
    ...(row.outer_workspace_path ? { outerWorkspacePath: row.outer_workspace_path } : {}),
    baseBranch: row.base_branch,
    masterAgent: row.master_agent,
    masterModel: row.master_model ?? null,
    masterEffort: row.master_effort ?? null,
    masterSessionId: row.master_session_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

export function mapTask(row: TaskRow): TaskConsoleTask {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: only the task timing writer serializes this column.
  const executionTurnMs = JSON.parse(row.execution_turn_ms_json) as NonNullable<
    TaskConsoleTask['executionTurnMs']
  >
  const tokenHistory: NonNullable<TaskConsoleTask['tokenHistory']> = JSON.parse(
    row.token_history_json
  )
  return {
    id: row.id,
    groupId: row.group_id,
    alias: row.alias,
    agent: row.agent,
    profileId: row.profile_id,
    model: row.model,
    effort: row.effort ?? '',
    title: row.title,
    prompt: row.prompt,
    status: row.status,
    archived: row.is_archived === 1,
    ...(Object.keys(executionTurnMs).length > 0 ? { executionTurnMs } : {}),
    ...(Object.keys(tokenHistory).length > 0 ? { tokenHistory } : {}),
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

export function mapMessage(row: MessageRow): TaskConsoleMessage {
  return {
    id: row.id,
    groupId: row.group_id,
    senderKind: row.sender_kind,
    senderAlias: row.sender_alias,
    targetAlias: row.target_alias,
    content: row.content,
    attachments: parseAttachments(row.attachments_json),
    taskId: row.task_id,
    ...(row.activity_kind ? { activityKind: row.activity_kind } : {}),
    createdAt: row.created_at
  }
}
