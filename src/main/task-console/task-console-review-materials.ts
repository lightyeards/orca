import { normalizeRuntimePathForComparison } from '../../shared/file-access/cross-platform-path'
import type {
  TaskConsoleGroupDetail,
  TaskConsoleTask
} from '../../shared/task-console/task-console-types'
import { gitExecFileAsync } from '../git/command-runner/git-exec-file'
import { gitOptionalLocksDisabledEnv } from '../git/command-runner/git-environment/git-process-env'
import { gitStreamStdout } from '../git/command-runner/git-stream-stdout'
import { getStatus } from '../git/source-control/status/status-read'
import { listWorktreesStrict } from '../git/worktrees/catalog/worktree-listing'
import {
  resolveLocalWorktreeBaseRef,
  resolveWorktreeBaseCommitOid
} from '../git/worktrees/creation/worktree-base-ref-probe'

async function reviewSnapshot(
  task: TaskConsoleTask,
  path: string,
  baseCommit: string,
  budget: number
) {
  const status = await getStatus(path, { includeLineStats: false, limit: 100 })
  if (status.readError || !status.head) {
    throw new Error('Git status is unavailable.')
  }
  const { stdout } = await gitExecFileAsync(['merge-base', baseCommit, status.head], { cwd: path })
  const mergeBase = stdout.trim()
  let patch = ''
  const capture = await gitStreamStdout(
    ['diff', '--no-ext-diff', '--no-textconv', '--no-color', mergeBase, '--'],
    {
      cwd: path,
      env: gitOptionalLocksDisabledEnv(),
      onStdout(chunk) {
        patch += chunk.slice(0, budget - patch.length)
        return patch.length >= budget
      }
    }
  )
  const files = status.entries.map(({ path: name, area, status: change }) => ({
    path: name,
    area,
    change
  }))
  return {
    alias: task.alias,
    branch: status.branch,
    head: status.head,
    mergeBase,
    files,
    patch,
    truncated: capture.stoppedEarly || status.didHitLimit === true
  }
}

export async function readTaskConsoleReviewMaterials(
  detail: TaskConsoleGroupDetail,
  taskIds: readonly string[]
): Promise<string> {
  const { group } = detail
  if (!group.baseBranch) {
    throw new Error('当前项目没有 Git 基准分支，无法生成核验材料。')
  }
  const refs = new Set(taskIds)
  const tasks = detail.tasks.filter((task) => refs.has(task.id) && task.taskKind !== 'reference')
  const selected = tasks.slice(0, 8)
  const baseRef = await resolveLocalWorktreeBaseRef(group.repoPath, group.baseBranch)
  const baseCommit = baseRef.startsWith('-')
    ? null
    : await resolveWorktreeBaseCommitOid(group.repoPath, baseRef)
  if (!baseCommit) {
    throw new Error('无法读取任务集合体的 Git 基准分支。')
  }
  const registered = await listWorktreesStrict(group.repoPath)
  const worktrees = new Map(
    registered.map(({ path }) => [normalizeRuntimePathForComparison(path), path])
  )
  const budget = Math.floor(60_000 / Math.max(1, selected.length))
  const snapshots = await Promise.allSettled(
    selected.map((task) => {
      const path =
        task.worktreePath && worktrees.get(normalizeRuntimePathForComparison(task.worktreePath))
      if (!path) {
        return Promise.reject(new Error('Worktree is unavailable.'))
      }
      return reviewSnapshot(task, path, baseCommit, budget)
    })
  )
  const materials = snapshots.flatMap((snapshot) =>
    snapshot.status === 'fulfilled' ? [snapshot.value] : []
  )
  if (materials.length === 0) {
    throw new Error('被引用任务没有可读取的 Git 工作树或改动快照。')
  }
  const unavailable = selected
    .filter((_task, index) => snapshots[index]?.status !== 'fulfilled')
    .map(({ alias }) => alias)
  return JSON.stringify({
    baseRef,
    materials,
    unavailable: [...unavailable, ...tasks.slice(selected.length).map(({ alias }) => alias)],
    notes:
      'Patch includes committed and uncommitted tracked changes since the merge base. Untracked files are listed without contents. truncated indicates incomplete data.'
  })
}
