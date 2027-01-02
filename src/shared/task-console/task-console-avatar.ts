import { ALL_TUI_AGENTS } from '../agent-launch/catalog/tui-agent-display-names'
import type { TuiAgent } from '../agent-launch/catalog/tui-agent'
import { mascotAvatar, PICKABLE_BOT_MASCOT_IDS } from '../bot-avatar'

export const TASK_CONSOLE_MASCOT_AVATARS = PICKABLE_BOT_MASCOT_IDS.map(mascotAvatar)
export const DEFAULT_TASK_CONSOLE_AVATAR = mascotAvatar('A1')
export const TASK_CONSOLE_AVATAR_SIZE = 128
export const TASK_CONSOLE_AVATAR_DATA_PREFIX = 'data:image/png;base64,'
export const MAX_TASK_CONSOLE_AVATAR_BASE64_CHARS = 96 * 1024

const AGENT_AVATAR_PREFIX = 'agent:'

/** Agent identity icons offered beside the mascots; each is persisted as `agent:<id>`. */
export const TASK_CONSOLE_AGENT_AVATARS = ALL_TUI_AGENTS.map(
  (agent) => `${AGENT_AVATAR_PREFIX}${agent}`
)

export function taskConsoleAvatarAgentId(value: string): TuiAgent | null {
  if (!value.startsWith(AGENT_AVATAR_PREFIX)) {
    return null
  }
  const id = value.slice(AGENT_AVATAR_PREFIX.length)
  return ALL_TUI_AGENTS.find((agent) => agent === id) ?? null
}

export function taskConsoleAgentAvatar(agent: TuiAgent): string {
  return `${AGENT_AVATAR_PREFIX}${agent}`
}

/** Only an inline, bounded PNG is eligible to load as an image. Legacy avatar values are text. */
export function taskConsoleAvatarData(value: string): string | null {
  if (!value.startsWith(TASK_CONSOLE_AVATAR_DATA_PREFIX)) {
    return null
  }
  const encoded = value.slice(TASK_CONSOLE_AVATAR_DATA_PREFIX.length)
  return encoded.length > 0 &&
    encoded.length <= MAX_TASK_CONSOLE_AVATAR_BASE64_CHARS &&
    encoded.length % 4 === 0 &&
    /^[A-Za-z0-9+/]+={0,2}$/.test(encoded)
    ? encoded
    : null
}

const UPLOAD_PREFIX = 'upload:'
const UPLOAD_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

export function taskConsoleAvatarUploadId(value: string): string | null {
  if (!value.startsWith(UPLOAD_PREFIX)) {
    return null
  }
  const id = value.slice(UPLOAD_PREFIX.length)
  return UPLOAD_ID_RE.test(id) ? id : null
}
