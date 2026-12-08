import { randomUUID } from 'node:crypto'
import { resolveAbsoluteDirOverride } from '../../shared/file-access/absolute-dir-override'
import { isAgentSessionId } from '../../shared/agent-session/lifecycle/agent-session-record'
import type { TaskConsoleStore } from './task-console-db'
import type {
  CreateTaskConsoleProfileInput,
  TaskConsoleAgentProfile,
  TaskConsoleRoutingConfig,
  UpdateTaskConsoleProfilePatch
} from '../../shared/task-console/task-console-types'
import {
  filterSupportedTaskConsoleEnvOverrides,
  isTaskConsoleEnvSessionId,
  validateTaskConsoleEnvOverrides
} from '../../shared/task-console/task-console-env-overrides'
import { mapProfile, parseJsonObject, type ProfileRow } from './task-console-db-schema'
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

export function taskConsoleProfiles({ db, snapshot, persist }: TaskConsoleStore) {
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
      effort: input.effort ?? 'high',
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
        updatedAt: now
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
      updatedAt: now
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

  function bindSessionEnv(sessionId: string, profileId: string): void {
    if (!isAgentSessionId(sessionId) || !isTaskConsoleEnvSessionId(sessionId)) {
      throw new Error('会话 ID 无法用于 Agent 预设绑定。')
    }
    const profile = findProfile(profileId)
    if (!profile) {
      throw new Error(`找不到智能体预设：${profileId}`)
    }
    validateProfileEnvironment(profile)
    const allowed = filterSupportedTaskConsoleEnvOverrides(profile.envOverrides)
    if (Object.keys(allowed).length === 0) {
      throw new Error('Agent 预设已更新，请重新派发任务。')
    }
    const now = Date.now()
    let existingProfileId: unknown
    if (db) {
      const inserted = db
        .prepare(
          `INSERT INTO task_console_session_env_overrides
           (session_id, profile_id, env_overrides_json, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(session_id) DO NOTHING`
        )
        .run(sessionId, profile.id, JSON.stringify(allowed), now, now)
      if (inserted.changes) {
        return
      }
      existingProfileId = db
        .prepare('SELECT profile_id FROM task_console_session_env_overrides WHERE session_id = ?')
        .get(sessionId)?.profile_id
    } else {
      const map = (snapshot.sessionEnvOverrides ??= {})
      if (!Object.hasOwn(map, sessionId)) {
        map[sessionId] = {
          profileId: profile.id,
          envOverrides: allowed,
          createdAt: now,
          updatedAt: now
        }
        persist()
        return
      }
      existingProfileId = map[sessionId]?.profileId
    }
    if (existingProfileId !== profile.id) {
      throw new Error('此会话已经绑定了另一套 Agent 预设。')
    }
  }

  function getSessionEnvOverrides(sessionId: string): Record<string, string> | null {
    const json = db
      ?.prepare(
        'SELECT env_overrides_json FROM task_console_session_env_overrides WHERE session_id = ?'
      )
      .get(sessionId)?.env_overrides_json
    const filtered = filterSupportedTaskConsoleEnvOverrides(
      db
        ? typeof json === 'string'
          ? parseJsonObject(json)
          : null
        : snapshot.sessionEnvOverrides?.[sessionId]?.envOverrides
    )
    if (validateTaskConsoleEnvOverrides('claude', filtered)) {
      throw new Error('保存的 Agent 会话认证配置无效。')
    }
    return Object.keys(filtered).length > 0 ? filtered : null
  }

  return {
    getRoutingConfig,
    saveRoutingConfig,
    listProfiles,
    createProfile,
    updateProfile,
    deleteProfile,
    bindSessionEnv,
    getSessionEnvOverrides
  }
}
