import { describe, expect, it } from 'vitest'
import {
  buildTaskConsoleCollaborationContext,
  matchPendingMailboxMessages,
  parseTaskConsoleMailboxDirectives,
  upsertTaskConsoleContract
} from './task-console-mailbox'

describe('task-console async mailbox protocol and shared contracts', () => {
  it('parses fenced orca-mailbox blocks and ignores malformed fences', () => {
    const text = [
      'Here is normal code:\n```json\n{"action":"ask","to":"@other"}\n```',
      'Broken block:\n```orca-mailbox\n{not-json}\n```',
      'Valid reply:\n```orca-mailbox\n{"action":"reply","to":"@claude0002","replyTo":"tcm_1","topic":"进度字段","body":"统一用0-100","contract":{"key":"export-progress","category":"api","title":"导出进度格式","value":"{ progress: 0..100 }"}}\n```',
      'Valid escalate:\n```orca-mailbox\n{"action":"escalate","topic":"重试降级","question":"超过3次失败怎么提示？","reason":"产品未定义","options":["保留草稿","弹窗重选"]}\n```'
    ].join('\n\n')

    const parsed = parseTaskConsoleMailboxDirectives(text)
    expect(parsed).toHaveLength(2)
    expect(parsed[0]).toMatchObject({
      action: 'reply',
      to: 'claude0002',
      replyTo: 'tcm_1',
      contract: { key: 'export-progress', category: 'api' }
    })
    expect(parsed[1]).toEqual({
      action: 'escalate',
      topic: '重试降级',
      question: '超过3次失败怎么提示？',
      reason: '产品未定义',
      options: ['保留草稿', '弹窗重选'],
      contract: undefined
    })
  })

  it('upserts shared contracts by normalized key and injects them into downstream context', () => {
    const first = upsertTaskConsoleContract([], {
      id: 'tcc_1',
      key: 'export-progress',
      category: 'api',
      title: '导出进度',
      value: '0..100',
      sourceAlias: 'dsh0001',
      status: 'active',
      updatedAt: 10
    })
    const updated = upsertTaskConsoleContract(first, {
      id: 'tcc_2',
      key: 'EXPORT-PROGRESS',
      category: 'api',
      title: '导出进度',
      value: '{ progress: 0..100, stage }',
      sourceAlias: 'dsh0001',
      status: 'active',
      updatedAt: 20
    })
    expect(updated).toHaveLength(1)
    expect(updated[0]?.id).toBe('tcc_1')
    expect(updated[0]?.value).toBe('{ progress: 0..100, stage }')

    const context = buildTaskConsoleCollaborationContext({
      currentAlias: 'claude0002',
      contracts: updated,
      decisions: [],
      siblingTasks: [
        { alias: 'dsh0001', title: '后端导出', status: 'running' },
        { alias: 'claude0002', title: '前端进度', status: 'pending' }
      ],
      maxRounds: 5
    })
    expect(context).toContain('集合共享契约')
    expect(context).toContain('{ progress: 0..100, stage }')
    expect(context).toContain('@dsh0001')
    expect(context).toContain('最多 5 轮')
  })

  it('injects planned peer roster for first-launched @plan tasks and matches deferred pending messages by rowId', () => {
    const pending = matchPendingMailboxMessages(
      [
        {
          id: 'tcm_pending_1',
          kind: 'ask',
          fromAlias: 'dsh0001',
          toAlias: 't2',
          topic: '字段格式',
          body: 'progress 用 0-100 整数可以吗？',
          round: 1,
          maxRounds: 10,
          status: 'pending',
          createdAt: 1,
          updatedAt: 1
        },
        {
          id: 'tcm_done_2',
          kind: 'ask',
          fromAlias: 'dsh0001',
          toAlias: 't2',
          topic: '已投递',
          body: 'should skip',
          round: 1,
          maxRounds: 10,
          status: 'delivered',
          createdAt: 1,
          updatedAt: 1
        }
      ],
      ['opencode0002', 't2']
    )
    expect(pending.map((item) => item.id)).toEqual(['tcm_pending_1'])

    const context = buildTaskConsoleCollaborationContext({
      currentAlias: 'dsh0001',
      currentPlanRowId: 't1',
      contracts: [],
      decisions: [],
      siblingTasks: [{ alias: 'dsh0001', title: '后端导出', status: 'running' }],
      plannedSiblings: [
        { rowId: 't1', handle: 'dsh', description: '后端导出', alias: 'dsh0001', dependsOn: [] },
        {
          rowId: 't2',
          handle: 'opencode',
          description: '前端进度条联调',
          alias: null,
          dependsOn: []
        },
        { rowId: 't3', handle: 'astra', description: '导出单测', alias: null, dependsOn: ['t1'] }
      ],
      pendingMessages: pending,
      maxRounds: 10
    })
    expect(context).toContain('同编排清单兄弟任务')
    expect(context).toContain('t2(@opencode · 前端进度条联调)')
    expect(context).toContain('t3(@astra · 导出单测，依赖 t1)')
    expect(context).not.toContain('t1(@dsh')
    expect(context).toContain('待处理的跨任务异步信箱消息')
    expect(context).toContain('tcm_pending_1')
  })
})
