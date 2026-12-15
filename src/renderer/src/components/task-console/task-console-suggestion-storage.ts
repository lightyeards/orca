import { createNonSecureContextUuid } from '../../../../shared/identifiers/non-secure-context-uuid'
import type { TaskConsoleAttachment } from '../../../../shared/task-console/task-console-types'
import {
  decodeTaskConsoleSuggestionRecord,
  suggestionRecord,
  taskConsoleSuggestionCards,
  type SuggestionVersion,
  type TaskConsoleSuggestionCard
} from './task-console-suggestion-records'
import { useTaskConsoleStore } from './task-console-store'

export async function writeSuggestionVersion(
  groupId: string,
  version: SuggestionVersion,
  attachments: TaskConsoleAttachment[]
): Promise<void> {
  const message = await window.api.taskConsole.appendMessage({
    groupId,
    senderKind: 'system',
    senderAlias: suggestionRecord,
    targetAlias: 'master',
    activityKind: 'routing',
    content: JSON.stringify(version),
    attachments,
    source: {
      sessionId: suggestionRecord,
      itemId: `${version.id}:${version.revision}`,
      observedAt: Date.now()
    }
  })
  // The first write wins across windows; a stale confirmation must never dispatch.
  if (decodeTaskConsoleSuggestionRecord(message)?.nonce !== version.nonce) {
    const detail = await window.api.taskConsole.getGroupDetail({ groupId })
    for (const record of detail?.messages ?? []) {
      useTaskConsoleStore.getState().appendMessageLocal(record)
    }
    throw new Error('建议卡已有更新，请核对最新版本后重试。')
  }
  useTaskConsoleStore.getState().appendMessageLocal(message)
}

export async function readSuggestionVersion(groupId: string, cardId: string) {
  const detail = await window.api.taskConsole.getGroupDetail({ groupId })
  if (!detail) {
    throw new Error('任务集合体已不存在。')
  }
  const card = [...taskConsoleSuggestionCards(detail.messages).values()].find(
    (item) => item.id === cardId
  )
  if (!card) {
    throw new Error('该建议卡已不存在。')
  }
  return { detail, card }
}

export function nextSuggestionVersion(card: TaskConsoleSuggestionCard): SuggestionVersion {
  const { groupId: _groupId, anchorMessageId: _anchor, attachments: _attachments, ...record } = card
  return { ...record, revision: card.revision + 1, nonce: createNonSecureContextUuid() }
}
