import { realpath, stat } from 'node:fs/promises'
import { normalizeRuntimePathForComparison } from '../../shared/file-access/cross-platform-path'
import type { TaskConsoleGroupDetail } from '../../shared/task-console/task-console-types'
import { getStatus } from '../git/source-control/status/status-read'
import { listWorktreesStrict } from '../git/worktrees/catalog/worktree-listing'

export async function readTaskConsolePlanArtifact(
  { group, tasks }: TaskConsoleGroupDetail,
  taskId: string
): Promise<{ worktreeId: string; commit?: string; outputRef?: string }> {
  const task = tasks.find(({ id }) => id === taskId)
  if (task?.status !== 'completed' || !task.worktreeId || !task.worktreePath || !task.sessionId) {
    throw new Error('任务尚未正常结束，或没有可验收的 Worktree。')
  }
  const { worktreePath } = task
  if (!group.baseBranch) {
    if (!(await stat(worktreePath)).isDirectory()) {
      throw new Error('任务目录不可用。')
    }
    return { worktreeId: task.worktreeId, outputRef: worktreePath }
  }
  const selectedPath = normalizeRuntimePathForComparison(
    await realpath(worktreePath).catch(() => worktreePath)
  )
  const registered = (await listWorktreesStrict(group.repoPath)).find(
    ({ path }) => normalizeRuntimePathForComparison(path) === selectedPath
  )
  if (!registered) {
    throw new Error('该任务 Worktree 不再属于当前项目。')
  }
  const status = await getStatus(registered.path, { includeLineStats: false, limit: 1 })
  if (
    status.readError ||
    !status.head ||
    status.didHitLimit ||
    status.entries.length > 0 ||
    status.conflictOperation !== 'unknown'
  ) {
    throw new Error('请先在该任务 Worktree 提交要交接的改动，并保持工作区干净。')
  }
  if (task.branchName && status.branch?.replace(/^refs\/heads\//, '') !== task.branchName) {
    throw new Error('当前 Worktree 分支已变化，请切回任务分支后验收。')
  }
  return { worktreeId: task.worktreeId, commit: status.head }
}
