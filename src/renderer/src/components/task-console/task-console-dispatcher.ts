import { recoverFailedTask } from './task-console-recovery'
import {
  buildCrossAgentReferenceContext,
  extractReferencedTaskAliases,
  parseTaskConsoleInput
} from '../../../../shared/task-console/task-console-mention-parser'
import type {
  TaskConsoleAttachment,
  TaskConsoleTask
} from '../../../../shared/task-console/task-console-types'
import {
  assertTaskConsoleFollowupSession,
  sendTaskConsoleFollowup
} from './task-console-session-runtime'
import { sendTaskConsoleMasterMessage } from './task-console-master-send'
import { useTaskConsoleStore } from './task-console-store'

import { createTaskConsoleSuggestion } from './task-console-suggestions'
import {
  DEFAULT_CONSOLE_AGENTS,
  listTaskConsoleRouteCandidates
} from './task-console-route-candidates'
import { dispatchTaskConsoleWork } from './task-console-work-dispatch'

export { DEFAULT_CONSOLE_AGENTS, dispatchTaskConsoleWork }

const findReferencedTasks = (tasks: readonly TaskConsoleTask[], aliases: readonly string[]) =>
  aliases.flatMap((alias) => tasks.filter((task) => task.alias === alias))

export async function dispatchTaskConsoleMessage(
  params: Parameters<typeof dispatchMessage>[0]
): Promise<void> {
  if (params.onPlan) {
    return dispatchMessage(params)
  }
  try {
    await dispatchMessage(params)
  } catch (error) {
    useTaskConsoleStore.getState().setError(error instanceof Error ? error.message : String(error))
  }
}

async function dispatchMessage(params: {
  groupId: string
  rawInput: string
  attachments: TaskConsoleAttachment[]
  taskMode?: 'work' | 'check'
  useSharedWorkspace?: boolean
  onPlan?: (prompt: string, attachments: TaskConsoleAttachment[]) => Promise<void>
}): Promise<void> {
  const api = window.api?.taskConsole
  const store = useTaskConsoleStore.getState()
  const detail = store.detail
  if (!api || !detail || detail.group.id !== params.groupId) {
    return
  }

  const profiles = store.profiles
  const existingAliases = detail.tasks.map((t) => t.alias)
  const knownHandles = [...DEFAULT_CONSOLE_AGENTS, ...profiles.map((p) => p.handle)]
  const parsed = parseTaskConsoleInput(params.rawInput, existingAliases, knownHandles)

  const append = async (input: Parameters<typeof api.appendMessage>[0]) =>
    store.appendMessageLocal(await api.appendMessage(input))

  if (parsed.kind === 'conflict') {
    await append({
      groupId: detail.group.id,
      senderKind: 'system',
      senderAlias: 'system',
      activityKind: 'routing',
      content: parsed.message
    })
    return
  }

  if (!parsed.prompt && params.attachments.length === 0) {
    return
  }

  if (parsed.kind === 'plan') {
    if (!params.onPlan) {
      throw new Error('当前入口无法创建编排，请回到主控输入区重试。')
    }
    await params.onPlan(parsed.prompt, params.attachments)
    return
  }

  if (parsed.kind === 'route_suggest') {
    await append({
      groupId: detail.group.id,
      senderKind: 'user',
      senderAlias: 'user',
      targetAlias: 'master',
      activityKind: 'routing',
      content: params.rawInput.trim() || '[图片]',
      attachments: params.attachments
    })
    await createTaskConsoleSuggestion({
      groupId: detail.group.id,
      prompt: parsed.prompt,
      attachments: params.attachments
    })
    return
  }

  if (parsed.kind === 'route_auto') {
    const candidates = await listTaskConsoleRouteCandidates(parsed.prompt)
    const picked = candidates[0]
    if (!picked) {
      throw new Error('没有可用于全自动派发的 Agent。')
    }
    await dispatchTaskConsoleWork({
      groupId: detail.group.id,
      handle: picked.handle,
      prompt: parsed.prompt,
      attachments: params.attachments,
      taskMode: params.taskMode,
      useSharedWorkspace: params.useSharedWorkspace,
      profileId: picked.profileId,
      expectedProfileUpdatedAt: picked.profileUpdatedAt,
      confirmedRoute: { revision: picked.routeRevision }
    })
    await append({
      groupId: detail.group.id,
      senderKind: 'system',
      senderAlias: 'system',
      targetAlias: picked.handle,
      activityKind: 'routing',
      content: `已按本地规则自动指派给 @${picked.handle}（${picked.reason}）。`
    })
    return
  }

  if (parsed.kind === 'spawn') {
    await dispatchTaskConsoleWork({
      groupId: detail.group.id,
      handle: parsed.agent,
      prompt: parsed.prompt,
      attachments: params.attachments,
      rawInput: params.rawInput,
      taskMode: params.taskMode,
      useSharedWorkspace: params.useSharedWorkspace
    })
    return
  }

  if (parsed.kind === 'followup') {
    const targetTask: TaskConsoleTask | undefined = detail.tasks.find(
      (t) => t.alias.toLowerCase() === parsed.alias.toLowerCase()
    )
    if (targetTask) {
      assertTaskConsoleFollowupSession(targetTask)
      if (targetTask.status === 'error' && targetTask.taskKind !== 'integration') {
        await recoverFailedTask(targetTask, {
          text: parsed.prompt,
          attachments: params.attachments,
          raw: params.rawInput.trim(),
          checkOnly: params.taskMode === 'check'
        })
        return
      }
    }
    await append({
      groupId: detail.group.id,
      senderKind: 'user',
      senderAlias: 'user',
      targetAlias: targetTask?.alias ?? parsed.alias,
      activityKind: 'followup',
      content: params.rawInput.trim(),
      attachments: params.attachments,
      taskId: targetTask?.id ?? null
    })

    if (!targetTask) {
      await append({
        groupId: detail.group.id,
        senderKind: 'system',
        senderAlias: 'system',
        targetAlias: parsed.alias,
        content: `未找到编号为 @${parsed.alias} 的任务实例。如需新建任务，请直接输入 @${parsed.agent} + 任务描述。`
      })
      return
    }

    const followupRefAliases = extractReferencedTaskAliases(parsed.prompt, existingAliases).filter(
      (a) => a !== targetTask.alias
    )
    const followupRefTasks = findReferencedTasks(detail.tasks, followupRefAliases)
    const followupRefContext = buildCrossAgentReferenceContext(followupRefTasks, false)
    const followupBody = parsed.prompt || '请查看补充图片并继续。'
    const finalFollowupText = followupRefContext
      ? `${followupRefContext}\n\n---\n[补充指令]\n${followupBody}`
      : followupBody

    await sendTaskConsoleFollowup(targetTask, finalFollowupText, params.attachments)
    return
  }

  await append({
    groupId: detail.group.id,
    senderKind: 'user',
    senderAlias: 'user',
    targetAlias: 'master',
    content: params.rawInput.trim() || '[图片]',
    attachments: params.attachments
  })

  await sendTaskConsoleMasterMessage(detail.group, profiles, parsed.prompt, params.attachments)
}
