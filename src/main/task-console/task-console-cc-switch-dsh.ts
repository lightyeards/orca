import { existsSync, readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { parse } from 'yaml'
import type { TaskConsoleCCSwitchProvider } from '../../shared/task-console/task-console-types'
import {
  field,
  hasControl,
  isAllowedEndpoint,
  objectField,
  parseObject,
  queryCCSwitch,
  taskConsoleCCSwitchDatabase
} from './task-console-cc-switch'

import {
  TASK_CONSOLE_DSH_CCSWITCH_ROUTE as ROUTE,
  taskConsoleDshModelId
} from '../../shared/task-console/task-console-env-overrides'
const KEY_ENV = 'ORCA_DSH_CC_SWITCH_API_KEY'
const EFFORTS = ['off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max']
const APIS = new Set(['openai-completions', 'openai-responses', 'anthropic-messages'])
const COMPAT_FLAGS = [
  'supportsStore',
  'supportsDeveloperRole',
  'supportsReasoningEffort',
  'supportsUsageInStreaming',
  'supportsFinishReason',
  'requiresToolResultName',
  'requiresAssistantAfterToolResult',
  'requiresThinkingAsText',
  'requiresReasoningContentOnAssistantMessages',
  'supportsThinkingTokenBudget',
  'supportsStrictMode',
  'supportsLongCacheRetention',
  'supportsMaxOutputTokens',
  'supportsEagerToolInputStreaming',
  'supportsCacheControlOnTools',
  'supportsTemperature',
  'forceAdaptiveThinking',
  'allowEmptySignature',
  'supportsStrictTools'
]
const COMPAT_ENUMS: Record<string, readonly string[]> = {
  maxTokensField: ['max_tokens', 'max_completion_tokens'],
  thinkingFormat: ['deepseek', 'qwen', 'qwen-chat-template', 'openrouter', 'zai'],
  thinkingTokenBudgetField: ['thinking_budget', 'thinking_tokens'],
  cacheControlFormat: ['anthropic', 'none']
}

function compat(input: unknown): Record<string, unknown> {
  const config = objectField(input)
  return Object.fromEntries(
    Object.entries(config).filter(([key, value]) =>
      typeof value === 'boolean'
        ? COMPAT_FLAGS.includes(key)
        : typeof value === 'string' &&
          Object.hasOwn(COMPAT_ENUMS, key) &&
          COMPAT_ENUMS[key].includes(value)
    )
  )
}

function reasoningEfforts(model: Record<string, unknown>): Record<string, string | null> | false {
  if (model.reasoning === false || model.reasoningEfforts === false) {
    return false
  }
  const raw = objectField(model.reasoningEfforts)
  const offered: Record<string, string | null> = {}
  for (const id of EFFORTS) {
    const value = id === 'off' && !Object.hasOwn(raw, id) ? raw.false : raw[id]
    if (
      value === null ||
      (typeof value === 'string' && value.length <= 24 && /^[a-z_-]*$/.test(value))
    ) {
      offered[id] = value
    }
  }
  if (Object.keys(offered).length) {
    return offered
  }
  return model.reasoning === true
    ? { off: null, low: 'low', medium: 'medium', high: 'high' }
    : false
}

function capacities(model: Record<string, unknown>): Record<string, number> {
  const limits = objectField(model.limit)
  return Object.fromEntries(
    [
      ['contextWindow', limits.context ?? model.contextWindow],
      ['maxTokens', limits.output ?? model.maxTokens]
    ].filter(([, value]) => typeof value === 'number' && Number.isSafeInteger(value) && value > 0)
  )
}

function dshModels(settings: Record<string, unknown>) {
  return Object.entries(objectField(settings.models))
    .slice(0, 200)
    .flatMap(([id, value]) => {
      if (
        !id ||
        id.length > 256 ||
        hasControl(id) ||
        id.trim() !== id ||
        !value ||
        typeof value !== 'object' ||
        Array.isArray(value)
      ) {
        return []
      }
      const model = objectField(value)
      const suppliedInputs = objectField(model.modalities).input ?? model.input
      const input = Array.isArray(suppliedInputs)
        ? suppliedInputs.filter((item: unknown) => item === 'text' || item === 'image')
        : []
      const compatibility = compat(model.compat)
      return [
        {
          id,
          ...capacities(model),
          ...(input.length > 0 ? { input } : {}),
          reasoningEfforts: reasoningEfforts(model),
          ...(Object.keys(compatibility).length ? { compat: compatibility } : {})
        }
      ]
    })
}

export function listTaskConsoleDshProviders(
  path = taskConsoleCCSwitchDatabase()
): TaskConsoleCCSwitchProvider[] {
  return queryCCSwitch(path, (db) =>
    db
      .prepare(
        `SELECT id, name, settings_config FROM providers
       WHERE app_type = 'dsh' AND length(id) BETWEEN 1 AND 200
         AND length(settings_config) <= 262144 ORDER BY name, id LIMIT 500`
      )
      .all()
      .flatMap(({ id, name, settings_config }) => {
        if (typeof id !== 'string' || typeof name !== 'string') {
          return []
        }
        const settings = parseObject(settings_config)
        if (!settings) {
          return []
        }
        const configured = dshModels(settings)
        const defaultModel = configured[0]?.id
        return [
          {
            id,
            name: name.slice(0, 200),
            models: configured.map((model) => model.id),
            ...(defaultModel ? { defaultModel } : {}),
            modelEfforts: Object.fromEntries(
              configured.map(({ id: model, reasoningEfforts: offered }) => [
                model,
                offered ? Object.keys(offered) : []
              ])
            )
          }
        ]
      })
  )
}

function boundedConfigFile(path: string): string | undefined {
  if (!existsSync(path)) {
    return undefined
  }
  const stat = statSync(path)
  return stat.isFile() && stat.size < 1_048_576 ? readFileSync(path, 'utf8') : undefined
}

function nativeDshCredential(
  id: string,
  ref: string,
  path: string,
  home: string
): string | undefined {
  if (ref !== `CC_SWITCH_DSH_${id.replaceAll('-', '_').toUpperCase()}`) {
    return undefined
  }
  try {
    const override = field(
      parseObject(boundedConfigFile(join(path, '..', 'settings.json'))) ?? {},
      'dshConfigDir'
    )
    const configured = override || process.env.DSH_HOME || join(home, '.dsh')
    // Windows UNC can name WSL or a network computer; don't adopt a cross-host credential store.
    if (isAbsolute(configured) && !configured.startsWith('\\\\') && !configured.startsWith('//')) {
      const text = boundedConfigFile(join(configured, '.credentials.yaml'))
      const document: unknown = text ? parse(text, { maxAliasCount: 0 }) : null
      const key = field(objectField(objectField(document).refs), ref)
      if (key) {
        return key
      }
    }
  } catch {
    // Reject malformed local references without displaying paths or secrets from YAML parser errors.
    return undefined
  }
  return undefined
}

export function resolveTaskConsoleDshProvider(
  id: string,
  selection: string | undefined,
  path = taskConsoleCCSwitchDatabase(),
  home = homedir()
): { env: Record<string, string>; patch: unknown[] } {
  const row = queryCCSwitch(path, (db) =>
    db
      .prepare(
        `SELECT settings_config FROM providers
       WHERE app_type = 'dsh' AND id = ? AND length(settings_config) <= 262144`
      )
      .get(id)
  )
  const settings = parseObject(row?.settings_config)
  if (!settings) {
    throw new Error('CC Switch 中找不到所选 DeepSeek Harness 提供商。')
  }
  const api = field(settings, 'api')
  const options = objectField(settings.options)
  const endpoint = field(options, 'baseURL')
  if (!api || !APIS.has(api) || !endpoint || !isAllowedEndpoint(endpoint)) {
    throw new Error('DeepSeek Harness 提供商需要受支持的直连协议和 HTTPS（或本机回环）端点。')
  }
  if (
    Object.keys(objectField(options.headers)).length ||
    Object.keys(objectField(settings.headers)).length
  ) {
    throw new Error('该 CC Switch 提供商需要自定义请求头，Orca 不会复制这些请求头。')
  }
  const ref = field(settings, 'apiKeyEnv')
  const key =
    field(options, 'apiKey') || (ref ? nativeDshCredential(id, ref, path, home) : undefined)
  if (!key || key === 'PROXY_MANAGED' || key.length > 16384 || hasControl(key)) {
    throw new Error(
      '该 DeepSeek Harness 提供商未保存可直接使用的 API 密钥。官方登录请用本机 CLI 配置。'
    )
  }
  const models = dshModels(settings)
  const selected = models.find(
    ({ id: model }) =>
      !selection ||
      selection === model ||
      selection === taskConsoleDshModelId(model) ||
      selection === `${ROUTE}/${model}`
  )
  if (!selected) {
    throw new Error('当前模型不在所选 CC Switch DeepSeek Harness 提供商的模型列表中。')
  }
  const compatibility = compat(settings.compat)
  return {
    env: { [KEY_ENV]: key },
    patch: [
      {
        insert: [
          {
            id: 'orca-task-console-provider',
            name: '@deepseek-ai/dsh-llm-pi-ai/provider',
            config: {
              provider: ROUTE,
              displayName: 'CC Switch',
              api,
              baseURL: endpoint,
              apiKeyEnv: KEY_ENV,
              models,
              ...(Object.keys(compatibility).length ? { compat: compatibility } : {})
            }
          }
        ]
      },
      { id: 'acp', config: { provider: ROUTE, model: selected.id } }
    ]
  }
}
