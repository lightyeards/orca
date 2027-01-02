import {
  LOCAL_EXECUTION_HOST_ID,
  isRepoOnCatalogHost
} from '../../../../shared/execution-host/execution-host'
import { isFolderRepo } from '../../../../shared/repository/repo-kind'
import type { Repo } from '../../../../shared/repository/repo-types'
import type { CreateTaskConsoleGroupInput } from '../../../../shared/task-console/task-console-types'
import { getRepoMainWorktreeId, worktreeIdsEqual } from '../../../../shared/worktree/id'
import type { Worktree } from '../../../../shared/worktree/types'

type ProjectBinding = Pick<
  CreateTaskConsoleGroupInput,
  'repoId' | 'repoPath' | 'workspaceId' | 'baseBranch'
>

export function resolveTaskConsoleProjectBinding(
  repo: Repo,
  worktrees: readonly Worktree[],
  options?: { allowUnbornGit?: boolean }
): ProjectBinding | null {
  if (!isRepoOnCatalogHost(repo)) {
    return null
  }
  const rootId = getRepoMainWorktreeId(repo)
  if (isFolderRepo(repo)) {
    return { repoId: repo.id, repoPath: repo.path, workspaceId: rootId, baseBranch: '' }
  }
  const checkouts = worktrees.filter(
    (worktree) =>
      worktree.repoId === repo.id &&
      (!worktree.hostId || worktree.hostId === LOCAL_EXECUTION_HOST_ID) &&
      !worktree.runtimeOwnerEnvironmentId &&
      !worktree.isBare &&
      !worktree.prunable &&
      !worktree.removing &&
      !worktree.removalError
  )
  const checkout =
    checkouts.find((worktree) => worktreeIdsEqual(worktree.id, rootId)) ??
    checkouts.find((worktree) => worktree.isMainWorktree)
  if (!checkout) {
    return options?.allowUnbornGit
      ? { repoId: repo.id, repoPath: repo.path, workspaceId: rootId, baseBranch: '' }
      : null
  }
  if (options?.allowUnbornGit) {
    return { repoId: repo.id, repoPath: checkout.path, workspaceId: checkout.id, baseBranch: '' }
  }
  const prefix = 'refs/heads/'
  const baseBranch =
    (checkout.branch.startsWith(prefix) && checkout.branch.slice(prefix.length)) ||
    (/^(?:[\da-f]{40}|[\da-f]{64})$/i.test(checkout.head) && /[1-9a-f]/i.test(checkout.head)
      ? checkout.head
      : '')
  return baseBranch
    ? { repoId: repo.id, repoPath: checkout.path, workspaceId: checkout.id, baseBranch }
    : null
}
