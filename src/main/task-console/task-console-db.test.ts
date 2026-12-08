import { mkdtempSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openTaskConsoleDatabase, type TaskConsoleDatabase } from './task-console-db'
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

  it('persists Bot-style agent profiles (e.g. claude1 DeepSeek, claude2 GLM), groups, tasks, model switches, and attachments across restart', async () => {
    const p1 = db.createProfile({
      handle: 'claude1',
      displayName: 'Claude1 (DeepSeek)',
      avatar: '🐳',
      systemPrompt: '负责后端接口开发',
      baseAgent: 'claude',
      defaultModel: 'deepseek-v4.1-flash[1m]',
      effort: 'high',
      permissionMode: 'default',
      envOverrides: {
        ANTHROPIC_BASE_URL: 'https://opencode.ai/zen/go',
        ANTHROPIC_MODEL: 'deepseek-v4.1-flash[1m]'
      }
    })
    const p2 = db.createProfile({
      handle: 'claude2',
      displayName: 'Claude2 (GLM)',
      avatar: '⚡',
      baseAgent: 'claude',
      defaultModel: 'glm-4.7',
      effort: 'max',
      envOverrides: {
        ANTHROPIC_BASE_URL: 'https://open.bigmodel.cn/api/anthropic',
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
    expect(db.listGroups('claude1-0001').map((g) => g.id)).toEqual([g1.id])
  })
})
