import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { describe, expect, it, vi } from 'vitest'
import {
  TASK_CONSOLE_DSH_CC_SWITCH_SOURCE,
  taskConsoleDshModelId
} from '../../shared/task-console/task-console-env-overrides'
import {
  listTaskConsoleDshProviders,
  resolveTaskConsoleDshProvider
} from './task-console-cc-switch-dsh'
import { openTaskConsoleStorage } from './task-console-storage-operations'

const model = 'deepseek-v4.1-flash'
const rows = {
  api: 'openai-completions',
  options: { baseURL: 'https://dsh.example/v1', apiKey: 'only-the-selected-key' },
  models: {
    [model]: {
      limit: { context: 131072, output: 8192 },
      reasoningEfforts: { off: null, high: 'high', max: 'max' },
      compat: { thinkingFormat: 'deepseek' }
    }
  }
}

function withDb(check: (home: string, file: string, db: DatabaseSync) => void): void {
  const home = mkdtempSync(join(tmpdir(), 'orca-dsh-switch-'))
  vi.stubEnv('HOME', home)
  vi.stubEnv('USERPROFILE', home)
  const root = join(home, '.cc-switch')
  mkdirSync(root)
  const file = join(root, 'cc-switch.db')
  const db = new DatabaseSync(file)
  try {
    db.exec('CREATE TABLE providers (id TEXT, app_type TEXT, name TEXT, settings_config TEXT)')
    check(home, file, db)
  } finally {
    db.close()
    vi.unstubAllEnvs()
    rmSync(home, { force: true, recursive: true })
  }
}

