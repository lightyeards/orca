import {
  LOCAL_EXECUTION_HOST_ID,
  isRepoOnCatalogHost
} from '../../../../shared/execution-host/execution-host'
import { isFolderRepo } from '../../../../shared/repository/repo-kind'
import type { Repo } from '../../../../shared/repository/repo-types'
import type { Worktree } from '../../../../shared/worktree/types'

export type TaskConsoleWorkspaceOption = {
  workspaceId: string
  repoId: string
  repoPath: string
  baseBranch: string
  label: string
}

export function isLocalGitProject(repo: Repo): boolean {
  return !isFolderRepo(repo) && isRepoOnCatalogHost(repo)
}

export function taskConsoleWorkspaceOptions(
  repos: readonly Repo[],
  worktreesByRepo: Readonly<Record<string, readonly Worktree[]>>
): TaskConsoleWorkspaceOption[] {
  return repos.filter(isLocalGitProject).flatMap((repo) =>
    (worktreesByRepo[repo.id] ?? []).flatMap((worktree) => {
      const prefix = 'refs/heads/'
      if (
        (worktree.hostId && worktree.hostId !== LOCAL_EXECUTION_HOST_ID) ||
        worktree.runtimeOwnerEnvironmentId ||
        worktree.isBare ||
        worktree.isArchived ||
        worktree.prunable ||
        worktree.removing ||
        worktree.removalError ||
        !worktree.branch.startsWith(prefix) ||
        worktree.branch.length === prefix.length
      ) {
        return []
      }
      return [
        {
          workspaceId: worktree.id,
          repoId: repo.id,
          repoPath: worktree.path,
          baseBranch: worktree.branch.slice(prefix.length),
          label: `${repo.displayName} / ${worktree.displayName}`
        }
      ]
    })
  )
}
