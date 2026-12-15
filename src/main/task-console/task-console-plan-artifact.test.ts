import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { openTaskConsoleDatabase } from './task-console-db'
import { readTaskConsolePlanArtifact } from './task-console-plan-artifact'

it('hands off a registered task Worktree at its clean commit, never a dirty or changed branch', async () => {
  const root = mkdtempSync(join(tmpdir(), 'orca-plan-ref-'))
  const repo = join(root, 'repo')
  const worktree = join(root, 'task')
  const db = openTaskConsoleDatabase(join(root, 'data'))
  const git = (cwd: string, ...args: string[]): string =>
    execFileSync('git', args, { cwd, stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8' }).trim()
  try {
    git(root, 'init', '--initial-branch=main', repo)
    git(
      repo,
      '-c',
      'user.name=Orca Test',
      '-c',
      'user.email=orca-test@example.invalid',
      'commit',
      '--allow-empty',
      '-m',
      'test fixture'
    )
    git(repo, 'worktree', 'add', '-b', 'plan-task', worktree, 'main')
    const group = db.createGroup({
      title: 'Plan',
      workspaceId: 'workspace',
      repoId: 'repo',
      repoPath: repo,
      baseBranch: 'main',
      masterAgent: 'claude'
    })
    const task = db.createTask({
      groupId: group.id,
      alias: 'claude0001',
      agent: 'claude',
      title: 'Task',
      prompt: 'Produce a change',
      tabId: 'tab',
      worktreePath: worktree,
      worktreeId: 'task-wt',
      branchName: 'plan-task',
      sessionId: 'session'
    })
    const read = async (): Promise<Awaited<ReturnType<typeof readTaskConsolePlanArtifact>>> => {
      const detail = db.getGroupDetail(group.id)
      if (!detail) {
        throw new Error('Missing fixture group')
      }
      return readTaskConsolePlanArtifact(detail, task.id)
    }
    await expect(read()).rejects.toThrow('任务尚未正常结束')
    db.updateTask(task.id, { status: 'completed' })
    writeFileSync(join(worktree, 'output.txt'), 'result')
    await expect(read()).rejects.toThrow('提交要交接的改动')
    git(worktree, 'add', 'output.txt')
    git(
      worktree,
      '-c',
      'user.name=Orca Test',
      '-c',
      'user.email=orca-test@example.invalid',
      'commit',
      '-m',
      'produce artifact'
    )
    const commit = git(worktree, 'rev-parse', 'HEAD')
    expect(commit).not.toBe(git(repo, 'rev-parse', 'HEAD'))
    await expect(read()).resolves.toEqual({ worktreeId: 'task-wt', commit })
    git(worktree, 'switch', '-c', 'unrelated')
    await expect(read()).rejects.toThrow('Worktree 分支已变化')
  } finally {
    db.close()
    rmSync(root, { recursive: true, force: true })
  }
})
