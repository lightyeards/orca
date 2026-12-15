import { describe, expect, it } from 'vitest'
import type { TaskConsoleAgentProfile } from '../../../../shared/task-console/task-console-types'
import { resolveMasterSelection } from './task-console-master-config'

const museProfile: TaskConsoleAgentProfile = {
  id: 'tcp_muse',
  handle: 'muse',
  displayName: 'Muse',
  avatar: 'agent:dsh',
  systemPrompt: '',
  promptMdPath: null,
  baseAgent: 'dsh',
  defaultModel: 'muse-spark-1.3-contributor',
  effort: 'xhigh',
  permissionMode: 'full',
  envOverrides: { TASK_CONSOLE_DSH_CC_SWITCH_SOURCE: 'cc-switch-open-code-go' },
  createdAt: 1,
  updatedAt: 1
}

describe('resolveMasterSelection', () => {
  it('inherits preset defaults when group overrides are null or omitted', () => {
    expect(
      resolveMasterSelection({ masterAgent: 'muse', masterModel: null, masterEffort: null }, [
        museProfile
      ])
    ).toEqual({
      profile: museProfile,
      baseAgent: 'dsh',
      model: 'muse-spark-1.3-contributor',
      effort: 'xhigh'
    })
  })

  it('honors explicit model and effort overrides including empty provider-default reset', () => {
    expect(
      resolveMasterSelection(
        { masterAgent: 'muse', masterModel: 'deepseek-v4.1-flash', masterEffort: '' },
        [museProfile]
      )
    ).toEqual({
      profile: museProfile,
      baseAgent: 'dsh',
      model: 'deepseek-v4.1-flash',
      effort: ''
    })
  })

  it('handles built-in base agents without a preset profile', () => {
    expect(
      resolveMasterSelection(
        { masterAgent: 'claude', masterModel: 'claude-opus-4-6', masterEffort: 'high' },
        [museProfile]
      )
    ).toEqual({
      profile: null,
      baseAgent: 'claude',
      model: 'claude-opus-4-6',
      effort: 'high'
    })
  })
})
