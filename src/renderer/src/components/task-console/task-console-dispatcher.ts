import { callStructuredAgentSession } from '@/runtime/native-chat/requests/structured-agent-session-call'
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { AgentSessionPromptResponse } from '../../../../shared/agent-session/requests/prompts/agent-session-question-answer'
import {
  allocateNextAgentAlias,
  deriveTaskTitle,
  parseTaskConsoleInput
} from '../../../../shared/task-console/task-console-mention-parser'
import { buildGroupMergePrompt } from '../../../../shared/task-console/task-console-merge-prompt'
import type {
  TaskConsoleAttachment,
  TaskConsoleGroup,
  TaskConsolePendingPrompt,
  TaskConsoleTask
} from '../../../../shared/task-console/task-console-types'
import { useTaskConsoleStore } from './task-console-store'

const LOCAL_RUNTIME_TARGET: RuntimeClientTarget = { kind: 'local' }

export const DEFAULT_CONSOLE_AGENTS = ['claude', 'codex', 'dsh', 'opencode', 'gemini'] as const

function buildAttachmentBody(attachments: TaskConsoleAttachment[]): Array<{
  path: string
  mimeType: string
  name: string
}> {
  return attachments.map((att) => ({
    path: att.localPath,
    mimeType: att.mimeType,
    name: att.fileName
  }))
}

async function createStructuredSessionSafe(params: {
  agent: string
  cwd: string
  worktreeId?: string | null
  title: string
}): Promise<{ sessionId: string | null; surface: 'native-chat' | 'terminal' }> {
  try {
    const result = await callStructuredAgentSession<{
      ok?: boolean
      value?: { sessionId?: string }
      sessionId?: string
    }>(LOCAL_RUNTIME_TARGET, 'agentSession.create', {
      agent: params.agent,
      cwd: params.cwd,
      ...(params.worktreeId ? { worktreeId: params.worktreeId } : {}),
      title: params.title
    })
    const sessionId = result?.value?.sessionId ?? result?.sessionId ?? null
    if (sessionId) {
      return { sessionId, surface: 'native-chat' }
    }
  } catch {
    // Fallback to terminal surface when the selected agent does not support native structured chat.
  }
  return { sessionId: null, surface: 'terminal' }
}

