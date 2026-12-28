import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { Store } from '../persistence/loading-store/store'
import {
  captureAiGitInitSnapshot,
  inspectAiGitInitRollback,
  rollbackAiGitInit
} from './task-console-git-init-rollback'

describe('task-console-git-init-rollback', () => {
  const createdDirs: string[] = []

  afterEach(async () => {
    for (const dir of createdDirs.splice(0)) {
      await rollbackAiGitInit({ repoId: 'cleanup', repoPath: dir, clearOnly: true })
      await rm(dir, { recursive: true, force: true }).catch(() => {})
    }
  })

  it('reports no changes when nothing on disk changed, and deletes newly created .git and .gitignore on rollback', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'orca-tc-rollback-new-'))
    createdDirs.push(dir)
    await writeFile(join(dir, 'README.md'), '# Keep me\n', 'utf-8')

    await captureAiGitInitSnapshot({ repoId: 'repo-1', repoPath: dir })
    expect(await inspectAiGitInitRollback({ repoId: 'repo-1', repoPath: dir })).toEqual({
      hasChanges: false,
      changes: []
    })

    // Simulate agent writing .gitignore and running git init
    await mkdir(join(dir, '.git'), { recursive: true })
    await writeFile(join(dir, '.git', 'HEAD'), 'ref: refs/heads/main\n', 'utf-8')
    await writeFile(join(dir, '.gitignore'), 'node_modules/\n', 'utf-8')

    // Re-capturing on retry must preserve the original baseline rather than accepting partial edits.
    await captureAiGitInitSnapshot({ repoId: 'repo-1', repoPath: dir })

    expect(await inspectAiGitInitRollback({ repoId: 'repo-1', repoPath: dir })).toEqual({
      hasChanges: true,
      changes: [
        { path: '.git/', kind: 'created' },
        { path: '.gitignore', kind: 'created' }
      ]
    })

    const result = await rollbackAiGitInit({ repoId: 'repo-1', repoPath: dir })
    expect(result).toEqual({
      rolledBack: true,
      reverted: [
        { path: '.git/', kind: 'created' },
        { path: '.gitignore', kind: 'created' }
      ]
    })
    expect(existsSync(join(dir, '.git'))).toBe(false)
    expect(existsSync(join(dir, '.gitignore'))).toBe(false)
    expect(await readFile(join(dir, 'README.md'), 'utf-8')).toBe('# Keep me\n')
  })

  it('never deletes a pre-existing .git directory and restores pre-existing .gitignore content byte-for-byte', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'orca-tc-rollback-existing-'))
    createdDirs.push(dir)
    await mkdir(join(dir, '.git'), { recursive: true })
    await writeFile(join(dir, '.git', 'config'), '[core]\n\trepositoryformatversion = 0\n', 'utf-8')
    const originalGitignore = '.env\r\ndist/\r\n'
    await writeFile(join(dir, '.gitignore'), originalGitignore, 'utf-8')

    await captureAiGitInitSnapshot({ repoId: 'repo-2', repoPath: dir })

    // Agent appends rules to .gitignore
    await writeFile(join(dir, '.gitignore'), `${originalGitignore}outputs/\n`, 'utf-8')
    expect(await inspectAiGitInitRollback({ repoId: 'repo-2', repoPath: dir })).toEqual({
      hasChanges: true,
      changes: [{ path: '.gitignore', kind: 'modified' }]
    })

    // Also works if agent deleted the original .gitignore
    await rm(join(dir, '.gitignore'))
    expect(await inspectAiGitInitRollback({ repoId: 'repo-2', repoPath: dir })).toEqual({
      hasChanges: true,
      changes: [{ path: '.gitignore', kind: 'modified' }]
    })

    const result = await rollbackAiGitInit({ repoId: 'repo-2', repoPath: dir })
    expect(result).toEqual({
      rolledBack: true,
      reverted: [{ path: '.gitignore', kind: 'modified' }]
    })
    expect(existsSync(join(dir, '.git', 'config'))).toBe(true)
    expect(await readFile(join(dir, '.gitignore'), 'utf-8')).toBe(originalGitignore)
  })

  it('refuses unregistered repository paths when store validation is active', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'orca-tc-rollback-unreg-'))
    createdDirs.push(dir)
    const emptyStore = { getRepo: () => undefined } as unknown as Store

    expect(
      await captureAiGitInitSnapshot({ store: emptyStore, repoId: 'unknown', repoPath: dir })
    ).toEqual({ captured: false })
    const result = await rollbackAiGitInit({
      store: emptyStore,
      repoId: 'unknown',
      repoPath: dir
    })
    expect(result.rolledBack).toBe(false)
    expect(result.error).toBeTruthy()
  })
})
