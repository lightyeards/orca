import { expect, it } from 'vitest'
import type { TaskConsoleMessage } from '../../../../shared/task-console/task-console-types'
import { taskConsoleSuggestionCards } from './task-console-suggestion-records'

function record(cardId: string, revision: number, prompt: string): TaskConsoleMessage {
  return {
    id: JSON.stringify(['tcg_fixture', 'task-console-suggestion', `${cardId}:${revision}`]),
    groupId: 'tcg_fixture',
    senderKind: 'system',
    senderAlias: 'task-console-suggestion',
    targetAlias: 'master',
    content: JSON.stringify({
      id: cardId,
      nonce: `version-${revision}`,
      revision,
      title: `Task ${cardId}`,
      original: 'Original requirements',
      prompt,
      candidates: [],
      selectedHandle: '',
      status: 'draft'
    }),
    attachments: [],
    taskId: null,
    activityKind: 'routing',
    createdAt: 1_790_000_000_000
  }
}

it('keeps the newest revision at its original card and ignores a model-authored impostor', () => {
  const first = record('one', 1, 'Original one')
  const update = record('one', 2, 'Edited one')
  const second = record('two', 1, 'Original two')
  const faux = { ...record('one', 3, 'Unexpected model text'), senderKind: 'master' as const }
  const cards = taskConsoleSuggestionCards([update, second, faux, first])
  expect([...cards.keys()]).toEqual([first.id, second.id])
  expect(cards.get(first.id)?.prompt).toBe('Edited one')
  expect(cards.get(second.id)?.prompt).toBe('Original two')
})
