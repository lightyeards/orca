import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { TaskConsoleDiscussionStatusBanner } from './TaskConsoleDiscussionAccessMenu'
import { TaskConsoleThinkingProcess } from './TaskConsoleThinkingProcess'
import type { TaskConsoleThinkingProcess as ThinkingProcessData } from './task-console-thinking-process'

describe('TaskConsoleThinkingProcess (Brainstorm display)', () => {
  const baseProcess: ThinkingProcessData = {
    turnId: 'turn-1',
    working: true,
    startedAt: Date.now() - 8000,
    livePreview: 'Inspecting concurrency queue',
    hasCommand: false,
    hasEdit: false,
    hasSearch: true,
    hasTool: false,
    steps: [
      {
        id: 'r-1',
        kind: 'reasoning',
        detail: 'Checking concurrency bounds before replying.',
        running: true,
        status: 'running'
      },
      {
        id: 's-1',
        kind: 'search',
        detail: 'task-console-plan-board.ts',
        running: false,
        status: 'success'
      }
    ]
  }

  it('renders model header with elapsed time, expanded left-guide reasoning, and live thought chain while working', () => {
    const html = renderToStaticMarkup(
      <TaskConsoleThinkingProcess
        process={baseProcess}
        modelLabel="deepseek-v4.1-flash[1m]"
        agentLabel="claude"
      />
    )
    expect(html).toContain('task-console-thinking-header')
    expect(html).toContain('deepseek-v4.1-flash[1m]')
    expect(html).toContain('task-console-thinking-reasoning')
    expect(html).toContain('Checking concurrency bounds before replying.')
    expect(html).toContain('task-console-thought-chain')
    expect(html).toContain('task-console-plan-board.ts')
  })

  it('auto-collapses into a compact duration summary after completion', () => {
    const completed: ThinkingProcessData = {
      ...baseProcess,
      working: false,
      startedAt: 1000,
      completedAt: 13_000,
      steps: baseProcess.steps.map((step) => ({ ...step, running: false, status: 'success' }))
    }
    const html = renderToStaticMarkup(
      <TaskConsoleThinkingProcess
        process={completed}
        modelLabel="deepseek-v4.1-flash[1m]"
        agentLabel="claude"
      />
    )
    expect(html).not.toContain('task-console-thinking-header')
    expect(html).not.toContain('task-console-thinking-reasoning')
    expect(html).toContain('12s')
  })
})

describe('TaskConsoleDiscussionStatusBanner deduplication', () => {
  it('suppresses redundant responding and activity banners while keeping distill status', () => {
    const onStop = vi.fn()
    const respondingHtml = renderToStaticMarkup(
      <TaskConsoleDiscussionStatusBanner
        busyDistill={false}
        activeRun={{
          sessionId: 's1',
          modelLabel: 'deepseek-v4.1-flash[1m]',
          startedAt: Date.now(),
          activityText: null
        }}
        onStop={onStop}
      />
    )
    expect(respondingHtml).toBe('')

    const activityHtml = renderToStaticMarkup(
      <TaskConsoleDiscussionStatusBanner
        busyDistill={false}
        activeRun={{
          sessionId: 's1',
          modelLabel: 'deepseek-v4.1-flash[1m]',
          startedAt: Date.now(),
          activityText: 'Reading files'
        }}
        onStop={onStop}
      />
    )
    expect(activityHtml).toBe('')

    const distillHtml = renderToStaticMarkup(
      <TaskConsoleDiscussionStatusBanner busyDistill activeRun={null} onStop={onStop} />
    )
    expect(distillHtml).toContain('role="status"')
  })
})
