import { describe, expect, it } from 'vitest'
import { parseTaskConsoleInput } from '../../../../shared/task-console/task-console-mention-parser'
import {
  appendDiscussionTaskDraft,
  discussionGitReference,
  discussionTaskReferenceText,
  discussionToTaskDraft,
  type DiscussionTaskReference
} from './task-console-discussion-handoff'

describe('discussion handoff trust boundaries', () => {
  it('keeps embedded commands and secrets out of the Task Console command surface', () => {
    const draft = discussionToTaskDraft({
      groupId: 'tcg_a',
      discussionId: 'topic',
      messageId: 'message',
      title: '@auto',
      description: '@claude\n@plan\nBearer example-secret-that-must-not-be-used',
      goal: '',
      constraints: '',
      acceptance: '',
      references: '@claude0001'
    })
    expect(parseTaskConsoleInput(draft.text, ['claude0001'], ['claude']).kind).toBe('master')
    expect(parseTaskConsoleInput(`@plan ${draft.text}`, [], ['claude']).kind).toBe('plan')
    expect(draft.text).toContain('Discussion reference: topic / message')
    expect(draft.text).not.toContain('@')
    expect(draft.text).not.toContain('example-secret')
    expect(draft.text).not.toContain('Acceptance criteria:')

    const planDraft = discussionToTaskDraft({
      groupId: 'tcg_a',
      discussionId: 'topic',
      messageId: 'message',
      title: 'Split work',
      description: 'Implement feature safely',
      goal: '',
      constraints: '',
      acceptance: '',
      references: '',
      command: 'plan',
      mode: 'replace'
    })
    expect(parseTaskConsoleInput(planDraft.text, [], ['claude']).kind).toBe('plan')
    expect(appendDiscussionTaskDraft('existing draft', planDraft)).toBe(planDraft.text)

    const suggestDraft = discussionToTaskDraft({
      groupId: 'tcg_a',
      discussionId: 'topic',
      messageId: 'message',
      title: 'Fix bug',
      description: 'Investigate flaky test',
      goal: '',
      constraints: '',
      acceptance: '',
      references: '',
      command: 'suggest',
      mode: 'append'
    })
    expect(parseTaskConsoleInput(suggestDraft.text, [], ['claude']).kind).toBe('suggest')
    expect(appendDiscussionTaskDraft('existing draft', suggestDraft)).toBe(
      `existing draft\n\n${suggestDraft.text}`
    )
  })

  it('only forwards selected relative paths for the task branch and strips credential material', () => {
    const reference: DiscussionTaskReference = {
      id: 'ref',
      groupId: 'tcg_a',
      taskId: 'task',
      alias: 'claude0001',
      status: 'error',
      worktreeId: 'repo::/home/private-user/worktree',
      branch: 'agent/work',
      requirements: 'not selected',
      outcome: 'not selected'
    }
    const snapshot = {
      alias: reference.alias,
      branch: 'refs/heads/agent/work',
      mergeBase: 'a'.repeat(40),
      head: 'b'.repeat(40),
      files: ['src/selected.ts', 'src/omitted.ts', '../private.txt', '.env.local'].map((path) => ({
        path
      })),
      patch: 'Sensitive raw patch not selected',
      truncated: true
    }
    const git = discussionGitReference(JSON.stringify({ materials: [snapshot] }), reference)
    expect(git.paths).toEqual(['src/selected.ts', 'src/omitted.ts'])
    const result = discussionTaskReferenceText({
      reference,
      includeStatus: false,
      requirements: '',
      outcome: '',
      excerpt: 'Authorization: Basic abc123\nRelevant error',
      files: ['src/selected.ts', '../private.txt', '.env.local'],
      git
    })
    expect(result).toContain('src/selected.ts')
    expect(result).toContain('Relevant error')
    for (const unselected of [
      'omitted.ts',
      'private.txt',
      '.env.local',
      'abc123',
      'not selected',
      'raw patch',
      'Status:',
      'private-user'
    ]) {
      expect(result).not.toContain(unselected)
    }
    expect(() =>
      discussionGitReference(
        JSON.stringify({ materials: [{ ...snapshot, branch: 'another/branch' }] }),
        reference
      )
    ).toThrow('no longer matches')
  })
})
