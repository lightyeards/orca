import { describe, expect, it } from 'vitest'
import {
  TASK_CONSOLE_CC_SWITCH_SOURCE,
  TASK_CONSOLE_DSH_CC_SWITCH_SOURCE
} from './task-console-env-overrides'
import {
  normalizeEndpointHost,
  resolveMaxCollaborationRounds,
  resolveProfileQuotaTier
} from './task-console-quota'
import type { TaskConsoleCCSwitchEndpointGroup } from './task-console-types'

const endpointGroups: TaskConsoleCCSwitchEndpointGroup[] = [
  {
    endpointHost: 'opencode.ai',
    providerNames: ['OpenCode Go'],
    channels: [
      {
        appType: 'claude',
        providerId: 'claude-oc-id',
        providerName: 'OpenCode Go',
        endpoint: 'https://opencode.ai/zen/go'
      },
      {
        appType: 'dsh',
        providerId: 'cc-switch-open-code-go',
        providerName: 'OpenCode Go',
        endpoint: 'https://opencode.ai/zen/go/v1'
      },
      {
        appType: 'opencode',
        providerId: 'opencodego',
        providerName: 'OpenCode Go',
        endpoint: 'https://opencode.ai/zen/go/v1'
      }
    ]
  }
]

describe('task-console endpoint-grouped quota resolution', () => {
  it('normalizes hosts safely and rejects credential-bearing URLs', () => {
    expect(normalizeEndpointHost('https://OpenCode.AI/zen/go/v1')).toBe('opencode.ai')
    expect(normalizeEndpointHost('opencode.ai')).toBe('opencode.ai')
    expect(normalizeEndpointHost('https://user:secret@opencode.ai')).toBeNull()
  })

  it('grants high-quota to claude, dsh, and opencode profiles from one endpoint toggle and respects overrides', () => {
    const config = {
      highQuotaEndpoints: ['opencode.ai'],
      profileQuotaOverrides: { p_dsh_std: 'standard' as const, p_codex_high: 'high' as const }
    }
    expect(
      resolveProfileQuotaTier(
        {
          id: 'p_claude',
          baseAgent: 'claude',
          envOverrides: { [TASK_CONSOLE_CC_SWITCH_SOURCE]: 'claude-oc-id' }
        },
        config,
        endpointGroups
      )
    ).toEqual({ tier: 'high', source: 'endpoint', endpointHost: 'opencode.ai' })

    expect(
      resolveProfileQuotaTier(
        {
          id: 'p_dsh',
          baseAgent: 'dsh',
          envOverrides: { [TASK_CONSOLE_DSH_CC_SWITCH_SOURCE]: 'cc-switch-open-code-go' }
        },
        config,
        endpointGroups
      )
    ).toEqual({ tier: 'high', source: 'endpoint', endpointHost: 'opencode.ai' })

    expect(
      resolveProfileQuotaTier(
        { id: 'p_oc', baseAgent: 'opencode', envOverrides: {} },
        config,
        endpointGroups
      )
    ).toEqual({ tier: 'high', source: 'endpoint', endpointHost: 'opencode.ai' })

    expect(
      resolveProfileQuotaTier(
        {
          id: 'p_dsh_std',
          baseAgent: 'dsh',
          envOverrides: { [TASK_CONSOLE_DSH_CC_SWITCH_SOURCE]: 'cc-switch-open-code-go' }
        },
        config,
        endpointGroups
      )
    ).toEqual({ tier: 'standard', source: 'override', endpointHost: 'opencode.ai' })

    expect(
      resolveProfileQuotaTier(
        { id: 'p_codex_high', baseAgent: 'codex', envOverrides: {} },
        config,
        endpointGroups
      )
    ).toEqual({ tier: 'high', source: 'override', endpointHost: null })
  })

  it('clamps round limits safely for high and standard tiers', () => {
    expect(resolveMaxCollaborationRounds('high', { highQuotaMaxRounds: 99 })).toBe(10)
    expect(resolveMaxCollaborationRounds('high', {})).toBe(5)
    expect(resolveMaxCollaborationRounds('standard', { standardMaxRounds: -2 })).toBe(0)
    expect(resolveMaxCollaborationRounds('standard', {})).toBe(1)
  })
})
