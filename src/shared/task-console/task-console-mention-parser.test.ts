import { describe, expect, it } from 'vitest'
import {
  allocateNextAgentAlias,
  buildCrossAgentReferenceContext,
  extractReferencedTaskAliases,
  isReadOnlyCheckIntent,
  isReadOnlyReferenceIntent,
  buildTaskConsoleAutocomplete,
  deriveTaskTitle,
  parseTaskConsoleInput
} from './task-console-mention-parser'
import { buildGroupMergePrompt } from './task-console-merge-prompt'

describe('task-console-mention-parser', () => {
  it('routes plain text without @ directly to the master console model', () => {
    expect(parseTaskConsoleInput('帮我拆解一下登录模块的任务', ['claude0001'])).toEqual({
      kind: 'master',
      prompt: '帮我拆解一下登录模块的任务'
    })
  })

  it('keeps task references in a plan without allowing a conflicting dispatch command', () => {
    const tasks = ['claude1-0001', 'claude1-0002']
    const agents = ['claude1', 'dsh']
    const cases = [
      ['@plan 基于 @claude1-0001 制定计划', 'plan', '基于 @claude1-0001 制定计划'],
      ['@编排 @claude1-0001 的后续任务', 'plan', '@claude1-0001 的后续任务'],
      ['@智能建议 加一个回归用例', 'route_suggest', '加一个回归用例'],
      ['@全自动 加一个回归用例', 'route_auto', '加一个回归用例'],
      ['帮我解释 @plan 的用法', 'master', '帮我解释 @plan 的用法'],
      ['@someone 是项目负责人', 'master', '@someone 是项目负责人']
    ] as const
    for (const [input, kind, prompt] of cases) {
      expect(parseTaskConsoleInput(input, tasks, agents)).toEqual({ kind, prompt })
    }

    for (const input of [
      '@plan @智能建议 加一个用例',
      '@auto @编排 加一个用例',
      '@dsh @suggest 加一个用例',
      '@plan @dsh 加一个用例',
      '@claude1-0001 @claude1-0002 补充要求'
    ]) {
      expect(parseTaskConsoleInput(input, tasks, agents).kind).toBe('conflict')
    }
  })

  it('routes @agent and custom @claude1/@claude2 profiles to spawn new numbered tasks', () => {
    expect(parseTaskConsoleInput('@claude 实现登录表单校验', ['claude0001'])).toEqual({
      kind: 'spawn',
      agent: 'claude',
      prompt: '实现登录表单校验'
    })
    expect(
      parseTaskConsoleInput('@claude1 使用 DeepSeek 实现接口', [], ['claude1', 'claude2'])
    ).toEqual({
      kind: 'spawn',
      agent: 'claude1',
      prompt: '使用 DeepSeek 实现接口'
    })
    expect(
      parseTaskConsoleInput(
        '@claude2 使用 GLM 写前端页面',
        ['claude1-0001'],
        ['claude1', 'claude2']
      )
    ).toEqual({
      kind: 'spawn',
      agent: 'claude2',
      prompt: '使用 GLM 写前端页面'
    })
  })

  it('routes @claude0001 and @claude1-0001 to follow up on existing numbered tasks', () => {
    expect(
      parseTaskConsoleInput('@claude0001 改成支持手机号验证码登录', ['claude0001', 'codex0001'])
    ).toEqual({
      kind: 'followup',
      alias: 'claude0001',
      agent: 'claude',
      prompt: '改成支持手机号验证码登录'
    })
    expect(
      parseTaskConsoleInput('@claude1-0001 切旗舰模型重试一下', ['claude1-0001', 'claude2-0001'])
    ).toEqual({
      kind: 'followup',
      alias: 'claude1-0001',
      agent: 'claude1',
      prompt: '切旗舰模型重试一下'
    })
  })

  it('allocates sequential 4-digit aliases cleanly for both plain and digit-suffixed handles', () => {
    expect(allocateNextAgentAlias('claude', [])).toBe('claude0001')
    expect(allocateNextAgentAlias('claude', ['claude0001', 'codex0001'])).toBe('claude0002')
    expect(allocateNextAgentAlias('claude1', [])).toBe('claude1-0001')
    expect(allocateNextAgentAlias('claude1', ['claude1-0001', 'claude2-0001'])).toBe('claude1-0002')
    expect(allocateNextAgentAlias('claude2', ['claude1-0001'])).toBe('claude2-0001')
  })

  it('builds autocomplete with active numbered tasks, custom profiles, and base agents', () => {
    const items = buildTaskConsoleAutocomplete(
      'cl',
      ['claude', 'codex', 'dsh'],
      [{ alias: 'claude1-0001', agent: 'claude', title: '登录校验', status: 'running' }],
      [
        {
          handle: 'claude1',
          displayName: 'Claude1 (DeepSeek)',
          baseAgent: 'claude',
          defaultModel: 'deepseek-v4.1-flash[1m]'
        },
        {
          handle: 'claude2',
          displayName: 'Claude2 (GLM)',
          baseAgent: 'claude',
          defaultModel: 'glm-4.7'
        }
      ]
    )
    expect(items.map((item) => item.mention)).toEqual([
      '@claude1-0001',
      '@claude1',
      '@claude2',
      '@claude'
    ])
    expect(items[0].kind).toBe('followup')
    expect(items[1].kind).toBe('spawn')
  })

  it('derives concise task titles', () => {
    expect(deriveTaskTitle('claude1-0001', '修复按钮对齐\n第二行详情')).toBe(
      'claude1-0001 · 修复按钮对齐'
    )
    expect(deriveTaskTitle('claude0001', '')).toBe('claude0001')
  })

  it('extracts cross-agent references and detects read-only review/check tasks without creating redundant branches', () => {
    const refs = extractReferencedTaskAliases('核对一下 @claude1-0001 的改动有没有遗漏边界', [
      'claude1-0001',
      'codex0001'
    ])
    expect(refs).toEqual(['claude1-0001'])
    expect(isReadOnlyReferenceIntent('核对一下 @claude1-0001 的改动有没有遗漏边界', refs)).toBe(
      true
    )
    expect(isReadOnlyReferenceIntent('结合 @codex0001 的意见开始实现新功能', ['codex0001'])).toBe(
      false
    )

    const ctx = buildCrossAgentReferenceContext(
      [
        {
          alias: 'claude1-0001',
          agent: 'claude',
          prompt: '实现登录校验',
          lastSummary: '已完成手机号与密码校验',
          worktreePath: '/repo-wt-1',
          branchName: 'tc/g1/claude1-0001'
        }
      ],
      true
    )
    expect(ctx).toContain('只读核验约束')
    expect(ctx).toContain('@claude1-0001')
    expect(ctx).toContain('已完成手机号与密码校验')
  })

  it('distinguishes standalone read-only bug checks from code-modification requests', () => {
    expect(isReadOnlyCheckIntent('检查一下登录接口为什么报错')).toBe(true)
    expect(isReadOnlyCheckIntent('排查内存泄漏原因')).toBe(true)
    expect(isReadOnlyCheckIntent('Investigate why the build fails on Windows')).toBe(true)
    expect(
      isReadOnlyCheckIntent(
        '根据这个问题进行修复 https://chatgpt.com/s/example，先给出修复方案我确认后再进行。'
      )
    ).toBe(true)
    expect(isReadOnlyCheckIntent('先出修改方案等我确认后再改')).toBe(true)
    expect(isReadOnlyCheckIntent('修复按钮样式，暂不修改代码')).toBe(true)
    expect(isReadOnlyCheckIntent('Propose a fix before editing the parser')).toBe(true)
    expect(isReadOnlyCheckIntent('排查并修复登录接口报错')).toBe(false)
    expect(isReadOnlyCheckIntent('实现新的筛选按钮')).toBe(false)
    expect(isReadOnlyCheckIntent('Find and fix the crash in parser')).toBe(false)
  })

  it('builds merge prompt instructing the master model to ask via Question Card on conflicts', () => {
    const prompt = buildGroupMergePrompt('用户中心迭代', {
      targetBranch: 'merge/user-center',
      createdIntegrationBranch: true,
      worktreePath: '/repo',
      branchesToMerge: [
        {
          alias: 'claude1-0001',
          agent: 'claude',
          branchName: 'tc/g1/claude1-0001',
          worktreePath: '/repo-wt-1',
          prompt: '实现登录校验',
          hasUncommittedChanges: false
        },
        {
          alias: 'claude2-0001',
          agent: 'claude',
          branchName: 'tc/g1/claude2-0001',
          worktreePath: '/repo-wt-2',
          prompt: '补充前端表单',
          hasUncommittedChanges: true
        }
      ]
    })
    expect(prompt).toContain('merge/user-center')
    expect(prompt).toContain('claude1-0001')
    expect(prompt).toContain('claude2-0001')
    expect(prompt).toContain('未提交改动')
    expect(prompt).toContain('Question Card')
  })
})
