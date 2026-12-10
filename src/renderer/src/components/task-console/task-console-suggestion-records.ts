import type {
  TaskConsoleAttachment,
  TaskConsoleMessage
} from '../../../../shared/task-console/task-console-types'

export const suggestionRecord = 'task-console-suggestion'
export type SuggestionCandidate = {
  handle: string
  displayName: string
  agent: string
  model: string
  reason: string
  profileId: string | null
  profileUpdatedAt: number | null
  recommended: boolean
  routeRevision?: string
}

export type SuggestionVersion = {
  id: string
  revision: number
  nonce: string
  title: string
  original: string
  prompt: string
  candidates: SuggestionCandidate[]
  selectedHandle: string
  status: 'draft' | 'dispatching' | 'dispatched' | 'failed'
  taskAlias?: string
  error?: string
  launch?: {
    attempt: number
    taskId?: string
    recovery?: 'editable' | 'retry-bound' | 'locked'
  }
}

export type TaskConsoleSuggestionCard = SuggestionVersion & {
  groupId: string
  anchorMessageId: string
  attachments: TaskConsoleAttachment[]
}

export function mayEditTaskConsoleSuggestion(card: SuggestionVersion): boolean {
  return (
    card.status === 'draft' || (card.status === 'failed' && card.launch?.recovery === 'editable')
  )
}

export function mayConfirmTaskConsoleSuggestion(card: SuggestionVersion): boolean {
  return (
    mayEditTaskConsoleSuggestion(card) ||
    (card.status === 'failed' && card.launch?.recovery === 'retry-bound')
  )
}

export function isTaskConsoleSuggestionRecord(message: TaskConsoleMessage): boolean {
  return (
    message.senderKind === 'system' &&
    message.senderAlias === suggestionRecord &&
    message.activityKind === 'routing' &&
    message.id.startsWith(`${JSON.stringify([message.groupId, suggestionRecord]).slice(0, -1)},`)
  )
}

function isCandidate(value: unknown): value is SuggestionCandidate {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  return (
    'handle' in value &&
    typeof value.handle === 'string' &&
    'displayName' in value &&
    typeof value.displayName === 'string' &&
    'agent' in value &&
    typeof value.agent === 'string' &&
    'model' in value &&
    typeof value.model === 'string' &&
    'reason' in value &&
    typeof value.reason === 'string' &&
    'profileId' in value &&
    (value.profileId === null || typeof value.profileId === 'string') &&
    'profileUpdatedAt' in value &&
    (value.profileUpdatedAt === null || typeof value.profileUpdatedAt === 'number') &&
    'recommended' in value &&
    typeof value.recommended === 'boolean' &&
    (!('routeRevision' in value) || typeof value.routeRevision === 'string')
  )
}

export function decodeTaskConsoleSuggestionRecord(
  message: TaskConsoleMessage
): SuggestionVersion | null {
  if (!isTaskConsoleSuggestionRecord(message)) {
    return null
  }
  try {
    // Only the console writes this versioned internal record; never interpret model replies as state.
    const record: SuggestionVersion = JSON.parse(message.content)
    if (
      typeof record.id !== 'string' ||
      typeof record.nonce !== 'string' ||
      !Number.isSafeInteger(record.revision) ||
      record.revision < 1 ||
      typeof record.original !== 'string' ||
      typeof record.prompt !== 'string' ||
      typeof record.title !== 'string' ||
      typeof record.selectedHandle !== 'string' ||
      !Array.isArray(record.candidates) ||
      !record.candidates.every(isCandidate) ||
      !['draft', 'dispatching', 'dispatched', 'failed'].includes(record.status) ||
      (record.launch !== undefined &&
        (!record.launch ||
          !Number.isSafeInteger(record.launch.attempt) ||
          record.launch.attempt < 1 ||
          (record.launch.taskId !== undefined && typeof record.launch.taskId !== 'string') ||
          (record.launch.recovery !== undefined &&
            !['editable', 'retry-bound', 'locked'].includes(record.launch.recovery)))) ||
      (record.error !== undefined && typeof record.error !== 'string') ||
      (record.taskAlias !== undefined && typeof record.taskAlias !== 'string') ||
      message.id !==
        JSON.stringify([message.groupId, suggestionRecord, `${record.id}:${record.revision}`])
    ) {
      return null
    }
    return record
  } catch {
    return null
  }
}

export function taskConsoleSuggestionCards(
  messages: readonly TaskConsoleMessage[]
): Map<string, TaskConsoleSuggestionCard> {
  const versionById = new Map<string, { message: TaskConsoleMessage; version: SuggestionVersion }>()
  const anchorById = new Map<string, string>()
  for (const message of messages) {
    const version = decodeTaskConsoleSuggestionRecord(message)
    if (!version) {
      continue
    }
    if (version.revision === 1) {
      anchorById.set(version.id, message.id)
    }
    if ((versionById.get(version.id)?.version.revision ?? 0) < version.revision) {
      versionById.set(version.id, { message, version })
    }
  }
  const cards = new Map<string, TaskConsoleSuggestionCard>()
  for (const [id, { message, version }] of versionById) {
    const anchorMessageId = anchorById.get(id)
    if (anchorMessageId) {
      cards.set(anchorMessageId, {
        ...version,
        groupId: message.groupId,
        anchorMessageId,
        attachments: message.attachments
      })
    }
  }
  return cards
}
