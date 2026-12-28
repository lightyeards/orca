import { describe, expect, it } from 'vitest'
import {
  confirmTaskConsolePlan,
  createTaskConsolePlan,
  editTaskConsolePlan,
  parseTaskConsolePlanOutput,
  readyTaskConsolePlanRows,
  reserveTaskConsolePlanRows,
  reconfirmTaskConsolePlanRow,
  taskConsolePlanDispatchKey,
  taskConsolePlanProfileSnapshots,
  transitionTaskConsolePlan
} from './task-console-plan'
import type { TaskConsoleAgentProfile } from './task-console-types'

const preset: TaskConsoleAgentProfile = {
  id: 'tcp_developer',
  handle: 'dev',
  displayName: 'Development',
  avatar: '',
  systemPrompt: 'Implement changes',
  promptMdPath: null,
  baseAgent: 'dsh',
  defaultModel: 'provider/model',
  effort: 'high',
  permissionMode: 'default',
  envOverrides: { ANTHROPIC_API_KEY: 'secret' },
  createdAt: 1,
  updatedAt: 1
}

const rows = [
  {
    id: 'build',
    description: 'Build',
    acceptance: 'Build succeeds',
    profileId: preset.id,
    dependsOn: []
  },
  {
    id: 'review',
    description: 'Review',
    acceptance: 'Review passes',
    profileId: preset.id,
    dependsOn: ['build']
  }
]

