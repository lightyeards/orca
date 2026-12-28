import { mkdtempSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { describe, expect, it } from 'vitest'
import { listTaskConsoleCCSwitchEndpointGroups } from './task-console-cc-switch-endpoints'

describe('Task Console CC Switch read-only endpoint grouping', () => {
  it('groups claude, dsh, and opencode channels under one host without leaking any secrets', () => {
    const home = mkdtempSync(join(tmpdir(), 'orca-cc-endpoints-'))
    const dir = join(home, '.cc-switch')
    mkdirSync(dir)
    const file = join(dir, 'cc-switch.db')
    const db = new DatabaseSync(file)
    try {
      db.exec('CREATE TABLE providers (id TEXT, app_type TEXT, name TEXT, settings_config TEXT)')
      const insert = db.prepare('INSERT INTO providers VALUES (?, ?, ?, ?)')
      insert.run(
        'cl-1',
        'claude',
        'OpenCode Go',
        JSON.stringify({
          env: {
            ANTHROPIC_BASE_URL: 'https://opencode.ai/zen/go',
            ANTHROPIC_AUTH_TOKEN: 'sk-secret-claude'
          }
        })
      )
      insert.run(
        'dsh-1',
        'dsh',
        'OpenCode Go',
        JSON.stringify({
          api: 'openai-completions',
          options: {
            baseURL: 'https://opencode.ai/zen/go/v1/',
            apiKey: 'sk-secret-dsh'
          }
        })
      )
      insert.run(
        'oc-1',
        'opencode',
        'OpenCode Go',
        JSON.stringify({
          options: {
            baseURL: 'https://opencode.ai/zen/go/v1',
            apiKey: 'sk-secret-opencode'
          }
        })
      )
      insert.run(
        'bad-url',
        'claude',
        'Unsafe',
        JSON.stringify({
          env: { ANTHROPIC_BASE_URL: 'https://user:pass@evil.example/v1' }
        })
      )

      const groups = listTaskConsoleCCSwitchEndpointGroups(file)
      expect(groups).toEqual([
        {
          endpointHost: 'opencode.ai',
          providerNames: ['OpenCode Go'],
          channels: [
            {
              appType: 'claude',
              providerId: 'cl-1',
              providerName: 'OpenCode Go',
              endpoint: 'https://opencode.ai/zen/go'
            },
            {
              appType: 'dsh',
              providerId: 'dsh-1',
              providerName: 'OpenCode Go',
              endpoint: 'https://opencode.ai/zen/go/v1'
            },
            {
              appType: 'opencode',
              providerId: 'oc-1',
              providerName: 'OpenCode Go',
              endpoint: 'https://opencode.ai/zen/go/v1'
            }
          ]
        }
      ])
      const serialized = JSON.stringify(groups)
      expect(serialized).not.toContain('sk-secret-claude')
      expect(serialized).not.toContain('sk-secret-dsh')
      expect(serialized).not.toContain('sk-secret-opencode')
      expect(serialized).not.toContain('evil.example')
    } finally {
      db.close()
      rmSync(home, { force: true, recursive: true })
    }
  })
})