async function sendTurnToSessionSafe(params: {
  sessionId: string
  text: string
  attachments: TaskConsoleAttachment[]
}): Promise<boolean> {
  try {
    const clientOperationId = `tc_op_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
    await callStructuredAgentSession(LOCAL_RUNTIME_TARGET, 'agentSession.send', {
      sessionId: params.sessionId,
      clientOperationId,
      body: {
        text: params.text,
        ...(params.attachments.length > 0
          ? { attachments: buildAttachmentBody(params.attachments) }
          : {})
      }
    })
    return true
  } catch {
    return false
  }
}

async function ensureMasterSession(group: TaskConsoleGroup): Promise<string | null> {
  if (group.masterSessionId) {
    return group.masterSessionId
  }
  const created = await createStructuredSessionSafe({
    agent: group.masterAgent,
    cwd: group.repoPath,
    worktreeId: group.workspaceId,
    title: `总控 · ${group.title}`
  })
  if (created.sessionId && window.api?.taskConsole) {
    await window.api.taskConsole.updateGroup({
      groupId: group.id,
      patch: { masterSessionId: created.sessionId }
    })
  }
  return created.sessionId
}

/**
 * Main entry point for submitting text + multimodal images from the Master Console composer:
 * - `@claude 任务A` -> create isolated child worktree + new top tab + numbered alias `claude0001`
 * - `@claude0001 补充...` -> route follow-up + images into existing `claude0001` session
 * - plain text/images without `@` -> send directly to the Master Console's own model
 */
export async function dispatchTaskConsoleMessage(params: {
  groupId: string
  rawInput: string
  attachments: TaskConsoleAttachment[]
}): Promise<void> {
  const api = window.api?.taskConsole
  const store = useTaskConsoleStore.getState()
  const detail = store.detail
  if (!api || !detail || detail.group.id !== params.groupId) {
    return
  }

  const existingAliases = detail.tasks.map((t) => t.alias)
  const parsed = parseTaskConsoleInput(params.rawInput, existingAliases, DEFAULT_CONSOLE_AGENTS)

  if (!parsed.prompt && params.attachments.length === 0) {
    return
  }

  // 1. Spawn a brand-new task in an isolated child worktree + top tab
  if (parsed.kind === 'spawn') {
    const alias = allocateNextAgentAlias(parsed.agent, existingAliases)
    const tabId = `tc_tab_${detail.group.id}_${alias}`
    const branchName = `tc/${detail.group.id.replace(/^tcg_/, '')}/${alias}`
    const title = deriveTaskTitle(alias, parsed.prompt || '图片任务')

    let worktreeId: string | null = detail.group.workspaceId
    let worktreePath: string | null = detail.group.repoPath

    // Attempt to create an isolated child git worktree via Orca's native worktree IPC
    try {
      const worktreeResult = (await window.api?.worktrees?.create({
        repoId: detail.group.repoId,
        name: `${detail.group.id.slice(-4)}-${alias}`,
        branchName,
        baseBranch: detail.group.baseBranch
      } as Parameters<typeof window.api.worktrees.create>[0])) as
        | { worktree?: { id?: string; path?: string }; id?: string; path?: string }
        | undefined
      worktreeId = worktreeResult?.worktree?.id ?? worktreeResult?.id ?? worktreeId
      worktreePath = worktreeResult?.worktree?.path ?? worktreeResult?.path ?? worktreePath
    } catch {
      // If worktree creation fails in offline/dev mock mode, keep base path and surface warning in task card.
    }

    const session = await createStructuredSessionSafe({
      agent: parsed.agent,
      cwd: worktreePath ?? detail.group.repoPath,
      worktreeId,
      title
    })

    const task = await api.createTask({
      groupId: detail.group.id,
      alias,
      agent: parsed.agent,
      title,
      prompt: parsed.prompt,
      worktreeId,
      worktreePath,
      branchName,
      sessionId: session.sessionId,
      tabId,
      surface: session.surface
    })
    store.upsertTask(task)

    const userMsg = await api.appendMessage({
      groupId: detail.group.id,
      senderKind: 'user',
      senderAlias: 'user',
      targetAlias: alias,
      content: params.rawInput.trim() || `@${alias} [图片]`,
      attachments: params.attachments,
      taskId: task.id
    })
    store.appendMessageLocal(userMsg)

    if (session.sessionId) {
      const sent = await sendTurnToSessionSafe({
        sessionId: session.sessionId,
        text: parsed.prompt || '请结合附带图片完成任务。',
        attachments: params.attachments
      })
      if (!sent) {
        const updated = await api.updateTask({
          taskId: task.id,
          patch: { status: 'error', errorMessage: '无法向会话发送初始消息，请点击跳转检查。' }
        })
        if (updated) {
          store.upsertTask(updated)
        }
      }
    }
    return
  }

  // 2. Follow up on an existing numbered task (`@claude0001 ...`)
  if (parsed.kind === 'followup') {
    const targetTask: TaskConsoleTask | undefined = detail.tasks.find(
      (t) => t.alias.toLowerCase() === parsed.alias.toLowerCase()
    )
    const userMsg = await api.appendMessage({
      groupId: detail.group.id,
      senderKind: 'user',
      senderAlias: 'user',
      targetAlias: targetTask?.alias ?? parsed.alias,
      content: params.rawInput.trim(),
      attachments: params.attachments,
      taskId: targetTask?.id ?? null
    })
    store.appendMessageLocal(userMsg)

    if (!targetTask) {
      const sysMsg = await api.appendMessage({
        groupId: detail.group.id,
        senderKind: 'system',
        senderAlias: 'system',
        targetAlias: null,
        content: `未找到编号为 @${parsed.alias} 的任务实例。如需新建任务，请直接输入 @${parsed.agent} + 任务描述。`
      })
      store.appendMessageLocal(sysMsg)
      return
    }

    const updatedRunning = await api.updateTask({
      taskId: targetTask.id,
      patch: { status: 'running', errorMessage: null }
    })
    if (updatedRunning) {
      store.upsertTask(updatedRunning)
    }

    if (targetTask.sessionId) {
      await sendTurnToSessionSafe({
        sessionId: targetTask.sessionId,
        text: parsed.prompt || '请查看补充图片并继续。',
        attachments: params.attachments
      })
    }
    return
  }

  // 3. No @mention -> send directly to the Master Console's own model
  const userMsg = await api.appendMessage({
    groupId: detail.group.id,
    senderKind: 'user',
    senderAlias: 'user',
    targetAlias: 'master',
    content: params.rawInput.trim() || '[图片]',
    attachments: params.attachments
  })
  store.appendMessageLocal(userMsg)

  const masterSessionId = await ensureMasterSession(detail.group)
  if (masterSessionId) {
    await sendTurnToSessionSafe({
      sessionId: masterSessionId,
      text: parsed.prompt || '请查看图片并协助处理。',
      attachments: params.attachments
    })
  }
}

/**
 * Trigger one-click merge of all completed child worktree branches via the Master Console model.
 */
export async function triggerGroupWorktreeMerge(params: {
  groupId: string
  useIntegrationBranch: boolean
}): Promise<void> {
  const api = window.api?.taskConsole
  const store = useTaskConsoleStore.getState()
  const detail = store.detail
  if (!api || !detail || detail.group.id !== params.groupId) {
    return
  }

  const mergePlan = await api.prepareMerge({
    groupId: params.groupId,
    useIntegrationBranch: params.useIntegrationBranch
  })

  if (mergePlan.branchesToMerge.length === 0) {
    const sysMsg = await api.appendMessage({
      groupId: params.groupId,
      senderKind: 'system',
      senderAlias: 'system',
      content: '当前集合体没有可合并的子 worktree 分支。'
    })
    store.appendMessageLocal(sysMsg)
    return
  }

  const mergePrompt = buildGroupMergePrompt(detail.group.title, mergePlan)
  const sysMsg = await api.appendMessage({
    groupId: params.groupId,
    senderKind: 'system',
    senderAlias: 'system',
    targetAlias: 'master',
    content: `已发起一键合并（目标分支：${mergePlan.targetBranch}，共 ${mergePlan.branchesToMerge.length} 个子分支），交由主控模型 ${detail.group.masterAgent} 执行；若遇冲突将弹出提问卡片征求你的意见。`
  })
  store.appendMessageLocal(sysMsg)

  const masterSessionId = await ensureMasterSession(detail.group)
  if (masterSessionId) {
    await sendTurnToSessionSafe({
      sessionId: masterSessionId,
      text: mergePrompt,
      attachments: []
    })
  }
}

/**
 * Route an answer submitted from the Master Console's mirrored Question Card
 * directly back to the child agent (or master model) session.
 */
export async function submitMirroredPromptAnswer(
  prompt: TaskConsolePendingPrompt,
  response: AgentSessionPromptResponse
): Promise<void> {
  const method =
    prompt.kind === 'approval' ? 'agentSession.respondToApproval' : 'agentSession.respondToQuestion'
  const fields: Record<string, unknown> = {
    itemId: prompt.itemId,
    expectedRevision: prompt.revision,
    ...(response.kind === 'option'
      ? {
          optionId: response.optionId,
          ...(response.feedback !== undefined ? { feedback: response.feedback } : {})
        }
      : { answers: response.answers })
  }

  await callStructuredAgentSession(LOCAL_RUNTIME_TARGET, method, {
    sessionId: prompt.sessionId,
    ...fields
  })

  const store = useTaskConsoleStore.getState()
  store.removePendingPrompt(prompt.id)

  const matchingTask = store.detail?.tasks.find((t) => t.sessionId === prompt.sessionId)
  if (matchingTask && window.api?.taskConsole) {
    const updated = await window.api.taskConsole.updateTask({
      taskId: matchingTask.id,
      patch: { status: 'running' }
    })
    if (updated) {
      store.upsertTask(updated)
    }
  }
}
