import { homedir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { TaskConsoleCCSwitchProvider } from '../../shared/task-console/task-console-types'

export function taskConsoleCCSwitchDatabase(home = homedir()): string {
  return join(home, '.cc-switch', 'cc-switch.db')
}

function queryCCSwitch<T>(path: string, read: (db: DatabaseSync) => T): T {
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
        `SELECT id, name, CASE WHEN length(settings_config) <= 262144 AND json_valid(settings_config) THEN json_extract(settings_config, '$.env.ANTHROPIC_MODEL') END AS model FROM providers WHERE app_type = 'claude' AND length(id) BETWEEN 1 AND 200 ORDER BY name, id LIMIT 500`
      )
      .all()
      .flatMap(({ id, name, model }) => {
        if (typeof id !== 'string' || typeof name !== 'string') {
          return []
        }
        return [
          {
            id,
            name: name.slice(0, 200),
            ...(typeof model === 'string' &&
            model.trim() &&
            model.length <= 512 &&
            !hasControl(model)
              ? { defaultModel: model.trim() }
              : {})
          }
        ]
      })
  )
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function parseObject(value: unknown): Record<string, unknown> | null {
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

function objectField(value: unknown): Record<string, unknown> {
  return isObject(value) ? value : {}
}

function field(object: Record<string, unknown>, key: string): string | undefined {
  const value = object[key]
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}

function hasControl(value: string): boolean {
  return Array.from(value).some((character) => character < ' ' || character.charCodeAt(0) === 127)
}

function isAllowedEndpoint(value: string): boolean {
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

export function resolveTaskConsoleCCSwitchProvider(
  id: string,
  path = taskConsoleCCSwitchDatabase()
): Record<string, string> {
  const row = queryCCSwitch(path, (db) =>
    db
      .prepare(
        "SELECT settings_config, meta FROM providers WHERE app_type = 'claude' AND id = ? AND length(settings_config) <= 262144 AND length(coalesce(meta, '')) <= 65536"
      )
      .get(id)
  )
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
  for (const modelKey of [
    'ANTHROPIC_MODEL',
    'CLAUDE_CODE_SUBAGENT_MODEL',
    'ANTHROPIC_DEFAULT_HAIKU_MODEL',
    'ANTHROPIC_DEFAULT_SONNET_MODEL',
    'ANTHROPIC_DEFAULT_OPUS_MODEL'
  ]) {
    const model = field(env, modelKey)
    if (model && model.length <= 512 && !hasControl(model)) {
      result[modelKey] = model
    }
  }
  return result
}