describe('Task Console CC Switch – DeepSeek Harness', () => {
  it('binds only the selected DSH row; the scoped model and patch never carry its key', () =>
    withDb((home, file, db) => {
      const add = db.prepare('INSERT INTO providers VALUES (?, ?, ?, ?)')
      add.run('target', 'dsh', 'DSH desktop provider', JSON.stringify(rows))
      add.run(
        'target',
        'claude',
        'Same identifier in Claude',
        JSON.stringify({ env: { ANTHROPIC_AUTH_TOKEN: 'wrong-category-secret' } })
      )
      add.run(
        'other',
        'dsh',
        'Other',
        JSON.stringify({ ...rows, options: { ...rows.options, apiKey: 'different-key' } })
      )
      expect(listTaskConsoleDshProviders(file).find((item) => item.id === 'target')).toEqual({
        id: 'target',
        name: 'DSH desktop provider',
        defaultModel: model,
        models: [model],
        modelEfforts: { [model]: ['off', 'high', 'max'] }
      })
      const storage = openTaskConsoleStorage(join(home, 'task-console'))
      try {
        const profile = storage.createProfile({
          handle: 'dsh',
          displayName: 'DSH provider',
          baseAgent: 'dsh',
          defaultModel: model,
          envOverrides: { [TASK_CONSOLE_DSH_CC_SWITCH_SOURCE]: 'target' }
        })
        storage.bindSessionEnv('tc-env-dsh-123', profile.id, undefined, 'dsh')
        expect(storage.getSessionEnvOverrides('tc-env-dsh-123')).toEqual({
          [TASK_CONSOLE_DSH_CC_SWITCH_SOURCE]: 'target'
        })
        const { env, patch } = storage.resolveDshSessionProvider(
          'tc-env-dsh-123',
          taskConsoleDshModelId(model)
        )
        expect(env).toEqual({ ORCA_DSH_CC_SWITCH_API_KEY: rows.options.apiKey })
        expect(patch[0]).toEqual({
          id: 'llm-pi-ai',
          config: {
            providers: {
              'orca-task-console': {
                displayName: 'CC Switch',
                api: 'openai-completions',
                baseURL: 'https://dsh.example/v1',
                apiKeyEnv: 'ORCA_DSH_CC_SWITCH_API_KEY',
                models: [
                  {
                    id: model,
                    contextWindow: 131072,
                    maxTokens: 8192,
                    reasoningEfforts: { off: null, high: 'high', max: 'max' },
                    compat: { thinkingFormat: 'deepseek' }
                  }
                ]
              }
            }
          }
        })
        expect(patch[1]).toEqual({ id: 'acp', config: { provider: 'orca-task-console', model } })
        const serialized = JSON.stringify(patch)
        expect(serialized).toContain('https://dsh.example/v1')
        expect(serialized).toContain('ORCA_DSH_CC_SWITCH_API_KEY')
        expect(serialized).not.toContain(rows.options.apiKey)
        expect(serialized).not.toContain('wrong-category-secret')
        expect(serialized).not.toContain('different-key')
        expect(() =>
          storage.resolveDshSessionProvider(
            'tc-env-dsh-123',
            '["different-provider","deepseek-v4.1-flash"]'
          )
        ).toThrow('不在')
      } finally {
        storage.close()
      }
    }))

  it('changes routing identity when the same CC Switch entry changes endpoint, not when its key rotates', () =>
    withDb((home, _file, db) => {
      const insert = db.prepare('INSERT INTO providers VALUES (?, ?, ?, ?)')
      const write = db.prepare(
        "UPDATE providers SET settings_config = ? WHERE app_type = 'dsh' AND id = 'target'"
      )
      insert.run('target', 'dsh', 'DSH desktop provider', JSON.stringify(rows))
      const storage = openTaskConsoleStorage(join(home, 'task-console'))
      try {
        const profile = storage.createProfile({
          handle: 'selected',
          displayName: 'Selected route',
          baseAgent: 'dsh',
          defaultModel: model,
          envOverrides: { [TASK_CONSOLE_DSH_CC_SWITCH_SOURCE]: 'target' }
        })
        const original = storage.listPlanProfiles()[0]
        expect(original).toMatchObject({
          id: profile.id,
          planRouteRevision: expect.stringMatching(/^[a-f0-9]{64}$/)
        })
        write.run(JSON.stringify({ ...rows, options: { ...rows.options, apiKey: 'rotated-key' } }))
        expect(storage.listPlanProfiles()[0]?.planRouteRevision).toBe(original.planRouteRevision)
        write.run(
          JSON.stringify({
            ...rows,
            options: { ...rows.options, baseURL: 'https://new.example/v1' }
          })
        )
        const changed = storage.listPlanProfiles()[0]
        expect(changed.updatedAt).toBe(original.updatedAt)
        expect(changed.planRouteRevision).not.toBe(original.planRouteRevision)
        expect(JSON.stringify(changed)).not.toContain(rows.options.apiKey)
        db.exec("DELETE FROM providers WHERE app_type = 'dsh'")
        expect(storage.listPlanProfiles()).toEqual([])
      } finally {
        storage.close()
      }
    }))

  it('accepts only the matching private CC Switch reference and rejects endpoints with URL secrets', () =>
    withDb((home, file, db) => {
      const add = db.prepare('INSERT INTO providers VALUES (?, ?, ?, ?)')
      const local = join(home, '.dsh')
      mkdirSync(local)
      writeFileSync(
        join(local, '.credentials.yaml'),
        'refs:\n  CC_SWITCH_DSH_TARGET: dsh-private-ref-key\n  UNRELATED_SECRET: do-not-read\n'
      )
      vi.stubEnv('DSH_HOME', local)
      const noInline = { ...rows, options: { ...rows.options, apiKey: '' } }
      add.run(
        'target',
        'dsh',
        'ref',
        JSON.stringify({ ...noInline, apiKeyEnv: 'CC_SWITCH_DSH_TARGET' })
      )
      add.run(
        'unsafe',
        'dsh',
        'bad',
        JSON.stringify({ ...noInline, apiKeyEnv: 'UNRELATED_SECRET' })
      )
      add.run(
        'url',
        'dsh',
        'bad',
        JSON.stringify({
          ...rows,
          options: { ...rows.options, baseURL: 'https://dsh.example/v1?token=bad' }
        })
      )
      expect(resolveTaskConsoleDshProvider('target', model, file, home).env).toEqual({
        ORCA_DSH_CC_SWITCH_API_KEY: 'dsh-private-ref-key'
      })
      expect(() => resolveTaskConsoleDshProvider('unsafe', model, file, home)).toThrow('未保存')
      expect(() => resolveTaskConsoleDshProvider('url', model, file, home)).toThrow('端点')
    }))
})
