import { describe, expect, it } from 'vitest'
import type {
  TaskConsoleAgentProfile,
  TaskConsoleGroupDetail,
  TaskConsoleRoutingConfig,
  TaskConsoleTask
} from '../../../../shared/task-console/task-console-types'
import {
  buildOverviewOptions,
  buildOverviewSummaryPrompt,
  computeOverviewDigest,
  DEFAULT_OVERVIEW_SUMMARY_INSTRUCTIONS,
  parseOverviewModelOutput,
  parsePersistedOverviewSnapshot,
  resolveDefaultOverviewSelection,
  summarizeOverviewStats
} from './task-console-overview-board'

function makeProfile(id: string, handle: string, baseAgent = 'dsh'): TaskConsoleAgentProfile {
  return {
    id,
    handle,
    displayName: handle,
    avatar: 'mascot:A1',
    systemPrompt: '',
    promptMdPath: null,
    baseAgent,
    defaultModel: 'deepseek-v4.1-flash',
    effort: 'low',
    permissionMode: 'default',
    envOverrides: {},
    createdAt: 1,
    updatedAt: 1
  }
}

function makeTask(overrides: Partial<TaskConsoleTask>): TaskConsoleTask {
  return {
    id: 't1',
    groupId: 'tcg_demo',
    alias: 'dsh0001',
    agent: 'dsh',
    profileId: null,
    model: 'deepseek-v4.1-flash',
    effort: 'low',
    title: 'Implement overview board',
    prompt: 'Build overview board',
    status: 'completed',
    archived: false,
    worktreeId: null,
    worktreePath: null,
    branchName: 'feat/overview',
    sessionId: null,
    tabId: 'tab-1',
    surface: 'native-chat',
    taskKind: 'work',
    lastSummary: 'Done',
    errorMessage: null,
    createdAt: 100,
    updatedAt: 200,
    ...overrides
  }
}

const BASE_ROUTING: TaskConsoleRoutingConfig = {
  suggestAgent: 'master',
  suggestModel: '',
  autoAgent: 'local-rules',
  autoModel: ''
}

describe('task-console-overview-board', () => {
  it('prefers saved overviewProfileId over balancedProfileId and falls back cleanly', () => {
    const p1 = makeProfile('tcp_1', 'dsh-flash', 'dsh')
    const p2 = makeProfile('tcp_2', 'glm-flash', 'dsh')
    const options = buildOverviewOptions([p1, p2])

    expect(
      resolveDefaultOverviewSelection({
        options,
        routingConfig: { ...BASE_ROUTING, overviewProfileId: p2.id, balancedProfileId: p1.id },
        profiles: [p1, p2],
        masterAgent: 'codex'
      })
    ).toBe(p2.id)

    expect(
      resolveDefaultOverviewSelection({
        options,
        routingConfig: {
          ...BASE_ROUTING,
          overviewProfileId: 'deleted_id',
          balancedProfileId: p1.id
        },
        profiles: [p1, p2],
        masterAgent: 'codex'
      })
    ).toBe(p1.id)

    expect(
      resolveDefaultOverviewSelection({
        options: buildOverviewOptions([]),
        routingConfig: BASE_ROUTING,
        profiles: [],
        masterAgent: 'antigravity'
      })
    ).toBe('agent:antigravity')
  })

  it('computes accurate live task stats and detects digest changes', () => {
    const tasks = [
      makeTask({ id: 't1', status: 'running' }),
      makeTask({ id: 't2', alias: 'dsh0002', status: 'completed' }),
      makeTask({ id: 't3', alias: 'dsh0003', status: 'error', errorMessage: 'Build failed' }),
      makeTask({ id: 't4', alias: 'dsh0004', status: 'completed', archived: true })
    ]
    const stats = summarizeOverviewStats(tasks)
    expect(stats.total).toBe(4)
    expect(stats.active).toBe(3)
    expect(stats.archived).toBe(1)
    expect(stats.counts).toEqual({
      pending: 0,
      running: 1,
      waiting_input: 0,
      completed: 1,
      error: 1
    })

    const detail: TaskConsoleGroupDetail = {
      group: {
        id: 'tcg_demo',
        title: 'Demo Collection',
        workspaceId: 'ws-1',
        repoId: 'repo-1',
        repoPath: '/repo',
        baseBranch: 'main',
        masterAgent: 'codex',
        masterSessionId: null,
        createdAt: 1,
        updatedAt: 1
      },
      tasks,
      messages: []
    }
    const before = computeOverviewDigest(detail)
    const after = computeOverviewDigest({
      ...detail,
      tasks: [makeTask({ id: 't1', status: 'completed', updatedAt: 300 }), ...tasks.slice(1)]
    })
    expect(before).not.toBe(after)
    const defaultPrompt = buildOverviewSummaryPrompt(detail)
    expect(defaultPrompt).toContain('@dsh0003')
    expect(defaultPrompt).toContain(DEFAULT_OVERVIEW_SUMMARY_INSTRUCTIONS)

    const customPrompt = buildOverviewSummaryPrompt(
      detail,
      null,
      '请按风险优先级输出 Markdown 清单。'
    )
    expect(customPrompt).toContain('请按风险优先级输出 Markdown 清单。')
    expect(customPrompt).toContain('@dsh0003')
    expect(customPrompt).not.toContain(DEFAULT_OVERVIEW_SUMMARY_INSTRUCTIONS)
  })

  it('parses fenced JSON responses and degrades gracefully on plain markdown', () => {
    const fenced = parseOverviewModelOutput(
      '```json\n{"headline":"已完成 2/3 任务","highlights":["@dsh0002 完成接口"],"risks":["@dsh0003 构建失败"],"nextSteps":["修复 @dsh0003"]}\n```'
    )
    expect(fenced.headline).toBe('已完成 2/3 任务')
    expect(fenced.highlights).toEqual(['@dsh0002 完成接口'])
    expect(fenced.risks).toEqual(['@dsh0003 构建失败'])
    expect(fenced.nextSteps).toEqual(['修复 @dsh0003'])
    expect(fenced.rawMarkdown).toBeUndefined()

    const plain = parseOverviewModelOutput('# 进展良好\n已完成主要功能。')
    expect(plain.headline).toBe('进展良好')
    expect(plain.rawMarkdown).toContain('已完成主要功能')

    const persisted = parsePersistedOverviewSnapshot({
      ...fenced,
      generatedAt: 12345,
      sourceDigest: 'v1_abc_3',
      selectionId: 'tcp_1',
      modelLabel: '@dsh-flash · deepseek-v4.1-flash',
      harness: 'dsh',
      taskCount: 3
    })
    expect(persisted?.sourceDigest).toBe('v1_abc_3')
    expect(parsePersistedOverviewSnapshot({ invalid: true })).toBeNull()
  })
})
