import { describe, expect, it } from 'vitest'
import type { AgentSessionLatestTurn } from '../../../../shared/agent-session/agent-session-wire'
import type { AgentJournalRenderItem } from '../../../../shared/agent-session/journal/agent-session-journal-types'
import { extractTaskConsoleThinkingProcess } from './task-console-thinking-process'

function item(
  itemId: string,
  sequence: number,
  body: AgentJournalRenderItem['body'],
  turnItemId?: string
): AgentJournalRenderItem {
  return {
    itemId,
    sequence,
    revision: 1,
    observedAt: sequence * 1000,
    ...(turnItemId ? { turnScope: { kind: 'turn', turnItemId } } : {}),
    body
  }
}

describe('task-console-thinking-process', () => {
  it('extracts reasoning and categorized tool steps for the latest turn only', () => {
    const latestTurn: AgentSessionLatestTurn = {
      itemId: 'turn-2',
      observedAt: 2000,
      turn: { turnId: 'turn-2', state: 'running', startedAt: 2000 }
    }
    const items: AgentJournalRenderItem[] = [
      item(
        'old-reasoning',
        1,
        {
          kind: 'message',
          role: 'reasoning',
          blocks: [{ type: 'text', text: 'Old turn thought' }]
        },
        'turn-1'
      ),
      item(
        'r-1',
        2,
        {
          kind: 'message',
          role: 'reasoning',
          state: 'completed',
          blocks: [{ type: 'text', text: 'Line 1\nInspecting token manager' }]
        },
        'turn-2'
      ),
      item(
        't-cmd',
        3,
        {
          kind: 'tool-call',
          name: 'run_command',
          input: { command: 'mvn test' },
          state: 'completed'
        },
        'turn-2'
      ),
      item(
        't-search',
        4,
        {
          kind: 'tool-call',
          name: 'grep_search',
          input: { query: 'WOToken' },
          state: 'completed'
        },
        'turn-2'
      ),
      item(
        't-diff',
        5,
        {
          kind: 'diff',
          path: 'WOToken.java',
          patch: { head: '', byteLength: 0, digest: '', truncated: false }
        },
        'turn-2'
      ),
      item(
        't-other',
        6,
        {
          kind: 'tool-call',
          name: 'timeline_tree',
          input: { description: 'Sync token manager plan' },
          state: 'running'
        },
        'turn-2'
      )
    ]

    const result = extractTaskConsoleThinkingProcess(items, latestTurn, true, 'Working')
    expect(result).not.toBeNull()
    expect(result?.working).toBe(true)
    expect(result?.startedAt).toBe(2000)
    expect(result?.hasCommand).toBe(true)
    expect(result?.hasSearch).toBe(true)
    expect(result?.hasEdit).toBe(true)
    expect(result?.hasTool).toBe(true)
    expect(result?.livePreview).toBe('Inspecting token manager')
    expect(result?.steps.map((step) => [step.kind, step.running, step.status])).toEqual([
      ['reasoning', false, 'success'],
      ['command', false, 'success'],
      ['search', false, 'success'],
      ['edit', false, 'success'],
      ['tool', true, 'running']
    ])
  })

  it('returns an active process while working with no steps yet, and null when idle and empty', () => {
    const active = extractTaskConsoleThinkingProcess([], null, true, 'Preparing context')
    expect(active).toEqual({
      turnId: null,
      working: true,
      steps: [],
      livePreview: 'Preparing context',
      hasCommand: false,
      hasEdit: false,
      hasSearch: false,
      hasTool: false
    })
    expect(extractTaskConsoleThinkingProcess([], null, false, null)).toBeNull()
  })
})
