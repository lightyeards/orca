import { mkdtempSync, rmSync, existsSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readTaskConsoleAvatar, saveWithTaskConsoleAvatar } from './task-console-avatar-files'
import { openTaskConsoleDatabase, type TaskConsoleDatabase } from './task-console-db'
import { prepareGroupWorktreeMerge } from './task-console-worktree-merge'
import {
  loadTaskConsoleAttachmentPreview,
  saveTaskConsoleAttachment
} from './task-console-attachments'

describe('TaskConsoleDatabase, Bot Profiles & Attachments', () => {
  let tempDir: string
  let db: TaskConsoleDatabase

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'orca-task-console-test-'))
    db = openTaskConsoleDatabase(tempDir)
  })

  afterEach(() => {
    db.close()
    rmSync(tempDir, { recursive: true, force: true })
  })

  it('persists confirmed workflow revisions and never mints a second planned task after restart', () => {
    const group = db.createGroup({
      title: 'Plan',
      outerWorkspacePath: tmpdir(),
      workspaceId: 'ws-1',
      repoId: 'repo-1',
      repoPath: tempDir,
      baseBranch: 'main',
      masterAgent: 'claude'
    })
    const key = { groupId: group.id, kind: 'plan' as const }
    const input = {
      groupId: group.id,
      alias: 'claude0001',
      agent: 'claude',
      profileId: 'tcp_1',
      title: 'Build',
      prompt: 'Implement this exact change',
      tabId: 'original',
      dispatchKey: '["plan","build"]',
      plannedAliasHandle: 'claude'
    }
    expect(db.saveWorkflow({ ...key, expectedRevision: 0, value: ['draft'] }).revision).toBe(1)
    expect(db.saveWorkflow({ ...key, expectedRevision: 1, value: ['confirmed'] }).revision).toBe(2)
    const first = db.createTask(input)
    db.updateTask(first.id, { worktreeId: 'worktree-1', sessionId: 'session-1' })
    db.close()
    db = openTaskConsoleDatabase(tempDir)
    expect(db.getGroup(group.id)?.outerWorkspacePath).toBe(tmpdir())
    expect(db.getWorkflow(key)).toEqual({ revision: 2, value: ['confirmed'] })
    expect(() => db.saveWorkflow({ ...key, expectedRevision: 1, value: ['stale'] })).toThrow()
    expect(db.findPlannedTask(group.id, input.dispatchKey)?.id).toBe(first.id)
    expect(db.createTask({ ...input, alias: 'claude0002' })).toMatchObject({
      id: first.id,
      alias: 'claude0001',
      worktreeId: 'worktree-1',
      sessionId: 'session-1'
    })
    expect(() => db.createTask({ ...input, prompt: 'Different task' })).toThrow()
    const second = db.createTask({ ...input, dispatchKey: '["plan","review"]' })
    expect(second.alias).toBe('claude0002')
    expect(db.listGroupTasks(group.id)).toHaveLength(2)
    db.deleteGroup(group.id)
    expect(db.getWorkflow(key)).toBeNull()
  })

  it('keeps discussion checkpoints separate from plans and legacy topics across restart', () => {
    const group = db.createGroup({
      title: 'Discussion',
      workspaceId: 'ws-discussion',
      repoId: 'repo',
      repoPath: tempDir,
      baseBranch: 'main',
      masterAgent: 'claude'
    })
    const discussion = { groupId: group.id, kind: 'discussion' as const }
    const legacy = { groupId: group.id, kind: 'flagship' as const }
    const plan = { groupId: group.id, kind: 'plan' as const }
    db.saveWorkflow({ ...legacy, expectedRevision: 0, value: ['legacy'] })
    db.saveWorkflow({ ...plan, expectedRevision: 0, value: ['plan'] })
    db.saveWorkflow({ ...discussion, expectedRevision: 0, value: { pending: 'unknown' } })
    db.close()
    db = openTaskConsoleDatabase(tempDir)
    expect(db.getWorkflow(discussion)).toEqual({ revision: 1, value: { pending: 'unknown' } })
    expect(() => db.saveWorkflow({ ...discussion, expectedRevision: 0, value: null })).toThrow()
    expect(db.getWorkflow(legacy)?.value).toEqual(['legacy'])
    expect(db.getWorkflow(plan)?.value).toEqual(['plan'])
  })

  it('reopens a built-in suggestion reservation without changing the task or its read-only surface', () => {
    const group = db.createGroup({
      title: 'Suggestions',
      workspaceId: 'ws',
      repoId: 'repo',
      repoPath: tempDir,
      baseBranch: 'main',
      masterAgent: 'claude'
    })
    const input = {
      groupId: group.id,
      alias: 'claude0001',
      agent: 'claude',
      profileId: null,
      taskKind: 'reference' as const,
      title: 'Review',
      prompt: 'Review the output',
      tabId: 'tab',
      dispatchKey: 'suggestion:d4d469f0-1421-4efb-8634-62ab7d3d9918'
    }
    expect(() => db.createTask({ ...input, dispatchKey: '["plan","review"]' })).toThrow()
    const first = db.createTask(input)
    db.updateTask(first.id, { sessionId: 'reference-session' })
    db.close()
    db = openTaskConsoleDatabase(tempDir)
    expect(db.createTask(input)).toMatchObject({
      id: first.id,
      sessionId: 'reference-session',
      taskKind: 'reference'
    })
    expect(() => db.createTask({ ...input, taskKind: 'work' })).toThrow()
    expect(db.listGroupTasks(group.id)).toHaveLength(1)
  })

  it('restores the folder project binding without a Git base and never prepares a merge', async () => {
    const group = db.createGroup({
      title: 'Folder project',
      workspaceId: 'folder::project',
      repoId: 'folder',
      repoPath: tempDir,
      baseBranch: '',
      masterAgent: 'claude'
    })
    const task = db.createTask({
      groupId: group.id,
      alias: 'claude0001',
      agent: 'claude',
      title: 'Folder task',
      prompt: 'Read the project',
      tabId: 'tab-1',
      worktreePath: tempDir,
      branchName: 'unrelated-nested-branch'
    })
    db.updateTask(task.id, { status: 'completed' })
    db.close()
    db = openTaskConsoleDatabase(tempDir)
    const detail = db.getGroupDetail(group.id)
    if (!detail) {
      throw new Error('Missing restored project binding')
    }
    expect(detail.group).toMatchObject({
      repoId: 'folder',
      workspaceId: 'folder::project',
      repoPath: tempDir,
      baseBranch: ''
    })
    expect(
      await prepareGroupWorktreeMerge(detail, { groupId: group.id, useIntegrationBranch: true })
    ).toEqual({
      targetBranch: '',
      createdIntegrationBranch: false,
      worktreePath: tempDir,
      branchesToMerge: []
    })
  })

  it('persists Bot-style agent profiles (e.g. claude1 DeepSeek, claude2 GLM), groups, tasks, model switches, and attachments across restart', async () => {
    const p1 = db.createProfile({
      handle: 'claude1',
      displayName: 'Claude1 (DeepSeek)',
      avatar: '\u{1F433}',
      systemPrompt: '负责后端接口开发',
      baseAgent: 'claude',
      defaultModel: 'deepseek-v4.1-flash[1m]',
      effort: 'high',
      permissionMode: 'default',
      envOverrides: {
        ANTHROPIC_BASE_URL: 'https://opencode.ai/zen/go',
        ANTHROPIC_API_KEY: 'fake-deepseek-key',
        ANTHROPIC_MODEL: 'deepseek-v4.1-flash[1m]'
      }
    })
    const p2 = db.createProfile({
      handle: 'claude2',
      displayName: 'Claude2 (GLM)',
      avatar: '\u26A1',
      baseAgent: 'claude',
      defaultModel: 'glm-4.7',
      effort: 'max',
      envOverrides: {
        ANTHROPIC_BASE_URL: 'https://open.bigmodel.cn/api/anthropic',
        ANTHROPIC_API_KEY: 'fake-glm-key',
        ANTHROPIC_MODEL: 'glm-4.7'
      }
    })
    expect(db.listProfiles().map((p) => p.handle)).toEqual(['claude1', 'claude2'])

    const g1 = db.createGroup({
      title: '第一次集合任务',
      workspaceId: 'ws-1',
      repoId: 'repo-1',
      repoPath: 'C:/code/context-dictate',
      baseBranch: 'main',
      masterAgent: p1.handle
    })
    const g2 = db.createGroup({
      title: '第二次集合任务',
      workspaceId: 'ws-1',
      repoId: 'repo-1',
      repoPath: 'C:/code/context-dictate',
      baseBranch: 'main',
      masterAgent: p2.handle
    })

    expect(db.listGroups()).toHaveLength(2)
    expect(db.listGroups('第二次').map((g) => g.id)).toEqual([g2.id])

    const attachment = await saveTaskConsoleAttachment(tempDir, {
      groupId: g1.id,
      fileName: 'ui-mock.png',
      mimeType: 'image/png',
      base64Data: 'data:image/png;base64,iVBORw0KGgo='
    })
    expect(existsSync(attachment.localPath)).toBe(true)

    const task = db.createTask({
      groupId: g1.id,
      alias: 'claude1-0001',
      agent: 'claude',
      profileId: p1.id,
      model: p1.defaultModel,
      effort: 'high',
      title: 'claude1-0001 · 实现登录校验',
      prompt: '实现登录校验',
      branchName: 'tc/g1/claude1-0001',
      worktreePath: 'C:/code/context-dictate-wt-1',
      tabId: 'tab-1'
    })

    db.appendMessage({
      groupId: g1.id,
      senderKind: 'user',
      senderAlias: 'user',
      targetAlias: 'claude1-0001',
      content: '@claude1 实现登录校验',
      attachments: [attachment],
      taskId: task.id
    })

    // Escalate model mid-task to flagship model
    db.updateTask(task.id, {
      model: 'claude-opus-4-6',
      effort: 'max',
      status: 'completed',
      lastSummary: '切旗舰模型后已完成登录校验并补充测试'
    })

    db.saveRoutingConfig({
      suggestAgent: 'claude',
      suggestModel: 'claude-opus-4-6',
      autoAgent: 'claude1',
      autoModel: 'deepseek-v4.1-flash[1m]'
    })

    // Simulate Orca restart
    db.close()
    db = openTaskConsoleDatabase(tempDir)

    expect(db.getRoutingConfig()).toEqual({
      suggestAgent: 'claude',
      suggestModel: 'claude-opus-4-6',
      autoAgent: 'claude1',
      autoModel: 'deepseek-v4.1-flash[1m]'
    })
    expect(db.listProfiles()).toHaveLength(2)
    expect(db.listProfiles()[0].envOverrides.ANTHROPIC_MODEL).toBe('deepseek-v4.1-flash[1m]')

    const detail = db.getGroupDetail(g1.id)
    expect(detail).not.toBeNull()
    expect(detail?.tasks).toHaveLength(1)
    expect(detail?.tasks[0].alias).toBe('claude1-0001')
    expect(detail?.tasks[0].model).toBe('claude-opus-4-6')
    expect(detail?.tasks[0].effort).toBe('max')
    expect(detail?.tasks[0].status).toBe('completed')
    expect(detail?.messages).toHaveLength(1)
    expect(detail?.messages[0].attachments[0].fileName).toBe('ui-mock.png')
    const storedAttachment = detail?.messages[0].attachments[0]
    expect(storedAttachment?.previewDataUrl).toBeUndefined()
    if (!storedAttachment) {
      throw new Error('Image metadata did not survive reopening the database')
    }
    const preview = await loadTaskConsoleAttachmentPreview(tempDir, g1.id, storedAttachment)
    expect(preview.previewDataUrl).toBe('data:image/png;base64,iVBORw0KGgo=')
    expect(detail?.group.masterModel).toBeNull()
    expect(detail?.group.masterEffort).toBeNull()
    db.updateGroup(g1.id, { masterModel: 'deepseek-v4-pro', masterEffort: 'max' })
    db.close()
    db = openTaskConsoleDatabase(tempDir)
    expect(db.getGroupDetail(g1.id)?.group).toMatchObject({
      masterModel: 'deepseek-v4-pro',
      masterEffort: 'max'
    })
    expect(db.listGroups('claude1-0001').map((g) => g.id)).toEqual([g1.id])
  })

  it('persists bundled/custom avatars and preserves older emoji profiles', async () => {
    const input = {
      handle: 'artist',
      displayName: 'Artist',
      baseAgent: 'codex',
      defaultModel: 'gpt'
    }
    const profile = db.createProfile(input)
    expect(profile.avatar).toBe('mascot:A1')
    expect(db.updateProfile(profile.id, { avatar: 'mascot:F1' })?.avatar).toBe('mascot:F1')
    const legacy = db.createProfile({ ...input, handle: 'legacy', avatar: '\u{1F433}' })
    const data =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAIAAAACACAAAAADmVT4XAAAAJklEQVR4nO3BAQEAAACCIP+vbkhAAQAAAAAAAAAAAAAAAAAAAO8GQIAAAfnHrWYAAAAASUVORK5CYII='
    const saved = await saveWithTaskConsoleAvatar(tempDir, { avatar: data }, async (patch) =>
      db.updateProfile(profile.id, patch)
    )
    expect(saved?.avatar).toMatch(/^upload:/)
    if (!saved) {
      throw new Error('Profile was not updated')
    }
    const files = readdirSync(join(tempDir, 'avatars'))
    expect(files).toEqual([`${saved.avatar.slice('upload:'.length)}.png`])
    expect(await readTaskConsoleAvatar(tempDir, saved.avatar)).toBe(data)
    expect(await readTaskConsoleAvatar(tempDir, 'upload:../../other-secret')).toBeNull()
    expect(await readTaskConsoleAvatar(tempDir, 'file:///tmp/test.png')).toBeNull()
    await expect(
      saveWithTaskConsoleAvatar(tempDir, { avatar: data }, async () => null)
    ).resolves.toBeNull()
    expect(readdirSync(join(tempDir, 'avatars'))).toEqual(files)
    db.close()
    db = openTaskConsoleDatabase(tempDir)
    expect(db.listProfiles().find((p) => p.id === profile.id)?.avatar).toBe(saved.avatar)
    expect(await readTaskConsoleAvatar(tempDir, saved.avatar)).toBe(data)
    expect(db.updateProfile(legacy.id, { displayName: 'Legacy' })?.avatar).toBe('\u{1F433}')
    expect(db.updateProfile(profile.id, { avatar: 'mascot:F1' })?.avatar).toBe('mascot:F1')
    for (const avatar of [
      'https://example.com/evil.svg',
      'data:image/svg+xml;base64,PHN2Zy8+',
      'data:image/png;base64,PHN2Zy8+',
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAAAAABX3VL4AAAAC0lEQVR4nGNgAAEAAAYAAf6MZ8gAAAAASUVORK5CYII=',
      `data:image/png;base64,${'a'.repeat(96 * 1024 + 4)}`
    ]) {
      await expect(
        saveWithTaskConsoleAvatar(tempDir, { avatar }, async (patch) =>
          db.updateProfile(profile.id, patch)
        )
      ).rejects.toThrow('Invalid Task Console avatar')
    }
    expect(db.listProfiles().find((p) => p.id === profile.id)?.avatar).toBe('mascot:F1')
  })

  it('pins independent gateway credentials and account homes across edits and restart', () => {
    const deepseek = db.createProfile({
      handle: 'claude1',
      displayName: 'Claude1 (DeepSeek)',
      baseAgent: 'claude',
      defaultModel: 'deepseek-v4.1-flash[1m]',
      envOverrides: {
        ANTHROPIC_BASE_URL: 'https://api.deepseek.com/anthropic',
        ANTHROPIC_API_KEY: 'sk-ds',
        ANTHROPIC_MODEL: 'deepseek-v4.1-flash[1m]',
        CLAUDE_CODE_SUBAGENT_MODEL: 'deepseek-v4.1-flash[1m]'
      }
    })
    const glm = db.createProfile({
      handle: 'claude2',
      displayName: 'Claude2 (GLM)',
      baseAgent: 'claude',
      defaultModel: 'glm-4.7',
      envOverrides: {
        ANTHROPIC_BASE_URL: 'https://open.bigmodel.cn/api/anthropic',
        ANTHROPIC_API_KEY: 'sk-glm'
      }
    })
    const configDir = join(tempDir, 'claude-account')
    const withConfigDir = db.createProfile({
      handle: 'claude3',
      displayName: 'Claude3 (Custom Dir)',
      baseAgent: 'claude',
      defaultModel: 'claude-sonnet-4-6',
      envOverrides: {
        CLAUDE_CONFIG_DIR: configDir
      }
    })

    expect(() =>
      db.updateProfile(withConfigDir.id, {
        envOverrides: { ANTHROPIC_BASE_URL: 'https://gateway.example.invalid' }
      })
    ).toThrow('API Key')
    expect(() => db.bindSessionEnv('ordinary-session-1', deepseek.id)).toThrow('会话 ID')
    db.bindSessionEnv('tc-env-ds-1', deepseek.id)
    db.bindSessionEnv('tc-env-glm-1', glm.id)
    db.bindSessionEnv('tc-env-dir-1', withConfigDir.id)
    expect(() => db.bindSessionEnv('tc-env-ds-1', glm.id)).toThrow('已经绑定')

    // Editing or deleting a profile afterwards must not mutate existing bound sessions.
    db.updateProfile(deepseek.id, {
      envOverrides: {
        ANTHROPIC_BASE_URL: 'https://changed.example.com',
        ANTHROPIC_API_KEY: 'sk-ds-rotated'
      }
    })
    db.bindSessionEnv('tc-env-ds-1', deepseek.id)
    db.bindSessionEnv('tc-env-ds-2', deepseek.id)
    db.deleteProfile(glm.id)

    db.close()
    db = openTaskConsoleDatabase(tempDir)

    expect(db.getSessionEnvOverrides('tc-env-ds-1')).toEqual({
      ANTHROPIC_BASE_URL: 'https://api.deepseek.com/anthropic',
      ANTHROPIC_API_KEY: 'sk-ds',
      ANTHROPIC_MODEL: 'deepseek-v4.1-flash[1m]',
      CLAUDE_CODE_SUBAGENT_MODEL: 'deepseek-v4.1-flash[1m]'
    })
    expect(db.getSessionEnvOverrides('tc-env-glm-1')).toEqual({
      ANTHROPIC_BASE_URL: 'https://open.bigmodel.cn/api/anthropic',
      ANTHROPIC_API_KEY: 'sk-glm'
    })
    expect(db.getSessionEnvOverrides('tc-env-dir-1')).toEqual({ CLAUDE_CONFIG_DIR: configDir })
    expect(db.getSessionEnvOverrides('tc-env-ds-2')).toEqual({
      ANTHROPIC_BASE_URL: 'https://changed.example.com',
      ANTHROPIC_API_KEY: 'sk-ds-rotated'
    })
    expect(db.getSessionEnvOverrides('tc-env-unknown')).toBeNull()
  })

  it('persists per-group overview workflow snapshot and overview routing defaults across restart', () => {
    const group = db.createGroup({
      title: 'Overview Group',
      workspaceId: 'ws-overview',
      repoId: 'repo-overview',
      repoPath: '/tmp/repo',
      baseBranch: 'main',
      masterAgent: 'codex'
    })
    db.saveRoutingConfig({
      overviewProfileId: 'agent:dsh',
      overviewAutoRefresh: true,
      aiGitInitAgent: 'codex',
      aiGitInitModel: 'gpt-5.4-mini'
    })
    const saved = db.saveWorkflow({
      groupId: group.id,
      kind: 'overview',
      expectedRevision: 0,
      value: {
        headline: '整体推进顺利',
        highlights: ['@dsh0001 已完成'],
        risks: [],
        nextSteps: ['合并分支'],
        generatedAt: 1700000000000,
        sourceDigest: 'v1_test_1',
        selectionId: 'agent:dsh',
        modelLabel: 'dsh · deepseek-v4.1-flash',
        harness: 'dsh',
        taskCount: 1
      }
    })
    expect(saved.revision).toBe(1)

    db.close()
    db = openTaskConsoleDatabase(tempDir)

    const routing = db.getRoutingConfig()
    expect(routing.overviewProfileId).toBe('agent:dsh')
    expect(routing.overviewAutoRefresh).toBe(true)
    expect(routing.aiGitInitAgent).toBe('codex')
    expect(routing.aiGitInitModel).toBe('gpt-5.4-mini')
    const loaded = db.getWorkflow({ groupId: group.id, kind: 'overview' })
    expect(loaded?.revision).toBe(1)
    expect(loaded?.value).toMatchObject({ headline: '整体推进顺利' })
  })
})
