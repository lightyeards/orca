import { describe, expect, it } from 'vitest'
import type { TaskConsolePendingPrompt } from '../../../../shared/task-console/task-console-types'
import {
  formatTaskConsoleDiscussionElapsed,
  resolveTaskConsoleDiscussionRunPhase
} from './task-console-discussion-run-status'

const base: TaskConsolePendingPrompt = {
  id: 'discussion:approval',
  groupId: 'group',
  sourceAlias: 'dsh',
  sourceLabel: 'muse-spark',
  sessionId: 'session',
  itemId: 'approval',
  revision: 1,
  kind: 'approval',
  approval: {
    kind: 'approval',
    title: 'Allow pwsh?',
    toolName: 'pwsh',
    detail: 'powershell command',
    options: [
      { id: 'allow-once', label: 'Allow once', intent: 'allow_once' },
      { id: 'reject-once', label: 'Reject', intent: 'reject_once' }
    ],
    resolution: { state: 'pending', selectedOptionId: null, resolvedBy: null, resolvedAt: null }
  },
  questions: [],
  createdAt: 1
}

describe('resolveTaskConsoleDiscussionRunPhase', () => {
  it('reports the real approval wait instead of claiming the model is responding', () => {
    expect(
      resolveTaskConsoleDiscussionRunPhase({
        busyDistill: false,
        active: true,
        waitingPrompt: base,
        activityText: 'Calling pwsh'
      })
    ).toEqual({ kind: 'waiting-approval', title: 'Allow pwsh?' })
  })

  it('reports a pending question with its first question text', () => {
    const { approval: _approval, ...promptBase } = base
    const prompt: TaskConsolePendingPrompt = {
      ...promptBase,
      id: 'discussion:question',
      kind: 'question',
      questions: [
        {
          id: 'q1',
          question: 'Which environment should I use?',
          multiSelect: false,
          options: []
        }
      ]
    }
    expect(
      resolveTaskConsoleDiscussionRunPhase({
        busyDistill: false,
        active: true,
        waitingPrompt: prompt
      })
    ).toEqual({ kind: 'waiting-answer', title: 'Which environment should I use?' })
  })

  it('surfaces host activity and otherwise stays in the responding phase only while active', () => {
    expect(
      resolveTaskConsoleDiscussionRunPhase({
        busyDistill: false,
        active: true,
        activityText: '  Inspecting git status  '
      })
    ).toEqual({ kind: 'activity', text: 'Inspecting git status' })
    expect(resolveTaskConsoleDiscussionRunPhase({ busyDistill: false, active: true })).toEqual({
      kind: 'responding'
    })
    expect(resolveTaskConsoleDiscussionRunPhase({ busyDistill: false, active: false })).toBeNull()
    expect(resolveTaskConsoleDiscussionRunPhase({ busyDistill: true, active: false })).toEqual({
      kind: 'preparing-context'
    })
  })
})

describe('formatTaskConsoleDiscussionElapsed', () => {
  it('formats only real non-negative durations', () => {
    expect(formatTaskConsoleDiscussionElapsed(1_000_000 + 65_000, 1_000_000)).toBe('01:05')
    expect(formatTaskConsoleDiscussionElapsed(3_723_000 + 1_000_000, 1_000_000)).toBe('1:02:03')
    expect(formatTaskConsoleDiscussionElapsed(999_000, 1_000_000)).toBeNull()
    expect(formatTaskConsoleDiscussionElapsed(1_000_000, undefined)).toBeNull()
    expect(formatTaskConsoleDiscussionElapsed(1_000_000, 0)).toBeNull()
  })
})
