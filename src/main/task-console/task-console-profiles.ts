import { randomUUID } from 'node:crypto'
import { resolveAbsoluteDirOverride } from '../../shared/file-access/absolute-dir-override'
import type { TaskConsoleStore } from './task-console-db'
import type {
  CreateTaskConsoleProfileInput,
  TaskConsoleAgentProfile,
  TaskConsoleRoutingConfig,
  UpdateTaskConsoleProfilePatch
} from '../../shared/task-console/task-console-types'
import { validateTaskConsoleEnvOverrides } from '../../shared/task-console/task-console-env-overrides'
import { mapProfile, type ProfileRow } from './task-console-db-schema'
import { taskConsoleSessionBindings } from './task-console-session-bindings'
import { normalizeTaskConsoleAvatar } from './task-console-avatar-validation'

function validateProfileEnvironment(profile: TaskConsoleAgentProfile): void {
  const error = validateTaskConsoleEnvOverrides(profile.baseAgent, profile.envOverrides)
  if (error) {
    throw new Error(error)
  }
  const configDir = profile.envOverrides.CLAUDE_CONFIG_DIR?.trim()
  if (configDir && !resolveAbsoluteDirOverride(configDir, '')) {
    throw new Error('CLAUDE_CONFIG_DIR 必须是绝对路径。')
  }
}

