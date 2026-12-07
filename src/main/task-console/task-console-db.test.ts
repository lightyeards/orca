import { mkdtempSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { TaskConsoleDatabase } from './task-console-db'
import { saveTaskConsoleAttachment } from './task-console-attachments'

describe('TaskConsoleDatabase & Attachments', () => {
  let tempDir: string
  let db: TaskConsoleDatabase

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'orca-task-console-test-'))
    db = new TaskConsoleDatabase(tempDir)
  })

  afterEach(() => {
    db.close()
    rmSync(tempDir, { recursive: true, force: true })
  })

  it('persists groups, multiple groups bound to the same workspace, tasks, messages, and attachments across restart', () => {
    const g1 = db.createGroup({
      title: '第一次集合任务',
      workspaceId: 'ws-1',
      repoId: 'repo-1',
      repoPath: 'C:/code/context-dictate',
      baseBranch: 'main',
      masterAgent: 'claude'
    })
    const g2 = db.createGroup({
      title: '第二次集合任务',
      workspaceId: 'ws-1',
      repoId: 'repo-1',
      repoPath: 'C:/code/context-dictate',
      baseBranch: 'main',
      masterAgent: 'codex'
    })

    expect(db.listGroups()).toHaveLength(2)
    expect(db.listGroups('第二次').map((g) => g.id)).toEqual([g2.id])

    const attachment = saveTaskConsoleAttachment(tempDir, {
      groupId: g1.id,
      fileName: 'ui-mock.png',
      mimeType: 'image/png',
      base64Data: 'data:image/png;base64,iVBORw0KGgo='
    })
    expect(existsSync(attachment.localPath)).toBe(true)

    const task = db.createTask({
      groupId: g1.id,
      alias: 'claude0001',
      agent: 'claude',
      title: 'claude0001 · 实现登录校验',
      prompt: '实现登录校验',
      branchName: 'tc/g1/claude0001',
      worktreePath: 'C:/code/context-dictate-wt-1',
      tabId: 'tab-1'
    })

    db.appendMessage({
      groupId: g1.id,
      senderKind: 'user',
      senderAlias: 'user',
      targetAlias: 'claude0001',
      content: '@claude 实现登录校验',
      attachments: [attachment],
      taskId: task.id
    })

    db.updateTask(task.id, { status: 'completed', lastSummary: '已完成登录校验并补充测试' })

    // Simulate Orca restart by closing and reopening the standalone database
    db.close()
    db = new TaskConsoleDatabase(tempDir)

    const detail = db.getGroupDetail(g1.id)
    expect(detail).not.toBeNull()
    expect(detail?.tasks).toHaveLength(1)
    expect(detail?.tasks[0].alias).toBe('claude0001')
    expect(detail?.tasks[0].status).toBe('completed')
    expect(detail?.messages).toHaveLength(1)
    expect(detail?.messages[0].attachments).toHaveLength(1)
    expect(detail?.messages[0].attachments[0].fileName).toBe('ui-mock.png')

    // Search by task alias
    expect(db.listGroups('claude0001').map((g) => g.id)).toEqual([g1.id])
  })
})
