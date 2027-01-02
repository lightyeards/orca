export const TASK_CONSOLE_ENV_SESSION_PREFIX = 'tc-env-'
export const TASK_CONSOLE_REVIEW_SESSION_PREFIX = 'tc-review-'
export const TASK_CONSOLE_INSPECT_SESSION_PREFIX = 'tc-inspect-'
export const TASK_CONSOLE_DISCUSSION_SESSION_PREFIX = `${TASK_CONSOLE_REVIEW_SESSION_PREFIX}discussion-`
export const TASK_CONSOLE_INSPECT_DISCUSSION_SESSION_PREFIX = `${TASK_CONSOLE_INSPECT_SESSION_PREFIX}discussion-`
export const TASK_CONSOLE_CHAT_DISCUSSION_SESSION_PREFIX = 'tc-chat-discussion-'

function stripTaskConsoleEnvPrefix(sessionId: string): string {
  return sessionId.startsWith(TASK_CONSOLE_ENV_SESSION_PREFIX)
    ? sessionId.slice(TASK_CONSOLE_ENV_SESSION_PREFIX.length)
    : sessionId
}

export function isTaskConsoleDiscussionSessionId(sessionId: string): boolean {
  const bare = stripTaskConsoleEnvPrefix(sessionId)
  return (
    bare.startsWith(TASK_CONSOLE_DISCUSSION_SESSION_PREFIX) ||
    bare.startsWith(TASK_CONSOLE_INSPECT_DISCUSSION_SESSION_PREFIX) ||
    bare.startsWith(TASK_CONSOLE_CHAT_DISCUSSION_SESSION_PREFIX)
  )
}

export function isTaskConsoleInspectSessionId(sessionId: string): boolean {
  return stripTaskConsoleEnvPrefix(sessionId).startsWith(TASK_CONSOLE_INSPECT_SESSION_PREFIX)
}

export function isTaskConsoleReviewSessionId(sessionId: string): boolean {
  return stripTaskConsoleEnvPrefix(sessionId).startsWith(TASK_CONSOLE_REVIEW_SESSION_PREFIX)
}

export function taskConsoleReadOnlySessionMode(
  sessionId: string
): 'look-around' | 'reply-only' | null {
  return isTaskConsoleInspectSessionId(sessionId)
    ? 'look-around'
    : isTaskConsoleReviewSessionId(sessionId)
      ? 'reply-only'
      : null
}
// Preset reference; only the resolved settings reach the Claude launch environment.
export const TASK_CONSOLE_CC_SWITCH_SOURCE = 'TASK_CONSOLE_CC_SWITCH_SOURCE'
export const TASK_CONSOLE_DSH_CC_SWITCH_SOURCE = 'TASK_CONSOLE_DSH_CC_SWITCH_SOURCE'
export const TASK_CONSOLE_DSH_CCSWITCH_ROUTE = 'orca-task-console'

export function taskConsoleDshModelId(model: string): string {
  return JSON.stringify([TASK_CONSOLE_DSH_CCSWITCH_ROUTE, model])
}

export function isTaskConsoleEnvSessionId(sessionId: string): boolean {
  return sessionId.startsWith(TASK_CONSOLE_ENV_SESSION_PREFIX)
}

export const TASK_CONSOLE_SUPPORTED_ENV_OVERRIDE_KEYS = [
  'ANTHROPIC_BASE_URL',
  'ANTHROPIC_API_KEY',
  'ANTHROPIC_AUTH_TOKEN',
  'ANTHROPIC_MODEL',
  'CLAUDE_CODE_SUBAGENT_MODEL',
  'CLAUDE_CONFIG_DIR',
  TASK_CONSOLE_CC_SWITCH_SOURCE,
  TASK_CONSOLE_DSH_CC_SWITCH_SOURCE
] as const

const SUPPORTED_KEYS = new Set<string>(TASK_CONSOLE_SUPPORTED_ENV_OVERRIDE_KEYS)

export function unsupportedTaskConsoleEnvOverrideKeys(
  envOverrides: Readonly<Record<string, string>> | null | undefined
): string[] {
  if (!envOverrides) {
    return []
  }
  return Object.entries(envOverrides)
    .filter(
      ([key, value]) =>
        typeof value === 'string' && value.trim().length > 0 && !SUPPORTED_KEYS.has(key)
    )
    .map(([key]) => key)
}

export function filterSupportedTaskConsoleEnvOverrides(
  envOverrides: Readonly<Record<string, string>> | null | undefined
): Record<string, string> {
  if (!envOverrides) {
    return {}
  }
  const filtered: Record<string, string> = {}
  for (const [key, value] of Object.entries(envOverrides)) {
    if (!SUPPORTED_KEYS.has(key) || typeof value !== 'string') {
      continue
    }
    const trimmed = value.trim()
    if (trimmed.length > 0) {
      filtered[key] = trimmed
    }
  }
  return filtered
}

export function needsIsolatedClaudeAuth(overrides?: Readonly<Record<string, string>>): boolean {
  return Boolean(
    overrides?.ANTHROPIC_BASE_URL ||
    overrides?.ANTHROPIC_API_KEY ||
    overrides?.ANTHROPIC_AUTH_TOKEN ||
    overrides?.CLAUDE_CONFIG_DIR
  )
}

export function validateTaskConsoleEnvOverrides(
  agent: string,
  overrides: Readonly<Record<string, string>> | null | undefined
): string | null {
  const unsupported = unsupportedTaskConsoleEnvOverrideKeys(overrides)
  if (unsupported.length > 0) {
    return `Structured Chat 暂不支持以下预设环境变量：${unsupported.join(', ')}`
  }
  const env = filterSupportedTaskConsoleEnvOverrides(overrides)
  if (env[TASK_CONSOLE_DSH_CC_SWITCH_SOURCE]) {
    const providerId = env[TASK_CONSOLE_DSH_CC_SWITCH_SOURCE]
    return agent === 'dsh' &&
      Object.keys(env).length === 1 &&
      /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(providerId) &&
      providerId.length <= 200
      ? null
      : '请选择有效的 DeepSeek Harness CC Switch 提供商。'
  }
  if (Object.keys(env).length > 0 && agent !== 'claude') {
    return 'Anthropic 和 Claude 环境变量仅适用于 Claude 预设。'
  }
  if (env[TASK_CONSOLE_CC_SWITCH_SOURCE]) {
    const providerId = env[TASK_CONSOLE_CC_SWITCH_SOURCE]
    if (
      providerId === 'claude-live-config' ||
      providerId.length > 200 ||
      Array.from(providerId).some((character) => character < ' ' || character.charCodeAt(0) === 127)
    ) {
      return '请重新选择 CC Switch 中的具体 Claude 提供商。'
    }
    if (env.ANTHROPIC_BASE_URL || env.ANTHROPIC_API_KEY || env.ANTHROPIC_AUTH_TOKEN) {
      return '使用 CC Switch 时不能同时在 Agent 预设保存网关或密钥。'
    }
  }
  if (env.ANTHROPIC_BASE_URL && !env.ANTHROPIC_API_KEY && !env.ANTHROPIC_AUTH_TOKEN) {
    return '请为自定义网关配置专用的 API Key 或认证令牌。'
  }
  return null
}