export function taskConsoleProfiles(store: TaskConsoleStore) {
  const { db, snapshot, persist } = store
  function getRoutingConfig(): TaskConsoleRoutingConfig {
    const defaults: TaskConsoleRoutingConfig = {
      suggestAgent: 'master',
      suggestModel: '',
      autoAgent: 'local-rules',
      autoModel: ''
    }
    if (db) {
      const row = db
        .prepare("SELECT value_json FROM task_console_settings WHERE key = 'routing_config'")
        .get()
      if (typeof row?.value_json !== 'string') {
        return defaults
      }
      try {
        return { ...defaults, ...(JSON.parse(row.value_json) as Partial<TaskConsoleRoutingConfig>) }
      } catch {
        return defaults
      }
    }
    return { ...defaults, ...snapshot.routingConfig }
  }

  function saveRoutingConfig(patch: Partial<TaskConsoleRoutingConfig>): TaskConsoleRoutingConfig {
    const next: TaskConsoleRoutingConfig = {
      ...getRoutingConfig(),
      ...patch
    }
    const now = Date.now()
    if (db) {
      db.prepare(
        `INSERT INTO task_console_settings (key, value_json, updated_at)
           VALUES ('routing_config', ?, ?)
           ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`
      ).run(JSON.stringify(next), now)
    } else {
      snapshot.routingConfig = next
      persist()
    }
    return next
  }

  // --- Bot-style Agent Profiles ---

  function listProfiles(): TaskConsoleAgentProfile[] {
    if (db) {
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the table schema defines these profile columns.
      const rows = db
        .prepare('SELECT * FROM task_console_agent_profiles ORDER BY created_at ASC')
        .all() as ProfileRow[]
      return rows.map(mapProfile)
    }
    return [...snapshot.profiles].sort((a, b) => a.createdAt - b.createdAt)
  }

  function createProfile(input: CreateTaskConsoleProfileInput): TaskConsoleAgentProfile {
    const now = Date.now()
    const profile: TaskConsoleAgentProfile = {
      id: `tcp_${randomUUID().slice(0, 8)}`,
      handle: input.handle
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_-]/g, ''),
      displayName: input.displayName.trim() || input.handle.trim(),
      avatar: normalizeTaskConsoleAvatar(input.avatar),
      systemPrompt: input.systemPrompt?.trim() ?? '',
      promptMdPath: input.promptMdPath?.trim() || null,
      baseAgent: input.baseAgent.trim().toLowerCase() || 'claude',
      defaultModel: input.defaultModel.trim(),
      effort: input.effort ?? '',
      permissionMode: input.permissionMode ?? 'default',
      envOverrides: input.envOverrides ?? {},
      createdAt: now,
      updatedAt: now
    }
    validateProfileEnvironment(profile)

    if (db) {
      db.prepare(
        `INSERT INTO task_console_agent_profiles
           (id, handle, display_name, avatar, system_prompt, prompt_md_path, base_agent, default_model, effort, permission_mode, env_overrides_json, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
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
      snapshot.profiles = snapshot.profiles.filter((p) => p.handle !== profile.handle)
      snapshot.profiles.push(profile)
      persist()
    }
    return profile
  }

  function updateProfile(
    profileId: string,
    patch: UpdateTaskConsoleProfilePatch
  ): TaskConsoleAgentProfile | null {
    const now = Date.now()
    if (db) {
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the table schema defines these profile columns.
      const existing = db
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
        ...(patch.avatar !== undefined && patch.avatar !== prev.avatar
          ? { avatar: normalizeTaskConsoleAvatar(patch.avatar) }
          : {}),
        ...(patch.systemPrompt !== undefined ? { systemPrompt: patch.systemPrompt } : {}),
        ...(patch.promptMdPath !== undefined ? { promptMdPath: patch.promptMdPath } : {}),
        ...(patch.baseAgent !== undefined
          ? { baseAgent: patch.baseAgent.trim().toLowerCase() }
          : {}),
        ...(patch.defaultModel !== undefined ? { defaultModel: patch.defaultModel.trim() } : {}),
        ...(patch.effort !== undefined ? { effort: patch.effort } : {}),
        ...(patch.permissionMode !== undefined ? { permissionMode: patch.permissionMode } : {}),
        ...(patch.envOverrides !== undefined ? { envOverrides: patch.envOverrides } : {}),
        updatedAt: Math.max(now, prev.updatedAt + 1)
      }
      validateProfileEnvironment(next)
      db.prepare(
        `UPDATE task_console_agent_profiles
           SET handle = ?, display_name = ?, avatar = ?, system_prompt = ?, prompt_md_path = ?, base_agent = ?, default_model = ?, effort = ?, permission_mode = ?, env_overrides_json = ?, updated_at = ?
           WHERE id = ?`
      ).run(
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

    const idx = snapshot.profiles.findIndex((p) => p.id === profileId)
    if (idx === -1) {
      return null
    }
    const previous = snapshot.profiles[idx]
    const next: TaskConsoleAgentProfile = {
      ...previous,
      ...patch,
      avatar:
        patch.avatar === undefined || patch.avatar === previous.avatar
          ? previous.avatar
          : normalizeTaskConsoleAvatar(patch.avatar),
      updatedAt: Math.max(now, previous.updatedAt + 1)
    }
    validateProfileEnvironment(next)
    snapshot.profiles[idx] = next
    persist()
    return next
  }

  function deleteProfile(profileId: string): boolean {
    if (db) {
      const res = db.prepare('DELETE FROM task_console_agent_profiles WHERE id = ?').run(profileId)
      return Number(res.changes) > 0
    }
    const before = snapshot.profiles.length
    snapshot.profiles = snapshot.profiles.filter((p) => p.id !== profileId)
    persist()
    return snapshot.profiles.length < before
  }

  function findProfile(profileId: string): TaskConsoleAgentProfile | null {
    if (db) {
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the table schema defines these profile columns.
      const row = db
        .prepare('SELECT * FROM task_console_agent_profiles WHERE id = ?')
        .get(profileId) as ProfileRow | undefined
      return row ? mapProfile(row) : null
    }
    return snapshot.profiles.find((p) => p.id === profileId) ?? null
  }

  return {
    getRoutingConfig,
    saveRoutingConfig,
    listProfiles,
    createProfile,
    updateProfile,
    deleteProfile,
    ...taskConsoleSessionBindings(store, findProfile, validateProfileEnvironment)
  }
}
