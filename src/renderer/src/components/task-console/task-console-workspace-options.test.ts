import { expect, it } from 'vitest'
import type { Repo } from '../../../../shared/repository/repo-types'
import { makeWorktree } from '@/store/slices/worktrees/worktree.test-fixture'
import { taskConsoleWorkspaceOptions } from './task-console-workspace-options'

it('offers every usable local checkout without mixing in same-ID remote checkouts', () => {
  const local: Repo = {
    id: 'project',
    path: 'C:\\repo',
    displayName: 'Project',
    badgeColor: '',
    addedAt: 0
  }
  const workspace = makeWorktree({
    id: 'active',
    repoId: local.id,
    path: 'C:\\repo',
    branch: 'refs/heads/feat/active',
    displayName: 'Active'
  })
  const forked = makeWorktree({
    id: 'another',
    repoId: local.id,
    path: 'C:\\repo-alt',
    branch: 'refs/heads/feat/another',
    displayName: 'Another'
  })
  expect(
    taskConsoleWorkspaceOptions(
      [local, { ...local, executionHostId: 'runtime:other' }, { ...local, kind: 'folder' }],
      {
        project: [
          workspace,
          forked,
          { ...workspace, hostId: 'runtime:other' },
          { ...workspace, id: 'remote-shadow', runtimeOwnerEnvironmentId: 'paired-server' },
          { ...workspace, id: 'detached', branch: '' },
          { ...workspace, id: 'unavailable', prunable: true },
          { ...workspace, id: 'deleting', removing: true }
        ]
      }
    )
  ).toEqual([
    {
      workspaceId: 'active',
      repoId: 'project',
      repoPath: 'C:\\repo',
      baseBranch: 'feat/active',
      label: 'Project / Active'
    },
    {
      workspaceId: 'another',
      repoId: 'project',
      repoPath: 'C:\\repo-alt',
      baseBranch: 'feat/another',
      label: 'Project / Another'
    }
  ])
})
