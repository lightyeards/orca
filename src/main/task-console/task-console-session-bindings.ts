import { isAgentSessionId } from '../../shared/agent-session/lifecycle/agent-session-record'
import type { TaskConsoleAgentProfile } from '../../shared/task-console/task-console-types'
import {
  filterSupportedTaskConsoleEnvOverrides,
  isTaskConsoleEnvSessionId,
  TASK_CONSOLE_CC_SWITCH_SOURCE,
  TASK_CONSOLE_DSH_CC_SWITCH_SOURCE,
  validateTaskConsoleEnvOverrides
} from '../../shared/task-console/task-console-env-overrides'
import type { TaskConsoleStore } from './task-console-db'
import { parseJsonObject } from './task-console-db-schema'
import { resolveTaskConsoleCCSwitchProvider } from './task-console-cc-switch'
import { resolveTaskConsoleDshProvider } from './task-console-cc-switch-dsh'

function savedProvider(overrides?: Record<string, string> | null): string | null {
  return (
    overrides?.[TASK_CONSOLE_DSH_CC_SWITCH_SOURCE] ??
    overrides?.[TASK_CONSOLE_CC_SWITCH_SOURCE] ??
    null
  )
}

export function taskConsoleSessionBindings(
  { db, snapshot, persist }: TaskConsoleStore,
  findProfile: (id: string) => TaskConsoleAgentProfile | null,
  validateProfileEnvironment: (profile: TaskConsoleAgentProfile) => void
) {
  function bindSessionEnv(
    sessionId: string,
    profileId: string | null,
    ccSwitchProviderId?: string,
    agent?: string,
    model?: string
  ): void {
    if (!isAgentSessionId(sessionId) || !isTaskConsoleEnvSessionId(sessionId)) {
      throw new Error('会话 ID 无法用于 Agent 预设绑定。')
    }
    const profile = profileId ? findProfile(profileId) : null
    const baseAgent = agent ?? profile?.baseAgent ?? 'claude'
    if (profile && profile.baseAgent !== baseAgent) {
      throw new Error('任务的底层 Agent 和预设不一致。')
    }
    if (ccSwitchProviderId === undefined && !profile) {
      throw new Error(`找不到智能体预设：${profileId}`)
    }
    if (profile && ccSwitchProviderId === undefined) {
      validateProfileEnvironment(profile)
    }
    const allowed =
      ccSwitchProviderId === undefined
        ? filterSupportedTaskConsoleEnvOverrides(profile?.envOverrides)
        : baseAgent === 'dsh'
          ? { [TASK_CONSOLE_DSH_CC_SWITCH_SOURCE]: ccSwitchProviderId }
          : {
              [TASK_CONSOLE_CC_SWITCH_SOURCE]: ccSwitchProviderId,
              ...(profile?.envOverrides.CLAUDE_CONFIG_DIR
                ? { CLAUDE_CONFIG_DIR: profile.envOverrides.CLAUDE_CONFIG_DIR }
                : {})
            }
    if (ccSwitchProviderId !== undefined || allowed[TASK_CONSOLE_DSH_CC_SWITCH_SOURCE]) {
      const validate = validateTaskConsoleEnvOverrides(baseAgent, allowed)
      const selected = savedProvider(allowed)
      if (
        validate ||
        !selected ||
        (ccSwitchProviderId !== undefined && selected.trim() !== ccSwitchProviderId)
      ) {
        throw new Error(validate ?? '请选择有效的 CC Switch 提供商。')
      }
      if (baseAgent === 'dsh') {
        resolveTaskConsoleDshProvider(selected, model)
      } else {
        resolveTaskConsoleCCSwitchProvider(selected)
      }
    }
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
        .run(sessionId, profileId, JSON.stringify(allowed), now, now)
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
          profileId,
          envOverrides: allowed,
          createdAt: now,
          updatedAt: now
        }
        persist()
        return
      }
      existingProfileId = map[sessionId]?.profileId
    }
    if (
      existingProfileId !== profileId ||
      savedProvider(getSessionEnvOverrides(sessionId)) !== savedProvider(allowed) ||
      Boolean(getSessionEnvOverrides(sessionId)?.[TASK_CONSOLE_DSH_CC_SWITCH_SOURCE]) !==
        Boolean(allowed[TASK_CONSOLE_DSH_CC_SWITCH_SOURCE])
    ) {
      throw new Error('此会话已经绑定了另一套 Agent 预设或供应商。')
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
    if (
      validateTaskConsoleEnvOverrides(
        filtered[TASK_CONSOLE_DSH_CC_SWITCH_SOURCE] ? 'dsh' : 'claude',
        filtered
      )
    ) {
      throw new Error('保存的 Agent 会话认证配置无效。')
    }
    return Object.keys(filtered).length > 0 ? filtered : null
  }

  return {
    bindSessionEnv,
    getSessionEnvOverrides,
    getSessionCCSwitchProvider: (sessionId: string) =>
      savedProvider(getSessionEnvOverrides(sessionId))
  }
}
