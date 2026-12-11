import { expect, it } from 'vitest'
import {
  applySessionEnvironmentOverrides,
  mergeSessionEnvironment
} from './structured-session-child-env'

it('blocks scrubbed case-variants in mergeSessionEnvironment without deleting agent-owned keys', () => {
  const merged = mergeSessionEnvironment(
    {
      dsh_permission_mode: 'danger-full-access',
      AGY_CLI_DISABLE_AUTO_UPDATE: 'false',
      FOO: 'from-session',
      'APP LABEL': 'keep',
      'BAD=KEY': 'drop'
    },
    {
      AGY_CLI_DISABLE_AUTO_UPDATE: 'true',
      foo: 'from-agent'
    },
    ['DSH_PERMISSION_MODE', 'agy_cli_disable_auto_update'],
    'win32'
  )

  expect(merged.env).toEqual({
    'APP LABEL': 'keep',
    AGY_CLI_DISABLE_AUTO_UPDATE: 'true',
    foo: 'from-agent'
  })
  expect([...merged.inheritedEnvToDelete].sort()).toEqual(
    ['DSH_PERMISSION_MODE', 'agy_cli_disable_auto_update', 'dsh_permission_mode'].sort()
  )
})

it('applies high-priority gateway env overrides over agent env and strips conflicting ambient Claude auth', () => {
  const overridden = applySessionEnvironmentOverrides(
    {
      ANTHROPIC_BASE_URL: 'https://api.deepseek.com/anthropic',
      ANTHROPIC_API_KEY: 'sk-deepseek',
      ANTHROPIC_MODEL: 'deepseek-v4.1-flash[1m]'
    },
    {
      anthropic_base_url: 'https://api.anthropic.com',
      ANTHROPIC_API_KEY: 'sk-old',
      ANTHROPIC_AUTH_TOKEN: 'bearer-ambient',
      CLAUDE_CODE_OAUTH_TOKEN: 'oauth-ambient',
      anthropic_custom_headers: 'Authorization: Bearer fake-ambient-header',
      CLAUDE_CODE_USE_BEDROCK: '1',
      KEEP_ME: '1'
    },
    ['ANTHROPIC_BASE_URL', 'ORCA_PANE_KEY'],
    'win32'
  )

  expect(overridden.env).toEqual({
    KEEP_ME: '1',
    ANTHROPIC_BASE_URL: 'https://api.deepseek.com/anthropic',
    ANTHROPIC_API_KEY: 'sk-deepseek',
    ANTHROPIC_MODEL: 'deepseek-v4.1-flash[1m]'
  })
  expect(overridden.inheritedEnvToDelete).toEqual(
    expect.arrayContaining([
      'ANTHROPIC_AUTH_TOKEN',
      'ANTHROPIC_CUSTOM_HEADERS',
      'CLAUDE_CODE_OAUTH_TOKEN',
      'CLAUDE_CODE_USE_BEDROCK',
      'ORCA_PANE_KEY'
    ])
  )
  expect(overridden.inheritedEnvToDelete).not.toContain('ANTHROPIC_API_KEY')
})

it('strips ambient ANTHROPIC_API_KEY when a gateway preset supplies ANTHROPIC_AUTH_TOKEN', () => {
  const overridden = applySessionEnvironmentOverrides(
    {
      ANTHROPIC_BASE_URL: 'https://open.bigmodel.cn/api/anthropic',
      ANTHROPIC_AUTH_TOKEN: 'glm-token'
    },
    {
      ANTHROPIC_API_KEY: 'sk-ambient',
      CLAUDE_CODE_OAUTH_TOKEN: 'oauth-ambient'
    },
    [],
    'linux'
  )

  expect(overridden.env).toEqual({
    ANTHROPIC_BASE_URL: 'https://open.bigmodel.cn/api/anthropic',
    ANTHROPIC_AUTH_TOKEN: 'glm-token'
  })
  expect(overridden.inheritedEnvToDelete).toEqual(
    expect.arrayContaining(['ANTHROPIC_API_KEY', 'CLAUDE_CODE_OAUTH_TOKEN'])
  )
  expect(overridden.inheritedEnvToDelete).not.toContain('ANTHROPIC_AUTH_TOKEN')
})
