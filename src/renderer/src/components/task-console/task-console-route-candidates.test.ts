import { expect, it } from 'vitest'
import type { TaskConsoleAgentProfile } from '../../../../shared/task-console/task-console-types'
import {
  DEFAULT_CONSOLE_AGENTS,
  matchesTaskConsoleRoute,
  rankTaskConsolePermittedCandidates
} from './task-console-route-candidates'

const profile: TaskConsoleAgentProfile = {
  id: 'preset1',
  handle: 'claude',
  displayName: 'Team Claude',
  avatar: '',
  systemPrompt: 'Review frontend changes',
  promptMdPath: null,
  baseAgent: 'claude',
  defaultModel: 'model',
  effort: '',
  permissionMode: 'default',
  envOverrides: {},
  createdAt: 1,
  updatedAt: 2,
  planRouteRevision: 'route-a'
}

it('does not fall back to a built-in that a broken custom route shadows, or confirm a changed route', () => {
  expect(
    rankTaskConsolePermittedCandidates('UI review', [], ['claude']).map(({ handle }) => handle)
  ).not.toContain('claude')
  const previous = rankTaskConsolePermittedCandidates('UI review', [profile]).find(
    ({ handle }) => handle === 'claude'
  )
  const next = rankTaskConsolePermittedCandidates('UI review', [
    { ...profile, planRouteRevision: 'route-b' }
  ]).find(({ handle }) => handle === 'claude')
  if (!previous || !next) {
    throw new Error('Expected a candidate for the authorized profile')
  }
  expect(matchesTaskConsoleRoute(previous, previous)).toBe(true)
  expect(matchesTaskConsoleRoute(previous, next)).toBe(false)
  expect(DEFAULT_CONSOLE_AGENTS).toContain('codex')
  expect(DEFAULT_CONSOLE_AGENTS).toContain('antigravity')
})
