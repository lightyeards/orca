import { afterEach, expect, it, vi } from 'vitest'
import {
  TASK_CONSOLE_CC_SWITCH_SOURCE,
  TASK_CONSOLE_DSH_CC_SWITCH_SOURCE
} from '../../../../shared/task-console/task-console-env-overrides'
import { resolveTaskConsoleLaunchEffort } from './task-console-launch-effort'

const { readAgentCatalog } = vi.hoisted(() => ({ readAgentCatalog: vi.fn() }))
vi.mock('@/runtime/native-chat/requests/structured-agent-session-call', () => ({
  callStructuredAgentSession: readAgentCatalog
}))
afterEach(() => {
  vi.unstubAllGlobals()
  readAgentCatalog.mockReset()
})

it('allows only the exact launch model and source to vouch for a legacy saved effort', async () => {
  readAgentCatalog.mockResolvedValue({
    origin: 'probe',
    models: [
      {
        id: 'example-sol',
        label: 'Example Sol',
        efforts: [{ value: 'xhigh', label: 'Extra high' }]
      },
      { id: 'old', label: 'Old', efforts: [{ value: 'max', label: 'Max' }] }
    ]
  })
  const launch = { agent: 'codex', worktreeId: 'wt', model: 'example-sol', effort: 'max' }
  expect(await resolveTaskConsoleLaunchEffort(launch)).toBe('')
  expect(await resolveTaskConsoleLaunchEffort({ ...launch, effort: 'xhigh' })).toBe('xhigh')
  expect(
    await resolveTaskConsoleLaunchEffort({
      ...launch,
      agent: 'claude',
      effort: 'xhigh',
      overrides: { [TASK_CONSOLE_CC_SWITCH_SOURCE]: 'gateway' }
    })
  ).toBe('')
  vi.stubGlobal('window', {
    api: {
      taskConsole: {
        listCCSwitchProviders: async () => [
          { id: 'verified', defaultModel: 'test', modelEfforts: { test: ['high'] } }
        ]
      }
    }
  })
  const dsh = {
    agent: 'dsh',
    worktreeId: 'wt',
    overrides: { [TASK_CONSOLE_DSH_CC_SWITCH_SOURCE]: 'verified' }
  }
  expect(await resolveTaskConsoleLaunchEffort({ ...dsh, effort: 'high' })).toBe('high')
  expect(await resolveTaskConsoleLaunchEffort({ ...dsh, effort: 'max' })).toBe('')
})
