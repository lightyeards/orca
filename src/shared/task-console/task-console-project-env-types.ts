export type TaskConsoleProjectEnvIssue =
  | 'git-missing'
  | 'not-git-repo'
  | 'no-initial-commit'
  | 'base-branch-missing'
  | 'git-tree-unreadable'
  | 'folder-registration'
  | 'group-unbound'
  | 'check-failed'

export type TaskConsoleProjectEnvStatus = {
  repoId: string
  repoPath: string
  gitAvailable: boolean
  isGitRepo: boolean
  hasInitialCommit: boolean
  branch: string
  repoKind: 'git' | 'folder'
  worktreeReady: boolean
  nestedRepos?: { path: string; relativePath: string; branch: string }[]
  hasNestedGit?: boolean
  issues: TaskConsoleProjectEnvIssue[]
  detail?: string
}
