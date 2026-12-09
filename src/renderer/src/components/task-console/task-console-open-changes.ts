import { translate } from '@/i18n/i18n'
import { activateAndRevealWorktree } from '@/lib/workspace/activation/worktree-activation'
import { getRuntimeGitBranchCompare } from '@/runtime/source-control/git/runtime-git-diff-client'
import { getRuntimeGitStatus } from '@/runtime/source-control/git/runtime-git-status-client'
import { useAppStore } from '@/store'
import { getConflictReviewEntries } from '../../../../shared/source-control/listing/source-control-section-order'
import type { TaskConsoleTask } from '../../../../shared/task-console/task-console-types'
import { LOCAL_RUNTIME_TARGET } from './task-console-session-runtime'
import { useTaskConsoleStore } from './task-console-store'

export async function openTaskConsoleChanges(task: TaskConsoleTask): Promise<void> {
  const store = useTaskConsoleStore.getState()
  const group = store.detail?.group
  const worktreeId = task.worktreeId
  if (!worktreeId || !task.branchName || group?.id !== task.groupId) {
    return
  }
  try {
    const app = useAppStore.getState()
    if (!app.getKnownWorktreeById(worktreeId)) {
      await app.fetchWorktrees(group.repoId)
    }
    const worktree = useAppStore.getState().getKnownWorktreeById(worktreeId)
    if (!worktree) {
      throw new Error(
        translate(
          'settings.taskConsole.review.worktreeMissing',
          'This worktree is no longer available.'
        )
      )
    }
    const context = { target: LOCAL_RUNTIME_TARGET, worktreePath: worktree.path, worktreeId }
    const baseRef = worktree.baseRef || group.baseBranch
    const [status, compare] = await Promise.all([
      getRuntimeGitStatus(context, { admissionTier: 'interactive' }),
      baseRef ? getRuntimeGitBranchCompare(context, baseRef) : null
    ])
    const state = useAppStore.getState()
    if (
      useTaskConsoleStore.getState().activeGroupId !== group.id ||
      state.activeView !== 'task-console'
    ) {
      return
    }
    if (status.readError) {
      throw new Error(status.readError)
    }
    if (status.branch !== task.branchName) {
      throw new Error(
        translate(
          'settings.taskConsole.review.branchChanged',
          'The worktree is no longer on the task branch.'
        )
      )
    }
    if (
      !activateAndRevealWorktree(worktreeId, {
        providesInitialSurface: true,
        navigationIntent: 'user-open'
      })
    ) {
      throw new Error(
        translate(
          'settings.taskConsole.review.worktreeMissing',
          'This worktree is no longer available.'
        )
      )
    }
    state.setGitStatus(worktreeId, status)
    if (compare) {
      const requestKey = `${worktreeId}:task-console:${Date.now()}`
      state.beginGitBranchCompareRequest(worktreeId, requestKey, baseRef)
      state.setGitBranchCompareResult(worktreeId, requestKey, compare)
    }
    const conflicts = getConflictReviewEntries(status.entries)
    if (conflicts.length > 0) {
      state.openConflictReview(worktreeId, worktree.path, conflicts, 'live-summary')
    } else {
      state.openAllDiffs(worktreeId, worktree.path, undefined, undefined, status.entries, {
        wholeScope: true
      })
    }
    state.setRightSidebarTab('source-control')
    state.setRightSidebarOpen(true)
  } catch (error) {
    store.setError(error instanceof Error ? error.message : String(error))
  }
}
