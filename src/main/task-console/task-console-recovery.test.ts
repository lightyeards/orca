import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { openTaskConsoleDatabase, type TaskConsoleDatabase } from './task-console-db'

describe('Task console recovery and archive deletion', () => {
  let root: string, db: TaskConsoleDatabase, groupId: string
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'orca-recovery-'))
    db = openTaskConsoleDatabase(root)
    groupId = db.createGroup({
      title: 'Demo',
      repoId: 'repo',
      repoPath: root,
      workspaceId: 'workspace',
      masterAgent: 'claude',
      baseBranch: 'main'
    }).id
  })
  afterEach(() => {
    db.close()
    rmSync(root, { recursive: true, force: true })
  })
  function input() {
    return {
      groupId,
      agent: 'claude',
      alias: 'claude0001',
      title: 'Review',
      prompt: 'diagnose',
      tabId: 'tab-one'
    }
  }
  it('claims an archived pre-session failure exactly once and can convert it to read-only', () => {
    const task = db.createTask(input())
    const failed = db.updateTask(task.id, { status: 'error', errorMessage: 'unable to read tree' })
    expect(db.setTaskArchived(groupId, task.id, true)).toBe(true)
    const args = {
      groupId,
      taskId: task.id,
      expectedUpdatedAt: failed?.updatedAt ?? 0,
      checkOnly: true
    }
    expect(db.recoverTask({ ...args, groupId: 'other' })).toBeNull()
    expect(db.recoverTask({ ...args, expectedUpdatedAt: 0 })).toBeNull()
    expect(db.recoverTask(args)).toMatchObject({
      id: task.id,
      alias: task.alias,
      status: 'running',
      archived: false,
      errorMessage: null,
      taskKind: 'reference'
    })
    expect(db.recoverTask(args)).toBeNull()
    expect(db.listGroupTasks(groupId)).toHaveLength(1)
    expect(db.listGroupTasks(groupId)[0]).toMatchObject({ taskKind: 'reference', archived: false })
  })
  it('keeps the workspace and rejects stale events from the previous session', () => {
    const task = db.createTask(input())
    const failed = db.updateTask(task.id, { status: 'error', worktreeId: 'wt', sessionId: 'old' })
    const args = {
      groupId,
      taskId: task.id,
      expectedUpdatedAt: failed?.updatedAt ?? 0,
      checkOnly: false
    }
    expect(db.recoverTask({ ...args, checkOnly: true })).toBeNull()
    expect(db.recoverTask(args)).toMatchObject({
      worktreeId: 'wt',
      sessionId: null,
      tokenHistory: { previousSessionIds: ['old'] }
    })
    expect(db.updateTask(task.id, { status: 'error' }, 'old')).toBeNull()
  })
  it('deletes only archived terminal tasks and linked messages, preserving aliases after restart', () => {
    const task = db.createTask(input())
    const msg = { groupId, senderKind: 'user' as const, senderAlias: 'user', content: 'input' }
    db.appendMessage({ ...msg, taskId: task.id })
    const keep = db.appendMessage(msg)
    expect(db.deleteArchivedTask(groupId, task.id)).toBe(false)
    db.updateTask(task.id, { status: 'completed' })
    expect(db.deleteArchivedTask(groupId, task.id)).toBe(false)
    db.setTaskArchived(groupId, task.id, true)
    expect(db.deleteArchivedTask('other', task.id)).toBe(false)
    expect(db.deleteArchivedTask(groupId, task.id)).toBe(true)
    expect(db.deleteArchivedTask(groupId, task.id)).toBe(false)
    expect(() => db.appendMessage({ ...msg, taskId: task.id })).toThrow()
    db.close()
    db = openTaskConsoleDatabase(root)
    expect(db.getGroupDetail(groupId)).toMatchObject({ tasks: [], messages: [keep] })
    expect(db.createTask(input()).alias).toBe('claude0002')
  })
  it('does not replay a deleted plan dispatch', () => {
    const params = {
      ...input(),
      profileId: 'p',
      plannedAliasHandle: 'claude',
      dispatchKey: 'plan:1'
    }
    const task = db.createTask(params)
    db.updateTask(task.id, { status: 'error' })
    db.setTaskArchived(groupId, task.id, true)
    expect(db.deleteArchivedTask(groupId, task.id)).toBe(true)
    expect(() => db.createTask(params)).toThrow()
    expect(db.createTask({ ...params, dispatchKey: 'plan:2' }).alias).toBe('claude0002')
  })
})
