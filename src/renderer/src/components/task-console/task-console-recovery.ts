import type {
  TaskConsoleTask,
  TaskConsoleAttachment,
  TaskConsoleMessage,
  UpdateTaskConsoleTaskPatch
} from '../../../../shared/task-console/task-console-types'
import {
  TASK_CONSOLE_CC_SWITCH_SOURCE,
  TASK_CONSOLE_DSH_CC_SWITCH_SOURCE
} from '../../../../shared/task-console/task-console-env-overrides'
import { isReadOnlyCheckIntent } from '../../../../shared/task-console/task-console-mention-parser'
import { agentChatPermissionModes } from '../../../../shared/agent-launch/permissions/agent-chat-permission-support'
import { useTaskConsoleStore } from './task-console-store'
import { sendWork } from './task-console-work-dispatch'
import {
  assertTaskConsoleFollowupSession,
  readTaskConsoleHistory
} from './task-console-session-runtime'
import { worktreeBranch } from './task-console-worktree-dispatch'

type Followup = {
  raw: string
  text: string
  attachments: TaskConsoleAttachment[]
  checkOnly?: boolean
}
const recovering = new Set<string>()

export function canRetryAsCheck(task: TaskConsoleTask): boolean {
  return (
    task.taskKind === 'work' &&
    !task.worktreeId &&
    !task.sessionId &&
    !task.branchName &&
    !task.id.startsWith('tct_plan_')
  )
}

export function recoveryMaterial(
  task: TaskConsoleTask,
  messages: TaskConsoleMessage[],
  followup?: Followup
) {
  const own = messages.filter(
    (m) => m.taskId === task.id && m.groupId === task.groupId && m.senderKind === 'user'
  )
  const updates = own
    .filter((m) => m.activityKind === 'followup')
    .map((m) => m.content.replace(/^@\S+\s*/u, ''))
  if (followup?.text) {
    updates.push(followup.text)
  }
  const instructions = updates.filter(
    (text) => text.trim() && !/^(继续|恢复执行|重试|continue|retry)[。！!]?$/i.test(text.trim())
  )
  const prompt = [
    task.prompt,
    task.lastSummary ? `[上次进度，仅供核对]\n${task.lastSummary}` : '',
    ...instructions.map((text) => `[补充指令]\n${text}`),
    task.sessionId
      ? '这是失败任务的恢复。先核对工作区已有进度，只完成剩余工作，勿重复已完成的操作。'
      : ''
  ]
    .filter(Boolean)
    .join('\n\n')
  const files = [...own.flatMap((m) => m.attachments), ...(followup?.attachments ?? [])]
  const attachments = Array.from(new Map(files.map((file) => [file.localPath, file])).values())
  return { prompt, attachments }
}

