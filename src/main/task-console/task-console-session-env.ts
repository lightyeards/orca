import { homedir } from 'node:os'
import { join } from 'node:path'
import { resolveAbsoluteDirOverride } from '../../shared/file-access/absolute-dir-override'
import {
  isTaskConsoleEnvSessionId,
  TASK_CONSOLE_CC_SWITCH_SOURCE,
  validateTaskConsoleEnvOverrides
} from '../../shared/task-console/task-console-env-overrides'
import {
  resolveTaskConsoleCCSwitchProvider,
  taskConsoleCCSwitchDatabase
} from './task-console-cc-switch'
import { callTaskConsoleStorage } from './task-console-storage-client'

export async function resolveTaskConsoleSessionEnvOverrides(
  session: { sessionId: string; provider: string },
  userDataPath: string,
  wslDistro: string | null = null
): Promise<Record<string, string> | null> {
  if (session.provider !== 'claude' || !isTaskConsoleEnvSessionId(session.sessionId)) {
    return null
  }
  const overrides = await callTaskConsoleStorage(
    join(userDataPath, 'task-console'),
    'getSessionEnvOverrides',
    session.sessionId
  )
  if (!overrides) {
    throw new Error('此 Claude 会话的 Agent 预设绑定缺失，无法安全启动。')
  }
  return resolveTaskConsoleClaudeProviderConfig(overrides, wslDistro)
}

export function resolveTaskConsoleClaudeProviderConfig(
  overrides: Record<string, string>,
  wslDistro: string | null,
  home = homedir()
): Record<string, string> {
  const { [TASK_CONSOLE_CC_SWITCH_SOURCE]: source, ...env } = overrides
  if (!source) {
    return env
  }
  const error = validateTaskConsoleEnvOverrides('claude', overrides)
  if (error) {
    throw new Error(error)
  }
  if (wslDistro) {
    throw new Error(
      'CC Switch 模式目前只支持宿主机上的 Claude CLI，不会把 Windows 凭据转交给 WSL。'
    )
  }
  const dir = resolveAbsoluteDirOverride(
    env.CLAUDE_CONFIG_DIR,
    env.CLAUDE_CONFIG_DIR ? '' : join(home, '.claude')
  )
  if (!dir) {
    throw new Error('CLAUDE_CONFIG_DIR 必须是绝对路径。')
  }
  const provider = resolveTaskConsoleCCSwitchProvider(source, taskConsoleCCSwitchDatabase(home))
  return { ...provider, ...env, CLAUDE_CONFIG_DIR: dir }
}

export async function resolveTaskConsoleClaudeAccountHome(
  session: { sessionId: string; provider: string },
  userDataPath: string,
  wslDistro: string | null
): Promise<{ variable: 'CLAUDE_CONFIG_DIR'; path: string } | null> {
  const overrides = await resolveTaskConsoleSessionEnvOverrides(session, userDataPath, wslDistro)
  const configDir = overrides?.CLAUDE_CONFIG_DIR
  if (!configDir) {
    return null
  }
  const path = resolveAbsoluteDirOverride(configDir, '', wslDistro ? 'linux' : process.platform)
  if (!path) {
    throw new Error('CLAUDE_CONFIG_DIR 必须是 Agent 所在宿主的绝对路径。')
  }
  return { variable: 'CLAUDE_CONFIG_DIR', path }
}
