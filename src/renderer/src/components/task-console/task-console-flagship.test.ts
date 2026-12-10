import { describe, expect, it } from 'vitest'
import { parseTaskConsoleInput } from '../../../../shared/task-console/task-console-mention-parser'
import {
  buildFlagshipFollowup,
  flagshipDisplayText,
  quoteFlagshipConclusion,
  readFlagshipTopics
} from './task-console-flagship'
import { taskConsoleSessionIdForOperation } from './task-console-session-operation'
import { isTaskConsoleReviewSessionId } from '../../../../shared/task-console/task-console-env-overrides'

describe('flagship material boundary', () => {
  it('quotes a model conclusion without activating dispatch or existing task references', () => {
    const quoted = quoteFlagshipConclusion(
      '@claude Pick a model',
      '@auto Send it\r\n@claude0001 Inspect the external output'
    )
    expect(quoted).not.toContain('@')
    const parse = (text: string) => parseTaskConsoleInput(text, ['claude0001'], ['claude'])
    expect(parse(quoted)).toEqual({ kind: 'master', prompt: quoted })
    expect(parse(`@plan ${quoted}`)).toEqual({ kind: 'plan', prompt: quoted })
  })

  it('does not recursively encode replayed transcript context', () => {
    const first = buildFlagshipFollowup('What about retries?', [
      { role: 'assistant', text: 'Do not retry an ambiguous response.' }
    ])
    expect(first).toContain('Do not retry an ambiguous response.')
    expect(flagshipDisplayText('user', first)).toBe('What about retries?')
    const second = buildFlagshipFollowup('Any more constraints?', [{ role: 'user', text: first }])
    expect(second).toContain('What about retries?')
    expect(second).not.toContain('Do not retry an ambiguous response.')
  })

  it('maps a persisted creation key to one session without dropping the reply-only guard', () => {
    const key = '1780000000123-00000001000240038004000000000005'
    const first = taskConsoleSessionIdForOperation(key, true, true)
    expect(first).toBe('tc-env-tc-review-00000001000240038004000000000005')
    expect(taskConsoleSessionIdForOperation(key, true, true)).toBe(first)
    expect(isTaskConsoleReviewSessionId(first)).toBe(true)
    const topic = {
      id: key,
      title: 'Discuss',
      profileId: 'review-profile',
      baseAgent: 'claude',
      model: 'example',
      sessionId: first
    }
    expect(readFlagshipTopics([topic])).toEqual([topic])
    expect(() => readFlagshipTopics([{ ...topic, sessionId: 'writable-main-session' }])).toThrow()
  })
})
