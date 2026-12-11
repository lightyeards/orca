import { homedir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { TaskConsoleCCSwitchProvider } from '../../shared/task-console/task-console-types'
import { resolveAbsoluteDirOverride } from '../../shared/file-access/absolute-dir-override'
import {
  TASK_CONSOLE_CC_SWITCH_SOURCE,
  validateTaskConsoleEnvOverrides
} from '../../shared/task-console/task-console-env-overrides'

const CLAUDE_MODEL_KEYS = [
  'ANTHROPIC_MODEL',
  'CLAUDE_CODE_SUBAGENT_MODEL',
  'ANTHROPIC_DEFAULT_HAIKU_MODEL',
  'ANTHROPIC_DEFAULT_SONNET_MODEL',
  'ANTHROPIC_DEFAULT_OPUS_MODEL'
]
const OPENCODE_GO_ANTHROPIC_BASE_URLS = new Set([
  'https://opencode.ai/zen/go',
  'https://opencode.ai/inference/go',
  'https://opencode.ai/inference/go/anthropic'
])

export function taskConsoleCCSwitchDatabase(home = homedir()): string {
  return join(home, '.cc-switch', 'cc-switch.db')
}

export function queryCCSwitch<T>(path: string, read: (db: DatabaseSync) => T): T {
  let db: DatabaseSync | undefined
  try {
    db = new DatabaseSync(path, { readOnly: true, timeout: 150 })
    db.exec('PRAGMA trusted_schema = OFF')
    return read(db)
  } catch {
    throw new Error(
      '无法读取 CC Switch 提供商数据库。请检查本机 ~/.cc-switch/cc-switch.db、版本及文件权限。'
    )
  } finally {
    db?.close()
  }
}

export function listTaskConsoleCCSwitchProviders(
  path = taskConsoleCCSwitchDatabase()
): TaskConsoleCCSwitchProvider[] {
  return queryCCSwitch(path, (db) =>
    db
      .prepare(
        `SELECT id, name, CASE WHEN length(settings_config) <= 262144 THEN settings_config END AS config
         FROM providers WHERE app_type = 'claude' AND length(id) BETWEEN 1 AND 200 ORDER BY name, id LIMIT 500`
      )
      .all()
      .flatMap(({ id, name, config }) => {
        if (typeof id !== 'string' || typeof name !== 'string') {
          return []
        }
        const settings = parseObject(config) ?? {}
        const env = objectField(settings.env)
        const envModels = CLAUDE_MODEL_KEYS.map((key) => modelId(env[key]))
        const defaultModel = envModels[0]
        const models = [...new Set(envModels)].filter((id) => id !== undefined)
        return [{ id, name: name.slice(0, 200), ...(defaultModel && { defaultModel }), models }]
      })
  )
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

export function parseObject(value: unknown): Record<string, unknown> | null {
  if (typeof value !== 'string') {
    return null
  }
  try {
    const object: unknown = JSON.parse(value)
    return isObject(object) ? object : null
  } catch {
    return null
  }
}

export function objectField(value: unknown): Record<string, unknown> {
  return isObject(value) ? value : {}
}

export function field(object: Record<string, unknown>, key: string): string | undefined {
  const value = object[key]
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}

export function hasControl(value: string): boolean {
  return Array.from(value).some((character) => character < ' ' || character.charCodeAt(0) === 127)
}

function modelId(value: unknown): string | undefined {
  return typeof value === 'string' && value.length <= 512 && !hasControl(value)
    ? value.trim() || undefined
    : undefined
}

export function isTaskConsoleCCSwitchOpenCodeGo(
  providerId: unknown,
  path = taskConsoleCCSwitchDatabase()
): boolean {
  if (typeof providerId !== 'string' || !providerId || providerId.length > 200) {
    return false
  }
  const provider = readProvider(providerId, path)
  const cfg = parseObject(provider?.settings_config)
  const meta = provider?.meta == null ? {} : parseObject(provider.meta)
  if (!cfg || !meta) {
    return false
  }
  const endpoint = field(objectField(cfg.env), 'ANTHROPIC_BASE_URL')
  const protocol = field(meta, 'apiFormat') ?? field(cfg, 'apiFormat') ?? field(cfg, 'api_format')
  return Boolean(
    endpoint &&
    OPENCODE_GO_ANTHROPIC_BASE_URLS.has(endpoint.replace(/\/+$/, '')) &&
    (!protocol || protocol === 'anthropic')
  )
}

export function isAllowedEndpoint(value: string): boolean {
  try {
    const url = new URL(value)
    if (url.username || url.password || url.hash || url.search) {
      return false
    }
    return (
      url.protocol === 'https:' ||
      (url.protocol === 'http:' && ['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname))
    )
  } catch {
    return false
  }
}

function readProvider(id: string, path: string) {
  return queryCCSwitch(path, (db) =>
    db
      .prepare(
        `SELECT settings_config, meta FROM providers WHERE app_type = 'claude' AND id = ?
         AND length(settings_config) <= 262144 AND length(coalesce(meta, '')) <= 65536`
      )
      .get(id)
  )
}

export function resolveTaskConsoleCCSwitchProvider(
  id: string,
  path = taskConsoleCCSwitchDatabase()
): Record<string, string> {
  const row = readProvider(id, path)
  if (!row) {
    throw new Error('CC Switch 中找不到所选 Claude 提供商，或其配置过大。请重新选择。')
  }
  const cfg = parseObject(row.settings_config)
  const meta = row.meta == null ? {} : parseObject(row.meta)
  if (!cfg || !meta) {
    throw new Error('所选 CC Switch 提供商的配置格式不受支持。')
  }
  const env = objectField(cfg.env)
  const protocol = field(meta, 'apiFormat') ?? field(cfg, 'apiFormat') ?? field(cfg, 'api_format')
  if (protocol && protocol !== 'anthropic') {
    throw new Error(
      '所选提供商需要 CC Switch 转换协议，无法直接交给 Claude CLI。请选择原生 Anthropic Messages 提供商。'
    )
  }
  const endpoint = field(env, 'ANTHROPIC_BASE_URL')
  const token = field(env, 'ANTHROPIC_AUTH_TOKEN')
  const key = field(env, 'ANTHROPIC_API_KEY')
  const secret = token ?? key
  if (
    !endpoint ||
    !isAllowedEndpoint(endpoint) ||
    !secret ||
    secret === 'PROXY_MANAGED' ||
    secret.length > 16384 ||
    hasControl(secret) ||
    (token && key && token !== key)
  ) {
    throw new Error(
      '所选 CC Switch 提供商没有可直接使用的安全端点和单一凭据。官方登录请选本机 CLI 账号。'
    )
  }
  const result: Record<string, string> = {
    ANTHROPIC_BASE_URL: endpoint,
    [token ? 'ANTHROPIC_AUTH_TOKEN' : 'ANTHROPIC_API_KEY']: secret
  }
  for (const modelKey of CLAUDE_MODEL_KEYS) {
    const model = modelId(env[modelKey])
    if (model) {
      result[modelKey] = model
    }
  }
  return result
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
