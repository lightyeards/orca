import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import type {
  PrepareGroupMergeInput,
  PrepareGroupMergeResult,
  TaskConsoleGroupDetail
} from '../../shared/task-console/task-console-types'

const execFileAsync = promisify(execFile)

async function runGit(cwd: string, args: string[]): Promise<string> {
  const { stdout } = await execFileAsync('git', args, { cwd, windowsHide: true })
  return stdout.trim()
}

async function hasUncommittedChanges(worktreePath: string): Promise<boolean> {
  try {
    const out = await runGit(worktreePath, ['status', '--porcelain'])
    return out.length > 0
  } catch {
    return false
  }
}

function slugifyGroupTitle(title: string, groupId: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28)
  return slug || groupId.replace(/^tcg_/, '')
}

/**
 * Prepare the target branch (defaulting to a safe new integration branch `merge/<slug>`)
 * and gather all completed child worktree branches so the Master Console model can merge them.
 */
export async function prepareGroupWorktreeMerge(
  detail: TaskConsoleGroupDetail,
  input: PrepareGroupMergeInput
): Promise<PrepareGroupMergeResult> {
  const { group, tasks } = detail
  const worktreePath = group.repoPath
  const eligibleTasks = tasks.filter(
    (task) =>
      task.taskKind !== 'reference' && task.branchName && task.worktreePath && task.status !== 'error'
  )

  const branchesToMerge = await Promise.all(
    eligibleTasks.map(async (task) => ({
      alias: task.alias,
      agent: task.agent,
      branchName: task.branchName as string,
      worktreePath: task.worktreePath as string,
      prompt: task.prompt,
      hasUncommittedChanges: await hasUncommittedChanges(task.worktreePath as string)
    }))
  )

  let targetBranch = group.baseBranch
  let createdIntegrationBranch = false

  if (input.useIntegrationBranch) {
    const candidate =
      input.integrationBranchName?.trim() ||
      `merge/${slugifyGroupTitle(group.title, group.id)}-${Date.now().toString(36).slice(-4)}`
    try {
      await runGit(worktreePath, ['checkout', '-b', candidate, group.baseBranch])
      targetBranch = candidate
      createdIntegrationBranch = true
    } catch {
      // If branch already exists or base checkout is busy, stay on current branch and let master model handle it.
      try {
        targetBranch = await runGit(worktreePath, ['rev-parse', '--abbrev-ref', 'HEAD'])
      } catch {
        targetBranch = group.baseBranch
      }
    }
  }

  return {
    targetBranch,
    createdIntegrationBranch,
    worktreePath,
    branchesToMerge
  }
}
