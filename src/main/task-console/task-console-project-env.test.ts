import { mkdir, mkdtemp, realpath, rm, truncate, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { TaskConsoleGroup } from '../../shared/task-console/task-console-types'
import { gitExecFileAsync } from '../git/command-runner/git-exec-file'
import { inspectTaskConsoleProjectEnv, setupTaskConsoleGitEnv } from './task-console-project-env'

describe('task-console-project-env', () => {
  const createdDirs: string[] = []

  afterEach(async () => {
    for (const dir of createdDirs.splice(0)) {
      await rm(dir, { recursive: true, force: true }).catch(() => {})
    }
  })

  it('detects a plain non-git folder and initializes Git + initial commit so worktrees become ready', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'orca-tc-env-'))
    createdDirs.push(dir)
    await writeFile(join(dir, 'README.md'), '# Sample project\n', 'utf-8')

    const before = await inspectTaskConsoleProjectEnv({
      repoId: 'repo-1',
      repoPath: dir
    })
    expect(before.gitAvailable).toBe(true)
    expect(before.isGitRepo).toBe(false)
    expect(before.worktreeReady).toBe(false)
    expect(before.issues).toContain('not-git-repo')

    const result = await setupTaskConsoleGitEnv({
      repoId: 'repo-1',
      repoPath: dir
    })
    expect(result.error).toBeUndefined()
    expect(result.initializedGit).toBe(true)
    expect(result.createdInitialCommit).toBe(true)
    expect(result.status.isGitRepo).toBe(true)
    expect(result.status.hasInitialCommit).toBe(true)
    expect(result.status.branch).toBeTruthy()
    expect(result.status.worktreeReady).toBe(true)
  })

  it('keeps workspace scripts and child repositories out of an unborn parent index', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'orca-tc-workspace-'))
    createdDirs.push(dir)
    const child = join(dir, 'projects', 'app')
    await mkdir(child, { recursive: true })
    await writeFile(join(dir, 'build.ps1'), 'echo workspace')
    await writeFile(join(child, 'README.md'), 'app')
    const ready = await setupTaskConsoleGitEnv({ repoId: 'app', repoPath: child })
    const target = { repoId: 'workspace', repoPath: dir }
    expect((await setupTaskConsoleGitEnv(target)).initializedGit).toBe(false)
    await gitExecFileAsync(['init'], { cwd: dir, hostGit: true })
    const result = await setupTaskConsoleGitEnv(target)
    expect(result.status.nestedRepos).toEqual([
      {
        path: process.platform === 'win32' ? await realpath(child) : child,
        relativePath: 'projects/app',
        branch: ready.status.branch
      }
    ])
    expect(result.createdInitialCommit).toBe(false)
    expect((await gitExecFileAsync(['ls-files'], { cwd: dir, hostGit: true })).stdout).toBe('')
  })

  it('stops before staging oversized initial files and respects gitignore', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'orca-tc-large-'))
    createdDirs.push(dir)
    const file = join(dir, 'installer.bin')
    await writeFile(file, '')
    await truncate(file, 256 * 1024 * 1024 + 1)
    const target = { repoId: 'large', repoPath: dir }
    await expect(setupTaskConsoleGitEnv(target)).rejects.toThrow('256 MiB')
    expect((await gitExecFileAsync(['ls-files'], { cwd: dir, hostGit: true })).stdout).toBe('')
    await writeFile(join(dir, '.gitignore'), 'installer.bin\n')
    expect((await setupTaskConsoleGitEnv(target)).createdInitialCommit).toBe(true)
  })

  it('detects missing group base branches and unreadable Git tree objects before dispatch', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'orca-tc-env-corrupt-'))
    createdDirs.push(dir)
    await mkdir(join(dir, 'nested'), { recursive: true })
    await writeFile(join(dir, 'nested', 'file.txt'), 'hello\n', 'utf-8')

    const setup = await setupTaskConsoleGitEnv({ repoId: 'repo-2', repoPath: dir })
    expect(setup.status.worktreeReady).toBe(true)

    const missingBranch = await inspectTaskConsoleProjectEnv({
      repoId: 'repo-2',
      repoPath: dir,
      group: {
        id: 'tcg_1',
        title: 'Test',
        repoId: 'repo-2',
        repoPath: dir,
        workspaceId: 'ws-1',
        baseBranch: 'deleted-branch-name',
        masterAgent: 'claude',
        masterModel: null,
        masterEffort: null,
        masterSessionId: null,
        createdAt: 0,
        updatedAt: 0
      }
    })
    expect(missingBranch.worktreeReady).toBe(false)
    expect(missingBranch.issues).toContain('base-branch-missing')
    expect(missingBranch.detail).toBe('deleted-branch-name')

    const nestedTreeOid = (
      await gitExecFileAsync(['rev-parse', 'HEAD:nested'], { cwd: dir, hostGit: true })
    ).stdout.trim()
    await rm(join(dir, '.git', 'objects', nestedTreeOid.slice(0, 2), nestedTreeOid.slice(2)), {
      force: true
    })

    const corrupt = await inspectTaskConsoleProjectEnv({
      repoId: 'repo-2',
      repoPath: dir
    })
    expect(corrupt.worktreeReady).toBe(false)
    expect(corrupt.issues).toContain('git-tree-unreadable')
    expect(corrupt.detail).toContain(nestedTreeOid)

    const refusedSetup = await setupTaskConsoleGitEnv({ repoId: 'repo-2', repoPath: dir })
    expect(refusedSetup.error).toBeTruthy()
    expect(refusedSetup.status.worktreeReady).toBe(false)
  })

  it('auto-binds unbound collections for the same repo without overwriting already-bound or other-repo collections', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'orca-tc-env-bind-'))
    createdDirs.push(dir)
    await writeFile(join(dir, 'README.md'), '# Mid-init collection\n', 'utf-8')
    const resolvedDir = process.platform === 'win32' ? await realpath(dir) : dir

    const makeGroup = (
      id: string,
      repoId: string,
      repoPath: string,
      baseBranch: string
    ): TaskConsoleGroup => ({
      id,
      title: id,
      repoId,
      repoPath,
      workspaceId: `${repoId}::${repoPath}`,
      baseBranch,
      masterAgent: 'claude',
      masterModel: null,
      masterEffort: null,
      masterSessionId: null,
      createdAt: 0,
      updatedAt: 0
    })

    const groups = new Map([
      ['tcg_unbound_id', makeGroup('tcg_unbound_id', 'repo-bind', dir, '')],
      [
        'tcg_unbound_path',
        makeGroup('tcg_unbound_path', 'repo-alias', `${resolvedDir.replace(/\\/g, '/')}/`, '')
      ],
      ['tcg_bound', makeGroup('tcg_bound', 'repo-bind', dir, 'custom-branch')],
      ['tcg_other', makeGroup('tcg_other', 'repo-other', join(dir, 'other'), '')]
    ])

    const result = await setupTaskConsoleGitEnv({
      repoId: 'repo-bind',
      repoPath: dir,
      listGroups: async () => [...groups.values()],
      updateGroup: async (groupId, patch) => {
        const current = groups.get(groupId)
        if (!current) {
          return null
        }
        const next = { ...current, ...patch }
        groups.set(groupId, next)
        return next
      }
    })

    expect(result.error).toBeUndefined()
    expect(result.updatedGroups?.map((g) => g.id).sort()).toEqual([
      'tcg_unbound_id',
      'tcg_unbound_path'
    ])
    expect(groups.get('tcg_unbound_id')?.baseBranch).toBe(result.status.branch)
    expect(groups.get('tcg_unbound_path')?.baseBranch).toBe(result.status.branch)
    expect(groups.get('tcg_bound')?.baseBranch).toBe('custom-branch')
    expect(groups.get('tcg_other')?.baseBranch).toBe('')

    const after = await inspectTaskConsoleProjectEnv({
      repoId: 'repo-bind',
      repoPath: dir,
      group: groups.get('tcg_unbound_id')
    })
    expect(after.worktreeReady).toBe(true)
    expect(after.issues).toEqual([])
  })
})
