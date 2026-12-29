import { describe, expect, it } from 'vitest'
import type { TaskConsoleMailboxState } from '../../../../shared/task-console/task-console-mailbox'
import type { TaskConsolePlan } from '../../../../shared/task-console/task-console-plan'
import type { TaskConsoleGroupDetail } from '../../../../shared/task-console/task-console-types'
import {
  buildSwarmArcsAtCursor,
  buildTaskConsoleSwarmModel,
  formatSwarmSpan,
  hexPolygonPoints
} from './task-console-swarm-graph'

describe('task-console-swarm-graph', () => {
  const detail: TaskConsoleGroupDetail = {
    group: {
      id: 'g1',
      title: '导出模块改造',
      workspaceId: 'ws1',
      repoId: 'r1',
      repoPath: '/repo',
      baseBranch: 'main',
      masterAgent: 'claudeds',
      masterSessionId: 's_master',
      createdAt: 1000,
      updatedAt: 5000
    },
    tasks: [
      {
        id: 'task-1',
        groupId: 'g1',
        alias: 'claudeds0001',
        agent: 'claude',
        profileId: null,
        model: 'deepseek-v4.1-flash',
        effort: '',
        title: '后端导出接口',
        prompt: '实现导出接口',
        status: 'completed',
        archived: false,
        worktreeId: 'wt1',
        worktreePath: '/wt1',
        branchName: 'feat/t1',
        sessionId: 's1',
        tabId: 'tab1',
        surface: 'native-chat',
        taskKind: 'work',
        lastSummary: '已完成',
        errorMessage: null,
        createdAt: 1000,
        updatedAt: 3000
      },
      {
        id: 'task-2',
        groupId: 'g1',
        alias: 'opencode0002',
        agent: 'opencode',
        profileId: null,
        model: 'deepseek-v4.1-flash',
        effort: '',
        title: '前端进度条',
        prompt: '实现前端进度条',
        status: 'running',
        archived: false,
        worktreeId: 'wt2',
        worktreePath: '/wt2',
        branchName: 'feat/t2',
        sessionId: 's2',
        tabId: 'tab2',
        surface: 'native-chat',
        taskKind: 'work',
        lastSummary: null,
        errorMessage: null,
        createdAt: 1100,
        updatedAt: 4000
      }
    ],
    messages: [
      {
        id: 'm1',
        groupId: 'g1',
        senderKind: 'system',
        senderAlias: 'verifier',
        targetAlias: 'claudeds0001',
        taskId: 'task-1',
        activityKind: 'verifier',
        content: '独立 Verifier 第 2 轮复核通过并放行下游。',
        attachments: [],
        createdAt: 3500
      }
    ]
  }

  const plan: TaskConsolePlan = {
    id: 'p1',
    revision: 2,
    acceptanceMode: 'verifier',
    rows: [],
    confirmed: {
      revision: 1,
      rows: [
        {
          id: 't1',
          description: '后端导出接口',
          profileId: 'prof1',
          acceptance: '单测全绿',
          dependsOn: [],
          preset: {
            id: 'prof1',
            handle: 'claudeds',
            displayName: 'Claude DS',
            baseAgent: 'claude',
            defaultModel: 'deepseek-v4.1-flash',
            effort: '',
            permissionMode: 'default',
            updatedAt: 1
          }
        },
        {
          id: 't2',
          description: '前端进度条',
          profileId: 'prof2',
          acceptance: '联调通过',
          dependsOn: ['t1'],
          preset: {
            id: 'prof2',
            handle: 'opencode',
            displayName: 'OpenCode',
            baseAgent: 'opencode',
            defaultModel: 'deepseek-v4.1-flash',
            effort: '',
            permissionMode: 'default',
            updatedAt: 1
          }
        }
      ]
    },
    records: {
      t1: {
        state: 'accepted',
        attempt: 1,
        taskId: 'task-1',
        artifact: { worktreeId: 'wt1', commit: 'a4e91c2deadbeef' },
        verifier: {
          status: 'passed',
          rounds: 1,
          maxRounds: 3,
          updatedAt: 3600
        }
      },
      t2: {
        state: 'running',
        attempt: 1,
        taskId: 'task-2'
      }
    }
  }

  const mailbox: TaskConsoleMailboxState = {
    messages: [
      {
        id: 'mb1',
        kind: 'ask',
        fromAlias: 'opencode0002',
        toAlias: 'claudeds0001',
        topic: 'progress 格式',
        body: '返回 0-100 吗？',
        round: 1,
        maxRounds: 10,
        status: 'answered',
        createdAt: 2000,
        updatedAt: 2500
      },
      {
        id: 'mb2',
        kind: 'reply',
        fromAlias: 'claudeds0001',
        toAlias: 'opencode0002',
        replyToId: 'mb1',
        topic: 'progress 格式',
        body: '返回 0-100 整数',
        contractKey: 'export-progress',
        round: 1,
        maxRounds: 10,
        status: 'answered',
        createdAt: 2500,
        updatedAt: 2500
      }
    ],
    contracts: [
      {
        id: 'c1',
        key: 'export-progress',
        category: 'api',
        title: '导出进度格式',
        value: '{ progress: 0..100 }',
        sourceAlias: 'claudeds0001',
        status: 'active',
        updatedAt: 2500
      }
    ]
  }

  it('builds interlocking honeycomb cells, paired mailbox events, verifier arcs, and playback slicing', () => {
    const model = buildTaskConsoleSwarmModel({
      detail,
      plans: [plan],
      mailbox,
      escalations: [],
      pendingPrompts: [],
      profiles: []
    })

    expect(model.hasPlan).toBe(true)
    expect(model.completedTasks).toBe(1)
    expect(model.totalTasks).toBe(2)
    expect(model.cells.map((c) => c.kind)).toEqual(['coordinator', 'group', 'group', 'verifier'])
    expect(hexPolygonPoints(100, 100, 50).split(' ')).toHaveLength(6)

    // Paired Q&A mailbox event + verifier pass + dependency handoff
    expect(
      model.events.some((e) => e.kind === 'mailbox-reply' && e.contractTitle === '导出进度格式')
    ).toBe(true)
    expect(model.events.some((e) => e.kind === 'verifier-pass')).toBe(true)
    expect(model.events.some((e) => e.kind === 'handoff' && e.shortBadge.includes('a4e91c2'))).toBe(
      true
    )

    const slicedFirst = buildSwarmArcsAtCursor(model, 0)
    expect(slicedFirst.visibleEvents).toHaveLength(1)
    expect(slicedFirst.arcs).toHaveLength(1)

    const live = buildSwarmArcsAtCursor(model, null)
    expect(live.arcs.length).toBeGreaterThanOrEqual(2)
    for (const arc of live.arcs) {
      for (const cell of model.cells) {
        expect(Math.hypot(arc.labelX - cell.x, arc.labelY - cell.y)).toBeGreaterThan(105)
      }
    }
    expect(model.members.some((m) => m.avatar === 'agent:claude')).toBe(true)
    expect(model.members.some((m) => m.avatar === 'agent:opencode')).toBe(true)
    expect(formatSwarmSpan(92_000)).toBe('1m 32s')
  })

  it('routes diagonal verifier detours clear of every non-endpoint hexagon cell', () => {
    const cells = [
      { id: 'coordinator', x: 630, y: 320 },
      { id: 'cell-1', x: 438, y: 210 },
      { id: 'cell-2', x: 822, y: 210 },
      { id: 'cell-3', x: 438, y: 430 },
      { id: 'verifier', x: 822, y: 430 }
    ]
    const { arcs } = buildSwarmArcsAtCursor(
      {
        cells,
        events: [
          {
            id: 'e1',
            kind: 'verifier-pass',
            tone: 'done',
            timestamp: 1000,
            fromCellId: 'verifier',
            toCellId: 'cell-1',
            fromLabel: '独立 Verifier',
            toLabel: '@claudeds0001',
            shortBadge: 'Verifier 通过放行',
            topic: '独立验收通过',
            body: '通过'
          }
        ]
      },
      null
    )
    expect(arcs).toHaveLength(1)
    const arc = arcs[0]
    for (const cell of cells) {
      expect(Math.hypot(arc.labelX - cell.x, arc.labelY - cell.y)).toBeGreaterThan(112)
    }
    expect(arc.pathD.startsWith('M ')).toBe(true)
    expect(arc.pathD).toContain(' C ')
  })
})
