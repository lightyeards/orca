import { describe, expect, it } from 'vitest'
import type { AgentSessionHistoryPage } from '../../../../shared/agent-session/agent-session-wire'
import type { AgentJournalItemBody } from '../../../../shared/agent-session/journal/agent-session-journal-types'
import {
  assertTaskConsoleSessionCanSwitch,
  buildTaskConsoleHandoffPrompt
} from './task-console-model-handoff'

function page(...bodies: AgentJournalItemBody[]): AgentSessionHistoryPage {
  const cursor = { epoch: 'test', sequence: 0 }
  return {
    sessionId: 'old',
    direction: 'tail',
    epoch: 'test',
    window: { oldest: null, newest: null, nextCursor: cursor },
    fence: 1,
    hasOlder: false,
    hasNewer: false,
    working: false,
    items: bodies.map((body, i) => ({
      body,
      itemId: String(i),
      revision: 1,
      observedAt: i,
      sequence: i + 1
    })),
    removedItemIds: [],
    submissions: []
  }
}

describe('task model handoff', () => {
  it('does not switch while a turn or an approval is active', () => {
    expect(() => assertTaskConsoleSessionCanSwitch({ ...page(), working: true })).toThrow(
      '当前回合'
    )
    expect(() =>
      assertTaskConsoleSessionCanSwitch({ ...page(), actionablePromptIds: ['approval'] })
    ).toThrow('待确认')
    expect(() => assertTaskConsoleSessionCanSwitch(page())).not.toThrow()
  })

  it('carries pass-along instructions and partial answers, not hidden reasoning, with a bounded history', () => {
    const history = page(
      {
        kind: 'message',
        role: 'assistant',
        blocks: [{ type: 'text', text: 'old'.repeat(10_000) }]
      },
      {
        kind: 'message',
        role: 'user',
        blocks: [{ type: 'text', text: 'Use the revised column name' }]
      },
      { kind: 'message', role: 'reasoning', blocks: [{ type: 'text', text: 'INTERNAL ONLY' }] },
      {
        kind: 'message',
        role: 'assistant',
        blocks: [{ type: 'text', text: 'I edited the test only.' }]
      }
    )
    const prompt = buildTaskConsoleHandoffPrompt({
      alias: 'claudeglm0001',
      originalPrompt: 'Keep this worktree',
      promptLayers: 'Original Bot role',
      page: history
    })
    expect(prompt).toContain('@claudeglm0001')
    expect(prompt).toContain('Keep this worktree')
    expect(prompt).toContain('Original Bot role')
    expect(prompt).toContain('用户：Use the revised column name')
    expect(prompt).toContain('助手：I edited the test only.')
    expect(prompt).not.toContain('INTERNAL ONLY')
    expect(prompt.length).toBeLessThan(24_500)
  })
})
