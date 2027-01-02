import { describe, expect, it } from 'vitest'
import {
  buildTaskConsoleDistilledPrompt,
  parseTaskConsoleDistill,
  prepareDistillSources
} from './task-console-distill-materials'
import { buildDistillRequest, parseTaskConsoleDistillOutput } from './task-console-distill-protocol'

describe('discussion distillation boundary', () => {
  it('handles only a leading application command, never quoted/example syntax', () => {
    expect(parseTaskConsoleDistill('@提炼\n核对 Worktree 隔离')).toEqual({
      question: '核对 Worktree 隔离'
    })
    expect(parseTaskConsoleDistill('@distill')).toEqual({ question: '' })
    expect(parseTaskConsoleDistill('> @distill check')).toBeNull()
    expect(parseTaskConsoleDistill('```text\n@distill check\n```')).toBeNull()
    expect(parseTaskConsoleDistill('    @distill check')).toBeNull()
    expect(parseTaskConsoleDistill('Review @distill')).toBeNull()
    expect(parseTaskConsoleDistill('@distill-helper')).toBeNull()
  })

  it('still sees early requirements and never includes assistant views or credentials by default', () => {
    const earlyRequirement = 'Worktree sandbox writes require explicit approval.'
    const secret = 'ghp_fakecredential000000000000000'
    const assistantView = 'Incorrect: there are no approval requirements.'
    const prepared = prepareDistillSources({
      question: 'Can Worktree writes proceed?',
      messages: [
        { id: 'early', role: 'user', text: earlyRequirement },
        ...Array.from({ length: 20 }, (_, index) => ({
          id: `user-${index}`,
          role: 'user' as const,
          text: `Unrelated question ${index}`
        })),
        { id: 'guess', role: 'assistant', text: assistantView },
        { id: 'diagnostic', role: 'user', text: `Unexpected diagnostic: ${secret}` }
      ],
      budget: 800,
      includeModelViews: false
    })
    const wire = buildDistillRequest({
      question: prepared.question,
      batch: prepared.batches[0],
      budget: 800,
      includeModelViews: false
    })
    expect(wire).toContain(earlyRequirement)
    expect(wire).toContain('Unrelated question 19')
    expect(wire).toContain('[redacted-secret]')
    expect(wire).not.toContain(assistantView)
    expect(wire).not.toContain(secret)
    expect(prepared.processedSourceIds).not.toContain('guess')
  })

  it('fails explicitly rather than silently discarding a too-long history', () => {
    expect(() =>
      prepareDistillSources({
        question: 'What was the original requirement?',
        messages: [{ id: 'large', role: 'user', text: '工作区'.repeat(30_000) }],
        budget: 800,
        includeModelViews: false
      })
    ).toThrow('The discussion history is too long to review within the distillation limit.')
  })

  it('allows prose around one valid response, but forbids assistant views masquerading as user evidence', () => {
    const sources = new Map([
      ['s1', 'user'],
      ['s2', 'assistant']
    ] as const)
    const json =
      '{"context":"Approval is required.","modelViews":"","evidenceIds":["s1"],"opinionIds":[],"budgetWarning":false}'
    const response = ['Explanatory prose:', '```json', json, '```'].join('\n')
    expect(parseTaskConsoleDistillOutput(response, sources)).toMatchObject({
      context: 'Approval is required.',
      evidenceIds: ['s1']
    })
    expect(() => parseTaskConsoleDistillOutput(json.replace('s1', 's2'), sources)).toThrow(
      'invalid or ambiguous context and source references'
    )
    expect(() => parseTaskConsoleDistillOutput(`${response}\n${response}`, sources)).toThrow(
      'invalid or ambiguous context and source references'
    )
  })

  it('does not inject a history wrapper when the question alone was selected', () => {
    expect(buildTaskConsoleDistilledPrompt({ question: 'What is still open?', context: '' })).toBe(
      'What is still open?'
    )
    const payload = buildTaskConsoleDistilledPrompt({
      question: '/clear may be unsafe. Is it?',
      context: 'The user requires confirmation.',
      modelViews: 'One model thinks /clear affects the entire project.'
    })
    expect(payload.startsWith('## Reference background')).toBe(true)
    expect(payload).toContain('Previous model views (unverified hypotheses; assess independently)')
    expect(payload).toContain('## Current question\n/clear may be unsafe. Is it?')
  })
})