async function prepareRecovery(task: TaskConsoleTask) {
  const api = window.api.taskConsole
  const [detail, profiles] = await Promise.all([
    api.getGroupDetail({ groupId: task.groupId }),
    api.listPlanProfiles()
  ])
  const current = detail?.tasks.find((t) => t.id === task.id)
  if (
    !detail ||
    current?.status !== 'error' ||
    current.updatedAt !== task.updatedAt ||
    current.sessionId !== task.sessionId ||
    task.taskKind === 'integration'
  ) {
    throw new Error('任务状态已变化，请刷新后重试。')
  }
  const profile = profiles.find((p) => p.id === task.profileId) ?? null
  if (
    (task.profileId && (!profile || profile.baseAgent !== task.agent)) ||
    !agentChatPermissionModes(task.agent)?.modes.includes('ask')
  ) {
    throw new Error('原预设不可用或执行环境已变化，请先核对预设。')
  }
  if (!task.sessionId && profile && (profile.defaultModel || null) !== (task.model || null)) {
    throw new Error('任务模型与当前预设不一致，请核对后再试。')
  }
  if (task.sessionId) {
    if (task.agent === 'claude' || task.agent === 'dsh') {
      const source =
        profile?.envOverrides[TASK_CONSOLE_CC_SWITCH_SOURCE] ??
        profile?.envOverrides[TASK_CONSOLE_DSH_CC_SWITCH_SOURCE] ??
        null
      if ((await api.getSessionCCSwitchProvider(task.sessionId)) !== source) {
        throw new Error('原会话供应商与当前预设不一致，已停止重试。')
      }
    }
    const history = await readTaskConsoleHistory(task.sessionId).catch(() => null)
    if (
      history?.latestTurn?.turn.state === 'running' ||
      history?.queuedMessages?.some((q) => q.state === 'waiting') ||
      history?.submissions.some((s) => s.dispatchState === 'unknown')
    ) {
      throw new Error('原会话仍在执行、排队或发送结果不明，请先核对会话。')
    }
  }
  if (task.worktreeId && task.taskKind === 'work' && detail.group.baseBranch && task.branchName) {
    const catalog = await window.api.worktrees.listDetected({ repoId: detail.group.repoId })
    const tree = catalog.worktrees.find((w) => w.id === task.worktreeId)
    if (
      !catalog.authoritative ||
      !tree ||
      tree.isArchived ||
      tree.isMainWorktree ||
      tree.path !== task.worktreePath ||
      worktreeBranch(tree.branch) !== task.branchName
    ) {
      throw new Error('原任务工作区或分支已变更，无法安全恢复。')
    }
  }
  if (task.id.startsWith('tct_plan_') && !task.worktreeId && task.taskKind === 'work') {
    throw new Error('请在原编排清单或建议卡中重试，以保留派发绑定。')
  }
  return { detail, profile }
}

export async function recoverFailedTask(
  task: TaskConsoleTask,
  followup?: Followup,
  checkOnly = false
): Promise<void> {
  if (recovering.has(task.id)) {
    throw new Error('任务正在恢复，请勿重复派发。')
  }
  recovering.add(task.id)
  try {
    await retry(task, followup, checkOnly)
  } finally {
    recovering.delete(task.id)
  }
}

async function retry(task: TaskConsoleTask, followup: Followup | undefined, checkOnly: boolean) {
  const api = window.api.taskConsole
  const { detail, profile } = await prepareRecovery(task)
  const material = recoveryMaterial(task, detail.messages, followup)
  assertTaskConsoleFollowupSession(task)
  const claimed = await api.recoverTask({
    groupId: task.groupId,
    taskId: task.id,
    expectedUpdatedAt: task.updatedAt,
    checkOnly:
      canRetryAsCheck(task) &&
      (checkOnly || followup?.checkOnly === true || isReadOnlyCheckIntent(task.prompt))
  })
  if (!claimed) {
    throw new Error('任务已被恢复或删除，请刷新后重试。')
  }
  const store = useTaskConsoleStore.getState()
  useTaskConsoleStore.setState((state) =>
    state.detail?.group.id === task.groupId
      ? {
          detail: {
            ...state.detail,
            tasks: state.detail.tasks.map((t) => (t.id === task.id ? claimed : t))
          }
        }
      : state
  )
  const patch = async (fields: UpdateTaskConsoleTaskPatch) => {
    const next = await api.updateTask({ taskId: task.id, patch: fields })
    if (!next) {
      throw new Error('任务已不存在。')
    }
    store.upsertTask(next)
    return next
  }
  try {
    const updated = await sendWork(
      claimed,
      {
        ...material,
        groupId: task.groupId,
        handle: profile?.handle ?? task.agent,
        profileId: task.profileId,
        expectedProfileUpdatedAt: profile?.updatedAt,
        confirmedRoute: { revision: profile?.planRouteRevision }
      },
      detail.group,
      profile,
      detail.tasks,
      patch
    )
    if (useTaskConsoleStore.getState().detail?.group.id === task.groupId) {
      store.openAndFocusTaskTab(updated)
    }
  } catch (error) {
    await patch({
      status: 'error',
      errorMessage: error instanceof Error ? error.message : String(error)
    })
    throw error
  }
  if (followup) {
    const message = await api.appendMessage({
      groupId: task.groupId,
      senderKind: 'user',
      senderAlias: 'user',
      targetAlias: task.alias,
      activityKind: 'followup',
      content: followup.raw,
      attachments: followup.attachments,
      taskId: task.id
    })
    store.appendMessageLocal(message)
  }
}
