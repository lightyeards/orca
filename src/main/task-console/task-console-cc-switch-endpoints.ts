import type {
  TaskConsoleCCSwitchEndpointChannel,
  TaskConsoleCCSwitchEndpointGroup
} from '../../shared/task-console/task-console-types'
import {
  field,
  isAllowedEndpoint,
  objectField,
  parseObject,
  queryCCSwitch,
  taskConsoleCCSwitchDatabase
} from './task-console-cc-switch'

const SUPPORTED_APP_TYPES = new Set(['claude', 'dsh', 'opencode', 'codex', 'gemini'])

function extractEndpointUrl(appType: string, settings: Record<string, unknown>): string | null {
  const env = objectField(settings.env)
  const options = objectField(settings.options)
  const provider = objectField(settings.provider)
  const providerOptions = objectField(provider.options)
  const candidates: (string | undefined)[] =
    appType === 'claude'
      ? [field(env, 'ANTHROPIC_BASE_URL'), field(settings, 'baseURL'), field(options, 'baseURL')]
      : [
          field(options, 'baseURL'),
          field(settings, 'baseURL'),
          field(providerOptions, 'baseURL'),
          field(provider, 'baseURL'),
          field(env, 'OPENAI_BASE_URL'),
          field(env, 'ANTHROPIC_BASE_URL')
        ]
  for (const candidate of candidates) {
    if (candidate && isAllowedEndpoint(candidate)) {
      return candidate.replace(/\/+$/, '')
    }
  }
  // OpenCode entries sometimes store provider objects nested under `provider.<key>.options.baseURL`.
  for (const nested of Object.values(provider)) {
    const nestedObj = objectField(nested)
    const nestedUrl =
      field(objectField(nestedObj.options), 'baseURL') ?? field(nestedObj, 'baseURL')
    if (nestedUrl && isAllowedEndpoint(nestedUrl)) {
      return nestedUrl.replace(/\/+$/, '')
    }
  }
  return null
}

/**
 * Read-only aggregation of local CC Switch providers grouped by normalized endpoint hostname.
 * Never reads, logs, or returns any credentials or API keys.
 */
export function listTaskConsoleCCSwitchEndpointGroups(
  path = taskConsoleCCSwitchDatabase()
): TaskConsoleCCSwitchEndpointGroup[] {
  const rows = queryCCSwitch(path, (db) =>
    db
      .prepare(
        `SELECT id, app_type, name,
                CASE WHEN length(settings_config) <= 262144 THEN settings_config END AS config
         FROM providers
         WHERE length(id) BETWEEN 1 AND 200
         ORDER BY app_type, name, id
         LIMIT 500`
      )
      .all()
  )
  const grouped = new Map<
    string,
    { providerNames: Set<string>; channels: TaskConsoleCCSwitchEndpointChannel[] }
  >()
  for (const row of rows) {
    const id = row.id
    const appType = row.app_type
    const name = row.name
    if (
      typeof id !== 'string' ||
      typeof appType !== 'string' ||
      typeof name !== 'string' ||
      !SUPPORTED_APP_TYPES.has(appType)
    ) {
      continue
    }
    const settings = parseObject(row.config)
    if (!settings) {
      continue
    }
    const endpoint = extractEndpointUrl(appType, settings)
    if (!endpoint) {
      continue
    }
    let endpointHost: string
    try {
      endpointHost = new URL(endpoint).hostname.toLowerCase()
    } catch {
      continue
    }
    if (!endpointHost) {
      continue
    }
    const providerName = name.trim().slice(0, 200) || id
    let entry = grouped.get(endpointHost)
    if (!entry) {
      entry = { providerNames: new Set(), channels: [] }
      grouped.set(endpointHost, entry)
    }
    entry.providerNames.add(providerName)
    entry.channels.push({
      appType,
      providerId: id,
      providerName,
      endpoint
    })
  }
  return [...grouped.entries()]
    .map(([endpointHost, entry]) => ({
      endpointHost,
      providerNames: [...entry.providerNames].sort((a, b) => a.localeCompare(b)),
      channels: entry.channels
    }))
    .sort((left, right) => {
      if (right.channels.length !== left.channels.length) {
        return right.channels.length - left.channels.length
      }
      return left.endpointHost.localeCompare(right.endpointHost)
    })
}
