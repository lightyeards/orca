import { randomUUID } from 'node:crypto'
import { normalizeRuntimePathForComparison } from '../../shared/file-access/cross-platform-path'
import type {
  PrepareGroupMergeInput,
  PrepareGroupMergeResult,
  TaskConsoleGroupDetail,
  TaskConsoleTask
} from '../../shared/task-console/task-console-types'
import { gitExecFileAsync } from '../git/command-runner/git-exec-file'
import { getStatus } from '../git/source-control/status/status-read'
import { listWorktreesStrict } from '../git/worktrees/catalog/worktree-listing'
import {
  resolveLocalWorktreeBaseRef,
  resolveWorktreeBaseCommitOid
} from '../git/worktrees/creation/worktree-base-ref-probe'

type SkippedTask = NonNullable<PrepareGroupMergeResult['skipped']>[number]
type BranchToMerge = PrepareGroupMergeResult['branchesToMerge'][number]

async function alreadyMerged(cwd: string, source: string, target: string): Promise<boolean> {
  const { stdout } = await gitExecFileAsync(['merge-base', source, target], { cwd })
  return stdout.trim() === source
}

async function classifyMergeTask(
  task: TaskConsoleTask,
  registeredPaths: ReadonlySet<string>,
  target: { path: string; commit: string }
): Promise<SkippedTask | BranchToMerge> {
  const { alias, branchName, worktreePath } = task
  const skipped = (reason: SkippedTask['reason']): SkippedTask => ({ alias, branchName, reason })
  if (task.taskKind === 'reference') {
    return skipped('reference')
  }
  if (task.status !== 'completed') {
    return skipped('unfinished')
  }
  if (
    !branchName ||
    !worktreePath ||
    !registeredPaths.has(normalizeRuntimePathForComparison(worktreePath))
  ) {
    return skipped('unavailable')
  }
  try {
    const status = await getStatus(worktreePath, { includeLineStats: false, limit: 1 })
    if (status.readError || !status.head) {
      return skipped('unavailable')
    }
    if (
      status.conflictOperation !== 'unknown' ||
      status.entries.some((entry) => entry.conflictStatus === 'unresolved')
    ) {
      return skipped('conflict')
    }
    if (status.branch !== branchName) {
      return skipped('branch-changed')
    }
    if (status.entries.length > 0 || status.didHitLimit) {
      return skipped('dirty')
    }
    if (await alreadyMerged(target.path, status.head, target.commit)) {
      return skipped('already-merged')
    }
    return {
      alias,
      agent: task.agent,
      branchName,
      worktreePath,
      prompt: task.prompt,
      hasUncommittedChanges: false,
      commit: status.head
    }
  } catch {
    return skipped('unavailable')
  }
}

/** Read-only preflight. The confirmed run creates its destination through Orca's Worktree API. */
export async function prepareGroupWorktreeMerge(
  detail: TaskConsoleGroupDetail,
  input: PrepareGroupMergeInput
): Promise<PrepareGroupMergeResult> {
  const { group, tasks } = detail
  const worktreePath = group.repoPath
  const plan: PrepareGroupMergeResult = {
    targetBranch: '',
    createdIntegrationBranch: false,
    worktreePath,
    branchesToMerge: []
  }
  if (!group.baseBranch) {
    return plan
  }
  if (
    !input.useIntegrationBranch &&
    tasks.some(
      (task) =>
        task.taskKind === 'integration' &&
        task.sessionId &&
        task.worktreePath &&
        normalizeRuntimePathForComparison(task.worktreePath) ===
          normalizeRuntimePathForComparison(worktreePath) &&
        task.status !== 'completed' &&
        task.status !== 'error'
    )
  ) {
    return { ...plan, targetProblem: 'integration-active' }
  }

  let targetCommit: string | null | undefined
  if (input.useIntegrationBranch) {
    const slug = group.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 28)
    plan.targetBranch =
      input.integrationBranchName || `merge/${slug || group.id}-${randomUUID().slice(0, 8)}`
    const baseRef = await resolveLocalWorktreeBaseRef(worktreePath, group.baseBranch)
    targetCommit = baseRef.startsWith('-')
      ? null
      : await resolveWorktreeBaseCommitOid(worktreePath, baseRef)
  } else {
    const status = await getStatus(worktreePath, { includeLineStats: false, limit: 1 })
    if (status.readError || !status.head || !status.branch) {
      return { ...plan, targetProblem: 'unavailable' }
    }
    plan.targetBranch = status.branch
    if (
      status.conflictOperation !== 'unknown' ||
      status.entries.some((entry) => entry.conflictStatus === 'unresolved')
    ) {
      return { ...plan, targetProblem: 'conflict' }
    }
    if (status.entries.length > 0 || status.didHitLimit) {
      return { ...plan, targetProblem: 'dirty' }
    }
    targetCommit = status.head
  }
  if (!targetCommit) {
    return { ...plan, targetProblem: 'unavailable' }
  }

  const registered = await listWorktreesStrict(worktreePath)
  const paths = new Set(registered.map(({ path }) => normalizeRuntimePathForComparison(path)))
  const target = { path: worktreePath, commit: targetCommit }
  const candidates = await Promise.all(
    tasks
      .filter((task) => task.taskKind !== 'integration')
      .map((task) => classifyMergeTask(task, paths, target))
  )
  return {
    ...plan,
    targetCommit,
    branchesToMerge: candidates.filter((task): task is BranchToMerge => 'worktreePath' in task),
    skipped: candidates.filter((task): task is SkippedTask => 'reason' in task)
  }
}
