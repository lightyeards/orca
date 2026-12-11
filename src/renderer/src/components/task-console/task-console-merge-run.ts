import { translate } from '@/i18n/i18n'
import { getRuntimeGitStatus } from '@/runtime/source-control/git/runtime-git-status-client'
import { useAppStore } from '@/store'
import { selectWorktreesByRepo } from '@/store/workspaces/catalog/workspace-record-fields'
import { agentSessionSendSubmission } from '../../../../shared/agent-session/agent-session-wire'
import { normalizeRuntimePathForComparison } from '../../../../shared/file-access/cross-platform-path'
import { allocateNextAgentAlias } from '../../../../shared/task-console/task-console-mention-parser'
import { buildGroupMergePrompt } from '../../../../shared/task-console/task-console-merge-prompt'
import type {
  PrepareGroupMergeResult,
  TaskConsoleGroup,
  UpdateTaskConsoleTaskPatch
} from '../../../../shared/task-console/task-console-types'
import { resolveMasterSelection } from './task-console-master-config'
import {
  createTaskConsoleSession,
  LOCAL_RUNTIME_TARGET,
  sendTaskConsoleTurn
} from './task-console-session-runtime'
import { useTaskConsoleStore } from './task-console-store'

async function currentMergeWorktree(group: TaskConsoleGroup) {
  const expectedPath = normalizeRuntimePathForComparison(group.repoPath)
  const found = () =>
    selectWorktreesByRepo(useAppStore.getState())[group.repoId]?.find(
      ({ path }) => normalizeRuntimePathForComparison(path) === expectedPath
    )
  if (!found()) {
    await useAppStore.getState().fetchWorktrees(group.repoId)
  }
  const worktree = found()
  if (!worktree) {
    throw new Error(
      translate(
        'settings.taskConsole.review.worktreeMissing',
        'This worktree is no longer available.'
      )
    )
  }
  return worktree
}

function mergePlanKey(plan: PrepareGroupMergeResult): string {
  return JSON.stringify([
    plan.targetBranch,
    plan.targetCommit,
    plan.branchesToMerge.map(({ alias, branchName, commit }) => [alias, branchName, commit])
  ])
}

export async function triggerGroupWorktreeMerge(
  groupId: string,
  useIntegrationBranch: boolean,
  preview: PrepareGroupMergeResult
): Promise<void> {
  const api = window.api.taskConsole
  const consoleStore = useTaskConsoleStore.getState()
  const detail = consoleStore.detail
  if (detail?.group.id !== groupId) {
    return
  }
  const { group, tasks } = detail
  const fresh = await api.prepareMerge({
    groupId,
    useIntegrationBranch,
    integrationBranchName: preview.targetBranch
  })
  if (
    fresh.targetProblem ||
    !fresh.targetCommit ||
    fresh.branchesToMerge.length === 0 ||
    mergePlanKey(fresh) !== mergePlanKey(preview)
  ) {
    throw new Error(
      translate(
        'settings.taskConsole.merge.changed',
        'The merge plan changed. Run the precheck again.'
      )
    )
  }

  const { baseAgent, model, effort, profile } = resolveMasterSelection(group, consoleStore.profiles)
  const alias = allocateNextAgentAlias(
    'merge',
    tasks.map((task) => task.alias)
  )
  const title = translate('settings.taskConsole.merge.runTitle', 'Integrate {{count}} worktrees', {
    count: fresh.branchesToMerge.length
  })
  const task = await api.createTask({
    groupId,
    alias,
    agent: baseAgent,
    model: model || null,
    effort,
    profileId: profile?.id,
    title,
    prompt: title,
    tabId: `tc_tab_${groupId}_${alias}`,
    taskKind: 'integration'
  })
  consoleStore.upsertTask(task)
  const updateTask = async (patch: UpdateTaskConsoleTaskPatch): Promise<void> => {
    const updated = await api.updateTask({ taskId: task.id, patch })
    if (!updated) {
      throw new Error(
        translate(
          'settings.taskConsole.merge.changed',
          'The merge plan changed. Run the precheck again.'
        )
      )
    }
    consoleStore.upsertTask(updated)
  }
  try {
    const message = await api.appendMessage({
      groupId,
      senderKind: 'system',
      senderAlias: 'master',
      targetAlias: alias,
      taskId: task.id,
      activityKind: 'dispatch',
      content: title
    })
    consoleStore.appendMessageLocal(message)
    const worktree = useIntegrationBranch
      ? (
          await window.api.worktrees.create({
            repoId: group.repoId,
            name: fresh.targetBranch.replaceAll('/', '-'),
            displayName: `${group.title} · ${title}`,
            branchNameOverride: fresh.targetBranch,
            branchIntent: 'create-exact',
            baseBranch: fresh.targetCommit,
            compareBaseRef: group.baseBranch,
            setupDecision: 'skip'
          })
        ).worktree
      : await currentMergeWorktree(group)
    await updateTask({
      worktreeId: worktree.id,
      worktreePath: worktree.path,
      branchName: fresh.targetBranch
    })
    const target = await getRuntimeGitStatus(
      { target: LOCAL_RUNTIME_TARGET, worktreeId: worktree.id, worktreePath: worktree.path },
      { admissionTier: 'interactive', includeLineStats: false }
    )
    if (
      target.readError ||
      target.branch !== fresh.targetBranch ||
      target.head !== fresh.targetCommit ||
      target.entries.length ||
      target.didHitLimit ||
      target.conflictOperation !== 'unknown'
    ) {
      throw new Error(
        translate(
          'settings.taskConsole.merge.changed',
          'The merge plan changed. Run the precheck again.'
        )
      )
    }

    const session = await createTaskConsoleSession({
      worktreeId: worktree.id,
      agent: baseAgent,
      model,
      effort,
      profile
    })
    await updateTask({ sessionId: session.sessionId, effort: session.effort })
    const text = buildGroupMergePrompt(group.title, {
      ...fresh,
      worktreePath: worktree.path,
      createdIntegrationBranch: useIntegrationBranch
    })
    const result = await sendTaskConsoleTurn({
      sessionId: session.sessionId,
      agent: baseAgent,
      model,
      text,
      attachments: []
    })
    const submission = agentSessionSendSubmission(result)
    if (submission?.dispatchState === 'rejected') {
      throw new Error(
        submission.reason ??
          translate(
            'settings.taskConsole.merge.sendFailed',
            'The integration session rejected the merge request.'
          )
      )
    }
  } catch (error) {
    await updateTask({
      status: 'error',
      errorMessage: error instanceof Error ? error.message : String(error)
    })
    throw error
  }
}
