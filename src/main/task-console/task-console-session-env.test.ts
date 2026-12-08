import { mkdtemp, mkdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { expect, it, vi } from 'vitest'
import { TASK_CONSOLE_CC_SWITCH_SOURCE } from '../../shared/task-console/task-console-env-overrides'
import {
  listTaskConsoleCCSwitchProviders,
  resolveTaskConsoleClaudeProviderConfig,
  taskConsoleCCSwitchDatabase
} from './task-console-cc-switch'
import { openTaskConsoleDatabase } from './task-console-db'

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
          ANTHROPIC_DEFAULT_SONNET_MODEL: 'saved-model',
          ANTHROPIC_DEFAULT_HAIKU_MODEL: 'fast-model',
          ANTHROPIC_DEFAULT_OPUS_MODEL: 'invalid\nmodel',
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
        {
          id: 'claude-provider',
          name: 'Test Claude',
          defaultModel: 'saved-model',
          models: ['saved-model', 'fast-model']
        },
        {
          id: 'translated',
          name: 'Translated',
          defaultModel: 'saved-model',
          models: ['saved-model', 'fast-model']
        },
        {
          id: 'unsafe',
          name: 'Unsafe',
          defaultModel: 'saved-model',
          models: ['saved-model', 'fast-model']
        }
      ])
      expect(resolveTaskConsoleClaudeProviderConfig(marker, null, home)).toEqual({
        ANTHROPIC_BASE_URL: 'https://gateway.example.test',
        ANTHROPIC_AUTH_TOKEN: 'fake-provider-secret',
        ANTHROPIC_MODEL: 'saved-model',
        ANTHROPIC_DEFAULT_SONNET_MODEL: 'saved-model',
        ANTHROPIC_DEFAULT_HAIKU_MODEL: 'fast-model',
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

it('switches a task gateway without changing its Bot, and preserves it across restart', async () => {
  const home = await mkdtemp(join(tmpdir(), 'orca-task-switch-'))
  vi.stubEnv('HOME', home)
  vi.stubEnv('USERPROFILE', home)
  const storage = join(home, 'task-console')
  let store: ReturnType<typeof openTaskConsoleDatabase> | undefined
  try {
    await mkdir(join(home, '.cc-switch'))
    const catalog = new DatabaseSync(taskConsoleCCSwitchDatabase(home))
    try {
      catalog.exec(
        'CREATE TABLE providers (id TEXT, app_type TEXT, name TEXT, settings_config TEXT, meta TEXT)'
      )
      const insert = catalog.prepare('INSERT INTO providers VALUES (?, ?, ?, ?, ?)')
      for (const id of ['glm', 'deepseek']) {
        insert.run(
          id,
          'claude',
          id,
          JSON.stringify({
            env: {
              ANTHROPIC_BASE_URL: `https://${id}.example.test`,
              ANTHROPIC_AUTH_TOKEN: `test-${id}`,
              ANTHROPIC_MODEL: `${id}-model`
            }
          }),
          '{"apiFormat":"anthropic"}'
        )
      }
    } finally {
      catalog.close()
    }
    store = openTaskConsoleDatabase(storage)
    const owner = store.createProfile({
      handle: 'claudeglm',
      displayName: 'GLM Bot',
      baseAgent: 'claude',
      defaultModel: 'glm-model',
      envOverrides: { [TASK_CONSOLE_CC_SWITCH_SOURCE]: 'glm' }
    })
    const group = store.createGroup({
      title: 'Model handoff',
      repoId: 'repo',
      repoPath: home,
      workspaceId: 'wt',
      baseBranch: 'main',
      masterAgent: 'claude'
    })
    const task = store.createTask({
      groupId: group.id,
      alias: 'claudeglm0001',
      agent: 'claude',
      profileId: owner.id,
      model: owner.defaultModel,
      title: 'Task',
      prompt: 'Keep this worktree',
      tabId: 'tab',
      worktreeId: 'existing-wt',
      sessionId: 'tc-env-before'
    })
    store.bindSessionEnv('tc-env-before', owner.id)
    expect(() => store?.bindSessionEnv('tc-env-after', owner.id, 'missing')).toThrow('找不到')
    store.bindSessionEnv('tc-env-after', owner.id, 'deepseek')
    expect(() => store?.bindSessionEnv('tc-env-after', owner.id, 'glm')).toThrow('已经绑定')
    expect(
      store.updateTask(
        task.id,
        { model: 'deepseek-model', sessionId: 'tc-env-after' },
        'tc-env-before'
      )
    ).toMatchObject({
      id: task.id,
      profileId: owner.id,
      agent: 'claude',
      alias: 'claudeglm0001',
      tabId: 'tab',
      worktreeId: 'existing-wt',
      model: 'deepseek-model',
      sessionId: 'tc-env-after'
    })
    expect(store.updateTask(task.id, { status: 'error' }, 'tc-env-before')).toBeNull()
    store.close()
    store = openTaskConsoleDatabase(storage)
    expect(store.getGroupDetail(group.id)?.tasks[0]).toMatchObject({
      profileId: owner.id,
      agent: 'claude',
      alias: 'claudeglm0001',
      sessionId: 'tc-env-after'
    })
    expect(store.listProfiles().find((item) => item.id === owner.id)).toMatchObject({
      defaultModel: 'glm-model',
      envOverrides: { [TASK_CONSOLE_CC_SWITCH_SOURCE]: 'glm' }
    })
    expect(store.getSessionCCSwitchProvider('tc-env-before')).toBe('glm')
    expect(store.getSessionCCSwitchProvider('tc-env-after')).toBe('deepseek')
    const env = store.getSessionEnvOverrides('tc-env-after')
    expect(env).toEqual({ [TASK_CONSOLE_CC_SWITCH_SOURCE]: 'deepseek' })
    expect(resolveTaskConsoleClaudeProviderConfig(env ?? {}, null, home)).toMatchObject({
      ANTHROPIC_BASE_URL: 'https://deepseek.example.test',
      ANTHROPIC_AUTH_TOKEN: 'test-deepseek'
    })
  } finally {
    store?.close()
    vi.unstubAllEnvs()
    await rm(home, { recursive: true, force: true })
  }
})
