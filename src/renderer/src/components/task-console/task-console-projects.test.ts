import { expect, it } from 'vitest'
import type { Repo } from '../../../../shared/repository/repo-types'
import { makeWorktree } from '@/store/slices/worktrees/worktree.test-fixture'
import { resolveTaskConsoleProjectBinding } from './task-console-projects'

const project: Repo = {
  id: 'project',
  path: 'D:\\Projects',
  displayName: 'Projects',
  badgeColor: '',
  addedAt: 0
}

it('binds a folder project to its own workspace without a Git catalog or branch', () => {
  expect(resolveTaskConsoleProjectBinding({ ...project, kind: 'folder' }, [])).toEqual({
    repoId: 'project',
    repoPath: 'D:\\Projects',
    workspaceId: 'project::D:\\Projects',
    baseBranch: ''
  })
})

it('binds a detached Git project checkout even when it has other local or remote worktrees', () => {
  const head = 'a7c34ce6dee7d68de0e53ca9a55bd808c09fd8f0'
  const checkout = makeWorktree({
    id: 'project::D:/Projects',
    repoId: 'project',
    path: 'D:/Projects',
    branch: '',
    head,
    isMainWorktree: true
  })
  const child = makeWorktree({
    id: 'project::D:/Task',
    repoId: 'project',
    path: 'D:/Task',
    branch: 'refs/heads/feature',
    isMainWorktree: false
  })
  expect(
    resolveTaskConsoleProjectBinding(project, [
      { ...checkout, hostId: 'runtime:other', branch: 'refs/heads/other' },
      child,
      checkout
    ])
  ).toEqual({
    repoId: 'project',
    repoPath: 'D:/Projects',
    workspaceId: 'project::D:/Projects',
    baseBranch: head
  })
})

it('binds an unborn Git repository without a branch when allowUnbornGit is set', () => {
  const unborn = makeWorktree({
    id: 'project::D:/Projects',
    repoId: 'project',
    path: 'D:/Projects',
    branch: '',
    head: '',
    isMainWorktree: true
  })
  expect(resolveTaskConsoleProjectBinding(project, [unborn])).toBeNull()
  expect(resolveTaskConsoleProjectBinding(project, [unborn], { allowUnbornGit: true })).toEqual({
    repoId: 'project',
    repoPath: 'D:/Projects',
    workspaceId: 'project::D:/Projects',
    baseBranch: ''
  })
  expect(resolveTaskConsoleProjectBinding(project, [], { allowUnbornGit: true })).toEqual({
    repoId: 'project',
    repoPath: 'D:\\Projects',
    workspaceId: 'project::D:/Projects',
    baseBranch: ''
  })
})
