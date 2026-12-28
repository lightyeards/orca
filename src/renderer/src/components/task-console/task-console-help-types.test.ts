import { describe, expect, it } from 'vitest'
import { HELP_CHAPTERS_EN } from './task-console-help-content-en'
import { HELP_CHAPTERS_ZH } from './task-console-help-content-zh'
import { searchHelpChapters } from './task-console-help-types'

describe('task-console help guide chapters and search', () => {
  it('keeps ZH and EN chapter IDs aligned with 6 non-empty pages', () => {
    expect(HELP_CHAPTERS_ZH).toHaveLength(6)
    expect(HELP_CHAPTERS_EN).toHaveLength(6)
    expect(HELP_CHAPTERS_ZH.map((c) => c.id)).toEqual(HELP_CHAPTERS_EN.map((c) => c.id))
    for (const chapter of [...HELP_CHAPTERS_ZH, ...HELP_CHAPTERS_EN]) {
      expect(chapter.sections.length).toBeGreaterThan(0)
      expect(chapter.title.trim().length).toBeGreaterThan(0)
    }
  })

  it('finds matching chapters for multi-token Chinese and English queries', () => {
    const planMatches = searchHelpChapters(HELP_CHAPTERS_ZH, '@plan Verifier')
    expect(planMatches.map((m) => m.chapter.id)).toContain('plan-verifier')

    const quotaMatches = searchHelpChapters(HELP_CHAPTERS_ZH, 'opencode 端点')
    expect(quotaMatches.map((m) => m.chapter.id)).toContain('cc-switch-quota')

    const stallMatches = searchHelpChapters(HELP_CHAPTERS_EN, '180s stop')
    expect(stallMatches.map((m) => m.chapter.id)).toContain('confirm-and-stall')

    expect(searchHelpChapters(HELP_CHAPTERS_ZH, '   ')).toEqual([])
    expect(searchHelpChapters(HELP_CHAPTERS_ZH, 'definitely-nonexistent-term-xyz')).toEqual([])
  })
})
