import { join } from 'node:path'
import { resolveAbsoluteDirOverride } from '../../shared/file-access/absolute-dir-override'
import { isTaskConsoleEnvSessionId } from '../../shared/task-console/task-console-env-overrides'
import { callTaskConsoleStorage } from './task-console-storage-client'

export async function resolveTaskConsoleSessionEnvOverrides(
  session: { sessionId: string; provider: string },
  userDataPath: string,
  wslDistro: string | null = null
): Promise<Record<string, string> | null> {
  if (session.provider !== 'claude' || !isTaskConsoleEnvSessionId(session.sessionId)) {
    return null
  }
  return callTaskConsoleStorage(
    join(userDataPath, 'task-console'),
    'resolveClaudeSessionEnv',
    session.sessionId,
    wslDistro
  )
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
