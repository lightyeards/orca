import { normalizeRuntimePathForComparison } from '../../../../shared/file-access/cross-platform-path'
import { sha256 } from '../../../../shared/hashing/sha256'
import type {
  TaskConsoleGroup,
  TaskConsoleTask
} from '../../../../shared/task-console/task-console-types'
import type { Worktree } from '../../../../shared/worktree/types'

export function stableHex(value: string): string {
  return Array.from(sha256(new TextEncoder().encode(value)), (byte) =>
    byte.toString(16).padStart(2, '0')
  ).join('')
}

export function worktreeBranch(branch: string): string {
  return branch.replace(/^refs\/heads\//, '')
}

function requireIsolatedWorktree(group: TaskConsoleGroup, worktree: Worktree): void {
  if (
    worktree.isMainWorktree ||
    normalizeRuntimePathForComparison(worktree.path) ===
      normalizeRuntimePathForComparison(group.repoPath)
  ) {
    throw new Error(
      '该项目返回了共享目录，无法为编排隔离任务。请使用独立 Worktree 的项目，或改用手动派发。'
    )
  }
}

export async function worktreeForTask(
  group: TaskConsoleGroup,
  task: TaskConsoleTask,
  key?: string
) {
  const api = window.api.worktrees
  const suffix = key ? stableHex(JSON.stringify([group.id, key])).slice(0, 24) : undefined
  const displayName = suffix ? `tc-${suffix}` : `${group.id.slice(-4)}-${task.alias}`
  const branchName = group.baseBranch
    ? `tc/${group.id.replace(/^tcg_/, '')}/${suffix ? `plan-${suffix}` : task.alias}`
    : null

  if (suffix) {
    // The exact branch plus the launch marker belongs to this dispatch, not a lookalike checkout.
    const marker = `Orca Task Console dispatch ${suffix}`
    const catalog = await api.listDetected({ repoId: group.repoId })
    if (!catalog.authoritative) {
      throw new Error('无法可靠核对计划工作区，已停止派发，避免重复创建。')
    }
    const matches = catalog.worktrees.filter(
      (tree) =>
        (branchName
          ? worktreeBranch(tree.branch) === branchName
          : tree.comment === marker || tree.displayName === displayName) && !tree.isMainWorktree
    )
    if (matches.length) {
      const [match] = matches
      if (
        matches.length !== 1 ||
        match.ownership !== 'orca-managed' ||
        match.comment !== marker ||
        match.isArchived ||
        (task.worktreeId !== null && match.id !== task.worktreeId) ||
        (task.worktreePath !== null &&
          normalizeRuntimePathForComparison(match.path) !==
            normalizeRuntimePathForComparison(task.worktreePath))
      ) {
        throw new Error('找到无法确认归属的计划工作区，已停止派发。')
      }
      requireIsolatedWorktree(group, match)
      return match
    }
    if (task.worktreeId !== null) {
      throw new Error('原任务的 Worktree 已不可用，不会为同一任务另建目录。')
    }
    const result = await api.create({
      repoId: group.repoId,
      name: displayName,
      displayName,
      comment: marker,
      ...(branchName
        ? {
            branchNameOverride: branchName,
            branchIntent: 'create-exact',
            baseBranch: group.baseBranch
          }
        : {})
    })
    if (
      (branchName && worktreeBranch(result.worktree.branch) !== branchName) ||
      result.worktree.comment !== marker
    ) {
      throw new Error('工作区没有返回该计划的确切身份，已停止派发。')
    }
    requireIsolatedWorktree(group, result.worktree)
    return result.worktree
  }

  return (
    await api.create({
      repoId: group.repoId,
      name: displayName,
      ...(branchName
        ? {
            branchNameOverride: branchName,
            branchIntent: 'create-exact',
            baseBranch: group.baseBranch
          }
        : {})
    })
  ).worktree
}
