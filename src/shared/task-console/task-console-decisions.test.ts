import { describe, expect, it } from 'vitest'
import {
  formatDecisionLedgerMarkdown,
  mergeTaskConsoleDecisionItems,
  parseDistilledDecisionsOutput,
  parseTaskConsoleDecisionLedger,
  type TaskConsoleDecisionItem
} from './task-console-decisions'

describe('task-console confirmation ledger invariants', () => {
  it('deduplicates by prompt id and preserves manual entries against auto-distill overwrites', () => {
    const manual: TaskConsoleDecisionItem = {
      id: 'tcd_1',
      category: 'ux',
      title: '导出失败降级策略',
      question: '连续失败后如何提示？',
      decision: '保留草稿并右下角提示',
      source: 'manual',
      sourceAlias: 'claude0002',
      sourceTaskId: 'tct_2',
      status: 'confirmed',
      createdAt: 100,
      updatedAt: 100
    }
    const autoDuplicate: TaskConsoleDecisionItem = {
      ...manual,
      id: 'tcd_2',
      decision: '模型误总结版本',
      source: 'chat-distill',
      createdAt: 200,
      updatedAt: 200
    }
    const merged = mergeTaskConsoleDecisionItems([manual], [autoDuplicate])
    expect(merged).toHaveLength(1)
    expect(merged[0]?.decision).toBe('保留草稿并右下角提示')
  })

  it('parses fenced distilled JSON and exports structured Markdown', () => {
    const drafts = parseDistilledDecisionsOutput(
      '```json\n{"decisions":[{"category":"contract","title":"进度字段范围","question":"0-1还是0-100","decision":"统一返回 0-100 整数","sourceAlias":"@dsh0001"}]}\n```'
    )
    expect(drafts).toEqual([
      {
        category: 'contract',
        title: '进度字段范围',
        question: '0-1还是0-100',
        decision: '统一返回 0-100 整数',
        sourceAlias: 'dsh0001'
      }
    ])

    const ledger = parseTaskConsoleDecisionLedger({
      items: [
        {
          id: 'tcd_9',
          category: 'contract',
          title: '进度字段范围',
          question: '0-1还是0-100',
          decision: '统一返回 0-100 整数',
          source: 'question-card',
          sourceAlias: 'dsh0001',
          sourceTaskId: null,
          status: 'confirmed',
          createdAt: 1700000000000,
          updatedAt: 1700000000000
        }
      ]
    })
    const md = formatDecisionLedgerMarkdown({
      groupTitle: '视频工作流重构',
      repoPath: 'G:/MyAI/demo',
      items: ledger.items
    })
    expect(md).toContain('# 视频工作流重构 · 业务与功能确认清单')
    expect(md).toContain('## 接口与契约（1）')
    expect(md).toContain('统一返回 0-100 整数')
  })
})
