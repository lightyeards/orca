import { describe, expect, it } from 'vitest'
import { buildRouteSuggestionQuestion, rankAgentsForTask } from './task-console-auto-router'
import {
  buildTaskConsoleAutocomplete,
  parseTaskConsoleInput
} from './task-console-mention-parser'
import type { TaskConsoleAgentProfile } from './task-console-types'

const SAMPLE_PROFILES: TaskConsoleAgentProfile[] = [
  {
    id: 'p1',
    handle: 'claude1',
    displayName: 'Claude1 (DeepSeek 后端)',
    avatar: '🐳',
    systemPrompt: '专注后端 API、数据库与 Rust 逻辑',
    promptMdPath: null,
    baseAgent: 'claude',
    defaultModel: 'deepseek-v4.1-flash[1m]',
    effort: 'high',
    permissionMode: 'default',
    envOverrides: {},
    createdAt: 1,
    updatedAt: 1
  },
  {
    id: 'p2',
    handle: 'claude2',
    displayName: 'Claude2 (GLM 前端)',
    avatar: '⚡',
    systemPrompt: '专注前端 React 页面与 CSS 样式',
    promptMdPath: null,
    baseAgent: 'claude',
    defaultModel: 'glm-4.7',
    effort: 'high',
    permissionMode: 'default',
    envOverrides: {},
    createdAt: 2,
    updatedAt: 2
  }
]

describe('task-console-auto-router & routing directives', () => {
  it('parses @suggest / @智能建议 and @auto / @全自动 directives', () => {
    expect(parseTaskConsoleInput('@suggest 优化登录接口性能', [])).toEqual({
      kind: 'route_suggest',
      prompt: '优化登录接口性能'
    })
    expect(parseTaskConsoleInput('@智能建议 重构侧边栏组件', [])).toEqual({
      kind: 'route_suggest',
      prompt: '重构侧边栏组件'
    })
    expect(parseTaskConsoleInput('@auto 给 SQLite 模块补单测', [])).toEqual({
      kind: 'route_auto',
      prompt: '给 SQLite 模块补单测'
    })
    expect(parseTaskConsoleInput('@全自动 修复按钮样式', [])).toEqual({
      kind: 'route_auto',
      prompt: '修复按钮样式'
    })
  })

  it('rejects mutually exclusive @suggest and @auto used together in the same message', () => {
    const res = parseTaskConsoleInput('@suggest @auto 同时写接口', [])
    expect(res.kind).toBe('conflict')
    const resZh = parseTaskConsoleInput('@智能建议 请用 @全自动 执行', [])
    expect(resZh.kind).toBe('conflict')
  })

  it('ranks backend DeepSeek profile first for backend tasks and frontend GLM profile first for UI tasks', () => {
    const backendRanked = rankAgentsForTask('优化后端数据库 SQLite 查询接口', SAMPLE_PROFILES)
    expect(backendRanked[0].handle).toBe('claude1')
    expect(backendRanked[0].recommended).toBe(true)

    const frontendRanked = rankAgentsForTask('调整前端 React 弹窗样式和按钮布局', SAMPLE_PROFILES)
    expect(frontendRanked[0].handle).toBe('claude2')
    expect(frontendRanked[0].recommended).toBe(true)
  })

  it('builds a native Question Card with recommended candidate and includes @suggest / @auto in autocomplete', () => {
    const candidates = rankAgentsForTask('优化后端 API 接口', SAMPLE_PROFILES)
    const question = buildRouteSuggestionQuestion('优化后端 API 接口', candidates)
    expect(question.options.length).toBeGreaterThan(1)
    expect(question.options[0].label).toContain('推荐')

    const ac = buildTaskConsoleAutocomplete('', ['claude', 'codex'], [], SAMPLE_PROFILES)
    expect(ac.map((i) => i.mention)).toContain('@suggest')
    expect(ac.map((i) => i.mention)).toContain('@auto')
  })
})
