import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { overlayLaunchEnvironment } from '../../shared/shell/launch/environment-overlay'
import { isNativeLocalLocation } from '../../shared/execution-host/execution-host'
import { isAgentSessionId } from '../../shared/agent-session/identity/agent-session-id'
import { isTaskConsoleEnvSessionId } from '../../shared/task-console/task-console-env-overrides'
import type { AcpStructuredLaunch } from '../acp/launch/acp-structured-launch-resolution'
import type { StructuredAgentLaunchPartResolver } from '../runtime/agent-session/launch/structured-agent-launch-composition'
import { callTaskConsoleStorage } from '../task-console/task-console-storage-client'

export async function resolveDshTaskConsoleLaunch(input: {
  sessionId: string
  model?: string
  dataDirectory: string
  location: { executionHostId: string; wslDistro: string | null }
}): Promise<{ args: string[]; env: Record<string, string> } | null> {
  if (!isTaskConsoleEnvSessionId(input.sessionId)) {
    return null
  }
  if (!isAgentSessionId(input.sessionId) || !isNativeLocalLocation(input.location)) {
    throw new Error('CC Switch 的 DeepSeek Harness 提供商仅支持同一宿主机上的原生 DSH。')
  }
  const base = join(input.dataDirectory, 'task-console')
  const launch = await callTaskConsoleStorage(
    base,
    'resolveDshSessionProvider',
    input.sessionId,
    input.model
  )
  const dir = join(base, 'dsh-provider-patches')
  const text = JSON.stringify(launch.patch)
  // The patch contains route metadata only; the credential goes to this child via apiKeyEnv.
  if (Object.values(launch.env).some((key) => text.includes(JSON.stringify(key).slice(1, -1)))) {
    throw new Error('DeepSeek Harness 配置把凭据混入了路由字段，无法安全使用。')
  }
  const hash = createHash('sha256').update(text).digest('hex')
  const patch = join(dir, `${input.sessionId}-${hash}.json`)
  await mkdir(dir, { recursive: true, mode: 0o700 })
  await writeFile(patch, text, { mode: 0o600, flag: 'wx' }).catch(async (error: unknown) => {
    if (
      !(error instanceof Error && 'code' in error && error.code === 'EEXIST') ||
      (await readFile(patch, 'utf8')) !== text
    ) {
      throw error
    }
  })
  return { args: ['--patch', patch], env: launch.env }
}

export function withDshTaskConsoleProvider(
  part: StructuredAgentLaunchPartResolver<AcpStructuredLaunch>,
  dataDirectory: string
): StructuredAgentLaunchPartResolver<AcpStructuredLaunch> {
  return async (basis, identity) => {
    const upstream = await part(basis, identity)
    const dsh = await resolveDshTaskConsoleLaunch({
      sessionId: identity.sessionId,
      model: basis.record.options?.model,
      dataDirectory,
      location: basis.record.location
    })
    if (!dsh) {
      return upstream
    }
    const overlay = overlayLaunchEnvironment(
      { env: upstream.env, envToDelete: [...upstream.inheritedEnvToDelete] },
      process.platform,
      dsh.env
    )
    return {
      ...upstream,
      launch: { ...upstream.launch, args: [...upstream.launch.args, ...dsh.args] },
      env: overlay.env,
      inheritedEnvToDelete: overlay.envToDelete
    }
  }
}
