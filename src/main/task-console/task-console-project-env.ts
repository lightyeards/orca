import {
  readGitHeadState,
  hasGitIdentity,
  verifyWorktreeStartPoint,
  inspectNestedProjects,
  checkInitialFiles
} from './task-console-project-git'
import type { Store } from '../persistence/loading-store/store'
import { gitExecFileAsync } from '../git/command-runner/git-exec-file'
import { probeLocalGitAvailability } from '../ipc/repos/repo-creation-handlers'
import { inspectGitRepoForRegistrationAsync } from '../git/repositories/discovery/repo-detection'
import { prepareLocalWorktreeRootForRepo } from '../workspaces/creation/worktree-root-preparation'
import { invalidateAuthorizedRootsCache } from '../workspaces/authorized-roots/registered-worktree-roots-cache'
import { notifyReposChanged } from '../ipc/repos/repos-changed-notification'
import { normalizeRuntimePathForComparison } from '../../shared/file-access/cross-platform-path'
import { isFolderRepo } from '../../shared/repository/repo-kind'
import { getRepoMainWorktreeId } from '../../shared/worktree/id'
import type {
  TaskConsoleGroup,
  TaskConsoleProjectEnvIssue,
  TaskConsoleProjectEnvStatus,
  TaskConsoleSetupGitEnvResult,
  UpdateTaskConsoleGroupPatch
} from '../../shared/task-console/task-console-types'

export async function inspectTaskConsoleProjectEnv(params: {
  store?: Store
  repoId: string
  repoPath: string
  group?: TaskConsoleGroup | null
}): Promise<TaskConsoleProjectEnvStatus> {
  const repo = params.store?.getRepo(params.repoId)
  const targetPath = repo?.path || params.repoPath
  const repoKind: 'git' | 'folder' = repo
    ? isFolderRepo(repo)
      ? 'folder'
      : 'git'
    : params.group && !params.group.baseBranch
      ? 'folder'
      : 'git'
  const gitAvailable = await probeLocalGitAvailability()
  const gitState = gitAvailable
    ? await readGitHeadState(targetPath)
    : { isGitRepo: false, hasInitialCommit: false, branch: '' }

  const issues: TaskConsoleProjectEnvIssue[] = []
  let detail: string | undefined
  if (!gitAvailable) {
    issues.push('git-missing')
  } else if (!gitState.isGitRepo) {
    issues.push('not-git-repo')
  } else if (!gitState.hasInitialCommit) {
    issues.push('no-initial-commit')
  } else {
    const startPoint = await verifyWorktreeStartPoint(targetPath, params.group?.baseBranch)
    if (startPoint.issue) {
      issues.push(startPoint.issue)
      detail = startPoint.detail
    }
  }
  if (repo && isFolderRepo(repo)) {
    issues.push('folder-registration')
  }
  if (params.group && !params.group.baseBranch) {
    issues.push('group-unbound')
  }

  const nested =
    gitAvailable && (!params.group || !gitState.hasInitialCommit)
      ? await inspectNestedProjects(targetPath, gitState.hasInitialCommit ? 1 : 2)
      : {}
  return {
    ...nested,
    repoId: params.repoId,
    repoPath: targetPath,
    gitAvailable,
    isGitRepo: gitState.isGitRepo,
    hasInitialCommit: gitState.hasInitialCommit,
    branch: gitState.branch,
    repoKind,
    worktreeReady: issues.length === 0 && Boolean(gitState.branch),
    issues,
    ...(detail ? { detail } : {})
  }
}

