import { join } from 'node:path'
import { resolveAbsoluteDirOverride } from '../../shared/file-access/absolute-dir-override'
import { isTaskConsoleEnvSessionId } from '../../shared/task-console/task-console-env-overrides'
import { callTaskConsoleStorage } from './task-console-storage-client'

export async function resolveTaskConsoleSessionEnvOverrides(
  session: { sessionId: string; provider: string },
  userDataPath: string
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
  return overrides
}

export async function resolveTaskConsoleClaudeAccountHome(
  session: { sessionId: string; provider: string },
  userDataPath: string,
  wslDistro: string | null
): Promise<{ variable: 'CLAUDE_CONFIG_DIR'; path: string } | null> {
  const overrides = await resolveTaskConsoleSessionEnvOverrides(session, userDataPath)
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