describe('task-console plan confirmation and execution invariants', () => {
  it('extracts a single fenced or inline plan without treating escaped delimiters as structure', () => {
    const encoded = JSON.stringify([
      { ...rows[0], description: 'Inspect [x] and "}" for \\ paths' }
    ])
    const expectedDescription = 'Inspect [x] and "}" for \\ paths'
    expect(
      parseTaskConsolePlanOutput(
        `Intro [note] [1].\n\n\`\`\`json\n{"tasks":${encoded}}\n\`\`\`\nDone.`
      )[0]?.description
    ).toBe(expectedDescription)
    expect(parseTaskConsolePlanOutput(`Intro. ${encoded} Done.`)[0]?.description).toBe(
      expectedDescription
    )
    expect(() =>
      parseTaskConsolePlanOutput(`Before\n\`\`\`json\n${encoded}\n\`\`\`\nAlternate ${encoded}`)
    ).toThrow('多份 JSON 清单')
    expect(() => parseTaskConsolePlanOutput(`Intro. {"tasks":${encoded},"unsafe":true}`)).toThrow(
      '只能包含 tasks 字段'
    )
  })

  it('ignores unlabeled command and config examples but validates real fenced plans', () => {
    const encoded = JSON.stringify(rows)
    const fence = (body: string, language = '') => `\`\`\`${language}\n${body}\n\`\`\``
    const plan = fence(`{"tasks":${encoded}}`)
    expect(
      parseTaskConsolePlanOutput(
        [
          fence('pnpm lint'),
          fence('project/\n└─config.json'),
          fence('{"tasks":{"lint":"pnpm lint"}}'),
          fence('[{"id":"router","description":"Build settings"}]'),
          plan
        ].join('\n\n')
      ).map(({ id }) => id)
    ).toEqual(['build', 'review'])
    expect(() =>
      parseTaskConsolePlanOutput([plan, fence('{"broken":', 'json')].join('\n\n'))
    ).toThrow('未返回有效的 JSON 任务清单')
    expect(() => parseTaskConsolePlanOutput([plan, fence(encoded)].join('\n\n'))).toThrow(
      '多份 JSON 清单'
    )
    expect(() => parseTaskConsolePlanOutput(fence(`{"tasks":${encoded},"unsafe":true}`))).toThrow(
      '只能包含 tasks 字段'
    )
  })

  it('confirms the visible edits without admitting a stale or invalid draft', () => {
    const plan = createTaskConsolePlan('plan1', rows)
    const shown = taskConsolePlanProfileSnapshots([preset])
    const edited = [{ ...rows[0], description: 'Reviewed new requirements' }, rows[1]]
    expect(() => confirmTaskConsolePlan(plan, 0, [preset], shown, edited)).toThrow('版本已变化')
    expect(() =>
      confirmTaskConsolePlan(plan, 1, [preset], shown, [{ ...rows[0], acceptance: '' }])
    ).toThrow('请填写任务描述、Agent 预设和验收条件')
    expect(plan.rows[0]?.description).toBe('Build')
    expect(plan.confirmed).toBeNull()
    const confirmed = confirmTaskConsolePlan(plan, 1, [preset], shown, edited)
    expect(confirmed.confirmed?.revision).toBe(2)
    expect(confirmed.confirmed?.rows[0]?.description).toBe('Reviewed new requirements')
  })

  it('rejects cycles and unrecognized model-supplied fields without admitting a draft', () => {
    expect(() =>
      parseTaskConsolePlanOutput(JSON.stringify([{ ...rows[0], dependsOn: ['review'] }, rows[1]]))
    ).toThrow('形成循环依赖')
    expect(() =>
      parseTaskConsolePlanOutput(JSON.stringify([{ ...rows[0], worktreePath: 'C:/untrusted' }]))
    ).toThrow('未知字段')
  })

  it('rejects replayed draft confirmations and confirms only profiles still matching the preview', () => {
    const initial = createTaskConsolePlan('plan1', rows)
    const plan = editTaskConsolePlan(initial, 1, [{ ...rows[0], description: 'Updated' }, rows[1]])
    const shown = taskConsolePlanProfileSnapshots([preset])
    expect(() => confirmTaskConsolePlan(plan, 1, [preset], shown)).toThrow('版本已变化')
    const changed = { ...preset, defaultModel: 'new-model', updatedAt: 2 }
    expect(() => confirmTaskConsolePlan(plan, 2, [changed], shown)).toThrow('配置已变化')
    const confirmed = confirmTaskConsolePlan(plan, 2, [preset], shown)
    expect(JSON.stringify(confirmed)).not.toContain('secret')
    expect(readyTaskConsolePlanRows(confirmed, [changed], 2).ready).toEqual([])
    const fixed = reconfirmTaskConsolePlanRow(
      confirmed,
      3,
      'build',
      preset.id,
      [changed],
      taskConsolePlanProfileSnapshots([changed])[0]
    )
    expect(fixed.confirmed?.rows.map(({ id, preset }) => [id, preset.defaultModel])).toEqual([
      ['build', 'new-model'],
      ['review', 'provider/model']
    ])
  })

  it('reserves a collection-wide limit across plans without launching unconfirmed or dependent work', () => {
    const show = taskConsolePlanProfileSnapshots([preset])
    const drafts = ['plan1', 'plan2', 'plan3', 'plan4'].map((id) => createTaskConsolePlan(id, rows))
    const confirmed = drafts
      .slice(0, 3)
      .map((draft) => confirmTaskConsolePlan(draft, 1, [preset], show))
    const first = reserveTaskConsolePlanRows([...confirmed, drafts[3]], [preset], 2)
    expect(first.claims.map(({ plan, row }) => [plan.id, row.id])).toEqual([
      ['plan1', 'build'],
      ['plan2', 'build']
    ])
    expect(reserveTaskConsolePlanRows(first.plans, [preset], 2).claims).toEqual([])
    const failed = transitionTaskConsolePlan(first.plans[0], 'build', {
      type: 'failed',
      error: 'Offline'
    })
    const remaining = reserveTaskConsolePlanRows([failed, ...first.plans.slice(1)], [preset], 2)
    expect(remaining.claims.map(({ plan, row }) => [plan.id, row.id])).toEqual([['plan3', 'build']])
  })

  it('requires accepted upstream evidence after a restart and binds retry to the original task', () => {
    const draft = createTaskConsolePlan('plan1', rows)
    const confirmed = confirmTaskConsolePlan(
      draft,
      1,
      [preset],
      taskConsolePlanProfileSnapshots([preset])
    )
    const started = transitionTaskConsolePlan(confirmed, 'build', { type: 'start' })
    expect(() => transitionTaskConsolePlan(started, 'build', { type: 'start' })).toThrow(
      '当前任务状态'
    )
    const running = transitionTaskConsolePlan(started, 'build', {
      type: 'running',
      taskId: 'tct_original'
    })
    const failed = transitionTaskConsolePlan(running, 'build', {
      type: 'failed',
      error: 'Connection lost'
    })
    const restarted: typeof failed = JSON.parse(JSON.stringify(failed))
    const retry = transitionTaskConsolePlan(restarted, 'build', { type: 'retry' })
    expect(readyTaskConsolePlanRows(retry, [preset], 1).ready.map(({ id }) => id)).toEqual([
      'build'
    ])
    const second = transitionTaskConsolePlan(retry, 'build', { type: 'start' })
    expect(taskConsolePlanDispatchKey(second.id, 'build')).toBe('["plan1","build"]')
    expect(() =>
      transitionTaskConsolePlan(second, 'build', { type: 'running', taskId: 'different' })
    ).toThrow('当前任务状态')
    const resumed = transitionTaskConsolePlan(second, 'build', {
      type: 'running',
      taskId: 'tct_original'
    })
    const settled = transitionTaskConsolePlan(resumed, 'build', {
      type: 'settled',
      taskId: 'tct_original'
    })
    expect(readyTaskConsolePlanRows(settled, [preset], 1).ready).toEqual([])
    expect(() =>
      transitionTaskConsolePlan(settled, 'build', {
        type: 'accept',
        taskId: 'tct_original',
        evidence: 'Build succeeded',
        artifact: { worktreeId: 'wt1' }
      })
    ).toThrow('当前任务状态')
    const accepted = transitionTaskConsolePlan(settled, 'build', {
      type: 'accept',
      taskId: 'tct_original',
      evidence: 'Build succeeded',
      artifact: { worktreeId: 'wt1', commit: '4a4a4a4a4a4a4a4a4a4a4a4a4a4a4a4a4a4a4a4a' }
    })
    expect(readyTaskConsolePlanRows(accepted, [preset], 1).ready.map(({ id }) => id)).toEqual([
      'review'
    ])
  })

  it('supports independent verifier reject-to-running loops, escalation, and verifier-backed acceptance', () => {
    const draft = createTaskConsolePlan('plan-v', rows, 'verifier')
    const confirmed = confirmTaskConsolePlan(
      draft,
      1,
      [preset],
      taskConsolePlanProfileSnapshots([preset])
    )
    expect(confirmed.acceptanceMode).toBe('verifier')
    const started = transitionTaskConsolePlan(confirmed, 'build', { type: 'start' })
    const running = transitionTaskConsolePlan(started, 'build', {
      type: 'running',
      taskId: 'tct_v1'
    })
    const awaiting = transitionTaskConsolePlan(running, 'build', {
      type: 'settled',
      taskId: 'tct_v1'
    })
    const checking = transitionTaskConsolePlan(awaiting, 'build', {
      type: 'verify-start',
      taskId: 'tct_v1',
      maxRounds: 5,
      verifierLabel: '@dsh · deepseek-v4.1-flash',
      now: 100
    })
    expect(checking.records.build?.verifier).toMatchObject({
      status: 'verifying',
      rounds: 0,
      maxRounds: 5
    })
    const rejected = transitionTaskConsolePlan(checking, 'build', {
      type: 'verify-reject',
      taskId: 'tct_v1',
      reason: 'Missing validation',
      escalate: false,
      fixSendKey: 'fix-1',
      baselineTurnId: 'turn-1',
      now: 200
    })
    expect(rejected.records.build?.state).toBe('running')
    expect(rejected.records.build?.verifier).toMatchObject({
      status: 'rejected',
      rounds: 1,
      fixSendKey: 'fix-1'
    })
    const resettled = transitionTaskConsolePlan(rejected, 'build', {
      type: 'settled',
      taskId: 'tct_v1'
    })
    expect(resettled.records.build?.verifier?.fixSendKey).toBeUndefined()
    const escalated = transitionTaskConsolePlan(resettled, 'build', {
      type: 'verify-reject',
      taskId: 'tct_v1',
      reason: 'Needs business decision',
      escalate: true,
      now: 300
    })
    expect(escalated.records.build?.state).toBe('awaiting-acceptance')
    expect(escalated.records.build?.verifier).toMatchObject({
      status: 'escalated',
      rounds: 2
    })
    const accepted = transitionTaskConsolePlan(escalated, 'build', {
      type: 'accept',
      taskId: 'tct_v1',
      evidence: 'Verified after user confirmation',
      artifact: { worktreeId: 'wt1', commit: '4a4a4a4a4a4a4a4a4a4a4a4a4a4a4a4a4a4a4a4a' },
      verifierLabel: '@dsh · deepseek-v4.1-flash',
      now: 400
    })
    expect(accepted.records.build?.state).toBe('accepted')
    expect(accepted.records.build?.verifier?.status).toBe('passed')
  })
})
