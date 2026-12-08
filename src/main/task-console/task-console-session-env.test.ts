import { mkdtemp, mkdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { expect, it } from 'vitest'
import { TASK_CONSOLE_CC_SWITCH_SOURCE } from '../../shared/task-console/task-console-env-overrides'
import {
  listTaskConsoleCCSwitchProviders,
  taskConsoleCCSwitchDatabase
} from './task-console-cc-switch'
import { resolveTaskConsoleClaudeProviderConfig } from './task-console-session-env'

it('reads only the selected Claude provider from a CC Switch database at launch', async () => {
  const home = await mkdtemp(join(tmpdir(), 'orca-cc-switch-'))
  const marker = { [TASK_CONSOLE_CC_SWITCH_SOURCE]: 'claude-provider' }
  try {
    const path = taskConsoleCCSwitchDatabase(home)
    expect(() => resolveTaskConsoleClaudeProviderConfig(marker, null, home)).toThrow('CC Switch')
    await mkdir(join(home, '.cc-switch'))
    const db = new DatabaseSync(path)
    try {
      db.exec(
        'CREATE TABLE providers (id TEXT, app_type TEXT, name TEXT, settings_config TEXT, meta TEXT, PRIMARY KEY(id, app_type))'
      )
      const insert = db.prepare('INSERT INTO providers VALUES (?, ?, ?, ?, ?)')
      const cfg = {
        env: {
          ANTHROPIC_BASE_URL: 'https://gateway.example.test',
          ANTHROPIC_AUTH_TOKEN: 'fake-provider-secret',
          ANTHROPIC_MODEL: 'saved-model',
          UNRELATED_SECRET: 'do-not-pass'
        }
      }
      insert.run(
        'claude-provider',
        'claude',
        'Test Claude',
        JSON.stringify(cfg),
        '{"apiFormat":"anthropic"}'
      )
      insert.run('claude-provider', 'codex', 'Test Codex', '{}', '{}')
      insert.run(
        'translated',
        'claude',
        'Translated',
        JSON.stringify(cfg),
        '{"apiFormat":"openai_chat"}'
      )
      insert.run(
        'unsafe',
        'claude',
        'Unsafe',
        JSON.stringify({
          env: { ...cfg.env, ANTHROPIC_BASE_URL: 'http://not-local.example.test' }
        }),
        '{}'
      )
      expect(listTaskConsoleCCSwitchProviders(path)).toEqual([
        { id: 'claude-provider', name: 'Test Claude' },
        { id: 'translated', name: 'Translated' },
        { id: 'unsafe', name: 'Unsafe' }
      ])
      expect(resolveTaskConsoleClaudeProviderConfig(marker, null, home)).toEqual({
        ANTHROPIC_BASE_URL: 'https://gateway.example.test',
        ANTHROPIC_AUTH_TOKEN: 'fake-provider-secret',
        ANTHROPIC_MODEL: 'saved-model',
        CLAUDE_CONFIG_DIR: join(home, '.claude')
      })
      expect(() =>
        resolveTaskConsoleClaudeProviderConfig(
          { ...marker, ANTHROPIC_API_KEY: 'extra' },
          null,
          home
        )
      ).toThrow('不能同时')
      expect(() => resolveTaskConsoleClaudeProviderConfig(marker, 'Ubuntu', home)).toThrow('WSL')
      for (const id of ['missing', 'unsafe', 'translated']) {
        expect(() =>
          resolveTaskConsoleClaudeProviderConfig(
            { [TASK_CONSOLE_CC_SWITCH_SOURCE]: id },
            null,
            home
          )
        ).toThrow()
      }
      db.prepare('UPDATE providers SET settings_config = ? WHERE app_type = ? AND id = ?').run(
        JSON.stringify({ env: { ...cfg.env, ANTHROPIC_AUTH_TOKEN: 'rotated-fake-key' } }),
        'claude',
        'claude-provider'
      )
      expect(resolveTaskConsoleClaudeProviderConfig(marker, null, home).ANTHROPIC_AUTH_TOKEN).toBe(
        'rotated-fake-key'
      )
    } finally {
      db.close()
    }
  } finally {
    await rm(home, { recursive: true, force: true })
  }
})
