import type {
  TaskConsoleEffortLevel,
  TaskConsoleTask
} from '../../../../shared/task-console/task-console-types'
import { closeStructuredAgentSession } from '@/runtime/native-chat/requests/structured-agent-session-close'
import { taskConsoleSettledTurnUpdates } from './task-console-execution-time'
import {
  createTaskConsoleSession,
  LOCAL_RUNTIME_TARGET,
  mutateTaskConsoleSession,
  readTaskConsoleHistory,
  sendTaskConsoleTurn,
  wireTaskConsoleModel
} from './task-console-session-runtime'
import { useTaskConsoleStore } from './task-console-store'
import {
  assertTaskConsoleSessionCanSwitch,
  buildTaskConsoleHandoffPrompt
} from './task-console-model-handoff'

export async function switchTaskConsoleModel(params: {
  task: TaskConsoleTask
  ccSwitchProviderId: string | null
  model: string | null
  effort: TaskConsoleEffortLevel
}): Promise<void> {
  const api = window.api.taskConsole
  const store = useTaskConsoleStore.getState()
  const task = store.detail?.tasks.find((item) => item.id === params.task.id)
  if (
    !task ||
    task.sessionId !== params.task.sessionId ||
    task.taskKind === 'reference' ||
    !task.worktreeId ||
    !task.sessionId
  ) {
    throw new Error('任务尚未绑定可切换的会话，或会话已变更。')
  }
  if (store.modelSwitchTaskIds.includes(task.id)) {
    return
  }
  store.setTaskModelSwitching(task.id, true)
  try {
    const sessionId = task.sessionId
    const supportsCCSwitch = task.agent === 'claude' || task.agent === 'dsh'
    const currentProvider = supportsCCSwitch
      ? await api.getSessionCCSwitchProvider(sessionId)
      : null
    const handoff = params.ccSwitchProviderId !== currentProvider
    if (task.agent === 'dsh' && currentProvider && !params.model && params.model !== task.model) {
      throw new Error('请从当前 CC Switch 提供商选择一个具体的 DeepSeek Harness 模型。')
    }
    if (handoff && (!supportsCCSwitch || !params.ccSwitchProviderId || !params.model)) {
      throw new Error('跨供应商切换需要已保存的兼容 CC Switch 提供商和具体模型名。')
    }
    if (
      !handoff &&
      params.model === task.model &&
      (!params.effort || params.effort === task.effort)
    ) {
      return
    }
    if (
      params.model &&
      (params.model.length > 512 ||
        Array.from(params.model).some(
          (char) => char <= ' ' || char.charCodeAt(0) === 127 || /\s/u.test(char)
        ))
    ) {
      throw new Error('请输入供应商提供的有效模型 ID。')
    }
    if (
      handoff &&
      task.agent === 'claude' &&
      /^(?:default|opusplan|opus|sonnet|haiku)(?:\[\d+m\])?$/i.test(params.model ?? '')
    ) {
      throw new Error('跨供应商切换请输入具体模型 ID，而不是 Claude 档位别名。')
    }
    assertTaskConsoleSessionCanSwitch(await readTaskConsoleHistory(sessionId))
    const settings = {
      model: params.model,
      effort: !handoff && params.model === task.model ? params.effort || task.effort : params.effort
    }
    const updateTask = async (
      sessionIdAfter: string,
      executionTurnMs?: Record<string, number>
    ): Promise<void> => {
      const updated = await api.updateTask({
        taskId: task.id,
        expectedSessionId: sessionId,
        patch: {
          ...settings,
          sessionId: sessionIdAfter,
          ...(executionTurnMs ? { executionTurnMs } : {}),
          ...(handoff ? { status: 'running', errorMessage: null } : {})
        }
      })
      if (!updated) {
        throw new Error('任务会话已变更，请刷新后重试。')
      }
      store.upsertTask(updated)
    }

    if (handoff) {
      const profile = store.profiles.find((item) => item.id === task.profileId)
      const layers = await api.resolvePromptLayers({
        worktreePath: task.worktreePath,
        groupId: task.groupId,
        profileId: task.profileId
      })
      const { sessionId: nextSessionId, effort } = await createTaskConsoleSession({
        ...settings,
        agent: task.agent,
        worktreeId: task.worktreeId,
        profile,
        ccSwitchProviderId: params.ccSwitchProviderId ?? undefined,
        requestWriteApproval: true
      })
      settings.effort = effort
      let text: string
      try {
        const latestHistory = await readTaskConsoleHistory(sessionId)
        assertTaskConsoleSessionCanSwitch(latestHistory)
        if (
          useTaskConsoleStore.getState().detail?.tasks.find((item) => item.id === task.id)
            ?.sessionId !== sessionId
        ) {
          throw new Error('任务会话已变更，请刷新后重试。')
        }
        text = buildTaskConsoleHandoffPrompt({
          alias: task.alias,
          originalPrompt: task.prompt,
          promptLayers: layers.composedSystemBlock,
          page: latestHistory
        })
        // Retiring the source also disables its quota auto-resume, without deleting its journal.
        await closeStructuredAgentSession(LOCAL_RUNTIME_TARGET, sessionId)
        await updateTask(
          nextSessionId,
          taskConsoleSettledTurnUpdates(
            sessionId,
            latestHistory.items,
            latestHistory.latestTurn,
            task.executionTurnMs
          )
        )
      } catch (error) {
        await closeStructuredAgentSession(LOCAL_RUNTIME_TARGET, nextSessionId).catch(() => {})
        throw error
      }
      try {
        await sendTaskConsoleTurn({
          model: settings.model,
          sessionId: nextSessionId,
          agent: task.agent,
          text,
          attachments: []
        })
      } catch (error) {
        const failed = await api.updateTask({
          taskId: task.id,
          expectedSessionId: nextSessionId,
          patch: { status: 'error', errorMessage: '接力消息未确认送达，可在当前标签页重试。' }
        })
        if (failed) {
          store.upsertTask(failed)
        }
        throw error
      }
    } else {
      if (params.model !== task.model) {
        await mutateTaskConsoleSession(sessionId, 'agentSession.setOption', {
          key: 'model',
          value: wireTaskConsoleModel(task.agent, sessionId, params.model) ?? ''
        })
      }
      if (params.effort && (params.model !== task.model || params.effort !== task.effort)) {
        await mutateTaskConsoleSession(sessionId, 'agentSession.setOption', {
          key: 'effort',
          value: params.effort
        })
      }
      await updateTask(sessionId)
    }

    const sysMsg = await api.appendMessage({
      groupId: task.groupId,
      senderKind: 'system',
      senderAlias: 'system',
      targetAlias: task.alias,
      taskId: task.id,
      content: `@${task.alias} 已切换模型为 ${params.model || '默认模型'}（档位：${settings.effort || (handoff ? '供应商默认' : '沿用会话设置')}${handoff ? '，已在原 Worktree 启动接力会话' : '，保留原会话上下文'}）。`
    })
    store.appendMessageLocal(sysMsg)
  } finally {
    store.setTaskModelSwitching(task.id, false)
  }
}