export async function setupTaskConsoleGitEnv(params: {
  store?: Store
  repoId: string
  repoPath: string
  group?: TaskConsoleGroup | null
  listGroups?: () => Promise<TaskConsoleGroup[]>
  updateGroup?: (
    groupId: string,
    patch: UpdateTaskConsoleGroupPatch
  ) => Promise<TaskConsoleGroup | null>
}): Promise<TaskConsoleSetupGitEnvResult> {
  const before = await inspectTaskConsoleProjectEnv(params)
  if (before.hasNestedGit && !before.hasInitialCommit) {
    return {
      status: before,
      group: params.group ?? null,
      initializedGit: false,
      createdInitialCommit: false,
      upgradedRepo: false,
      error: '工作区包含子仓库，已跳过外层初始化。请在新建集合体时选择子仓库。'
    }
  }
  if (!before.gitAvailable) {
    return {
      status: before,
      group: params.group ?? null,
      initializedGit: false,
      createdInitialCommit: false,
      upgradedRepo: false,
      error: '未检测到本地 Git，请先安装 Git 后再配置 Worktree 环境。'
    }
  }
  if (before.issues.includes('git-tree-unreadable')) {
    return {
      status: before,
      group: params.group ?? null,
      initializedGit: false,
      createdInitialCommit: false,
      upgradedRepo: false,
      error:
        '当前 Git 仓库的对象库存在损坏或缺失，无法自动初始化修复。请先检查/修复仓库（如 git fsck），或改用只读排查/原目录执行。'
    }
  }

  const targetPath = before.repoPath
  let initializedGit = false
  let createdInitialCommit = false
  let upgradedRepo = false

  if (!before.isGitRepo) {
    await gitExecFileAsync(['init'], { cwd: targetPath, hostGit: true })
    initializedGit = true
  }

  const afterInit = initializedGit ? await readGitHeadState(targetPath) : before
  if (!afterInit.hasInitialCommit) {
    const prefix = await gitExecFileAsync(['rev-parse', '--show-prefix'], {
      cwd: targetPath,
      hostGit: true
    })
    if (prefix.stdout.trim()) {
      throw new Error('当前目录位于另一个 Git 仓库内，请选择仓库根目录。')
    }
    await checkInitialFiles(targetPath)
    await gitExecFileAsync(['add', '-A'], { cwd: targetPath, hostGit: true })
    const configuredIdentity = await hasGitIdentity(targetPath)
    const commitArgs = configuredIdentity
      ? ['commit', '--allow-empty', '-m', 'Initial commit']
      : [
          '-c',
          'user.name=Orca',
          '-c',
          'user.email=orca@local',
          'commit',
          '--allow-empty',
          '-m',
          'Initial commit'
        ]
    await gitExecFileAsync(commitArgs, { cwd: targetPath, hostGit: true })
    createdInitialCommit = true
  }

  const gitInfo = await inspectGitRepoForRegistrationAsync(targetPath)
  const rootPath = gitInfo.rootPath || targetPath
  const headState = await readGitHeadState(rootPath)
  const branch = headState.branch || 'main'

  let upgradedWorkspaceId = ''
  if (params.store) {
    const existingRepo = params.store.getRepo(params.repoId)
    if (existingRepo) {
      let currentRepo = existingRepo
      if (isFolderRepo(existingRepo)) {
        currentRepo =
          params.store.updateRepo(existingRepo, {
            kind: 'git',
            folderUpgradeGitRootPath: rootPath,
            projectHostSetupMethod: 'imported-existing-folder'
          }) ?? existingRepo
        upgradedRepo = true
      }
      await prepareLocalWorktreeRootForRepo(params.store, currentRepo)
      invalidateAuthorizedRootsCache()
      notifyReposChanged(null)
      upgradedWorkspaceId = getRepoMainWorktreeId(currentRepo)
    }
  }

  let updatedGroup = params.group ?? null
  const updatedGroups: TaskConsoleGroup[] = []
  if (params.updateGroup) {
    const patch: UpdateTaskConsoleGroupPatch = {
      baseBranch: branch,
      repoPath: rootPath,
      ...(upgradedWorkspaceId ? { workspaceId: upgradedWorkspaceId } : {})
    }
    const targetGroupIds = new Set<string>()
    if (params.group) {
      targetGroupIds.add(params.group.id)
    }
    if (params.listGroups) {
      const normalizedRoot = normalizeRuntimePathForComparison(rootPath)
      const normalizedTarget = normalizeRuntimePathForComparison(targetPath)
      for (const candidate of await params.listGroups()) {
        if (candidate.baseBranch) {
          continue
        }
        const normalizedCandidate = normalizeRuntimePathForComparison(candidate.repoPath)
        if (
          candidate.repoId === params.repoId ||
          normalizedCandidate === normalizedRoot ||
          normalizedCandidate === normalizedTarget
        ) {
          targetGroupIds.add(candidate.id)
        }
      }
    }
    for (const groupId of targetGroupIds) {
      const updated = await params.updateGroup(groupId, patch)
      if (!updated) {
        continue
      }
      updatedGroups.push(updated)
      if (params.group && updated.id === params.group.id) {
        updatedGroup = updated
      }
    }
  }

  const status = await inspectTaskConsoleProjectEnv({
    store: params.store,
    repoId: params.repoId,
    repoPath: rootPath,
    group: updatedGroup
  })
  return {
    status,
    group: updatedGroup,
    updatedGroups,
    initializedGit,
    createdInitialCommit,
    upgradedRepo
  }
}
