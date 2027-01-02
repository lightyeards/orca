import { expect, it } from 'vitest'
import {
  buildDiscussionFork,
  discussionForkContext,
  discussionForkPreview,
  forkCopiedDiscussionHistory
} from './task-console-discussion-fork'
import { buildDiscussionEnvelope } from './task-console-discussion-envelope'
import { changeDiscussionSelection, newDiscussionTopic } from './task-console-discussion-state'

const route = { profileId: 'profile', model: 'model', baseAgent: 'codex', revision: 'route-1' }
const economy = { ...route, profileId: 'economy', model: 'economy' }
const row = (id: string, observedAt: number, role: 'user' | 'assistant' = 'user') => ({
  id,
  role,
  text: id,
  observedAt,
  completed: true,
  shortened: false
})

it('copies the prefix through the selected message without merging unrelated model context', () => {
  const source = newDiscussionTopic('Source')
  const fork = buildDiscussionFork(
    source,
    [
      {
        id: 'other',
        route: economy,
        messages: [row('separate-history', 2), row('late-independent-reply', 9)]
      },
      {
        id: 'anchor-epoch',
        route,
        messages: [
          row('first-question', 3),
          row('branch-point', 4, 'assistant'),
          row('later-reply', 5)
        ]
      }
    ],
    'anchor-epoch',
    'branch-point'
  )
  expect(fork.messages.map(({ id }) => id)).toEqual([
    'separate-history',
    'first-question',
    'branch-point'
  ])
  const branch = {
    ...newDiscussionTopic('Branch'),
    fork,
    selection: { profileId: route.profileId, model: route.model },
    draft: 'new question'
  }
  expect(source.fork).toBeUndefined()
  const { text, question } = buildDiscussionEnvelope(branch, undefined, undefined, route)
  expect(question).toBe('new question')
  expect(text).toContain('first-question')
  expect(text).toContain('branch-point')
  expect(text).not.toMatch(/separate-history|late-independent-reply|later-reply/)
  expect(discussionForkContext(branch, { ...route, revision: 'new-vendor' })).toBe('')
  const switched = changeDiscussionSelection(branch, {
    profileId: economy.profileId,
    model: economy.model
  })
  expect(discussionForkContext(changeDiscussionSelection(switched, branch.selection), route)).toBe(
    ''
  )
  expect(
    discussionForkContext(
      {
        ...branch,
        epochs: [{ id: 'new-native-session', route, sessionId: null, started: true }]
      },
      route
    )
  ).toBe('')
  expect(
    forkCopiedDiscussionHistory(branch, 'first-question').messages.map(({ id }) => id)
  ).toEqual(['separate-history', 'first-question'])
  expect(forkCopiedDiscussionHistory(branch, 'separate-history').carryContext).toBe(false)
  expect(discussionForkPreview(branch)).toEqual({
    count: 2,
    text: '[user]\nfirst-question\n\n[assistant]\nbranch-point'
  })
  expect(discussionForkPreview(switched)).toBeNull()
})
