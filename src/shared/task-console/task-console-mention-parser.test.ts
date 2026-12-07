import { describe, expect, it } from 'vitest'
import {
  allocateNextAgentAlias,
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

  it('routes @agent to spawn a new numbered task', () => {
    expect(parseTaskConsoleInput('@claude 实现登录表单校验', ['claude0001'])).toEqual({
      kind: 'spawn',
      agent: 'claude',
      prompt: '实现登录表单校验'
    })
  })

  it('routes @claude0001 to follow up on an existing numbered task', () => {
    expect(
      parseTaskConsoleInput('@claude0001 改成支持手机号验证码登录', ['claude0001', 'codex0001'])
    ).toEqual({
      kind: 'followup',
      alias: 'claude0001',
      agent: 'claude',
      prompt: '改成支持手机号验证码登录'
    })
  })

  it('allocates sequential 4-digit aliases per agent within a group', () => {
    expect(allocateNextAgentAlias('claude', [])).toBe('claude0001')
    expect(allocateNextAgentAlias('claude', ['claude0001', 'codex0001'])).toBe('claude0002')
    expect(allocateNextAgentAlias('dsh', ['claude0001', 'claude0002'])).toBe('dsh0001')
    expect(allocateNextAgentAlias('claude', ['claude0001', 'claude0009'])).toBe('claude0010')
  })

  it('builds autocomplete with active numbered tasks first, then base agents', () => {
    const items = buildTaskConsoleAutocomplete(
      'cl',
      ['claude', 'codex', 'dsh'],
      [{ alias: 'claude0001', agent: 'claude', title: '登录校验', status: 'running' }]
    )
    expect(items.map((item) => item.mention)).toEqual(['@claude0001', '@claude'])
    expect(items[0].kind).toBe('followup')
    expect(items[1].kind).toBe('spawn')
  })

  it('derives concise task titles', () => {
    expect(deriveTaskTitle('claude0001', '修复按钮对齐\n第二行详情')).toBe(
      'claude0001 · 修复按钮对齐'
    )
    expect(deriveTaskTitle('claude0001', '')).toBe('claude0001')
  })

  it('builds merge prompt instructing the master model to ask via Question Card on conflicts', () => {
    const prompt = buildGroupMergePrompt('用户中心迭代', {
      targetBranch: 'merge/user-center',
      createdIntegrationBranch: true,
      worktreePath: '/repo',
      branchesToMerge: [
        {
          alias: 'claude0001',
          agent: 'claude',
          branchName: 'tc/g1/claude0001',
          worktreePath: '/repo-wt-1',
          prompt: '实现登录校验',
          hasUncommittedChanges: false
        },
        {
          alias: 'codex0001',
          agent: 'codex',
          branchName: 'tc/g1/codex0001',
          worktreePath: '/repo-wt-2',
          prompt: '补充单元测试',
          hasUncommittedChanges: true
        }
      ]
    })
    expect(prompt).toContain('merge/user-center')
    expect(prompt).toContain('claude0001')
    expect(prompt).toContain('codex0001')
    expect(prompt).toContain('未提交改动')
    expect(prompt).toContain('Question Card')
  })
})
