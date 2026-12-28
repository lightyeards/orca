import { useEffect, useRef } from 'react'
import { useStructuredAgentSessionRead } from '@/components/native-chat/session/structured/read/use-structured-agent-session-read'
import { translate } from '@/i18n/i18n'
import { pendingStructuredSessionPrompts } from '../../../../shared/agent-session/view/structured-agent-session-message-projection'
import { projectStructuredAgentSessionStatusSummary } from '../../../../shared/agent-session/view/structured-agent-session-projection'
import { agentSessionPromptQuestions } from '../../../../shared/agent-session/requests/prompts/agent-session-question-answer'
import { currentStructuredAgentSessionAnswer } from '../../../../shared/agent-session/requests/structured-agent-session-current-answer'
import { latestStructuredAgentSessionTurn } from '../../../../shared/agent-session/view/structured-agent-session-live-turn'
import {
  setTaskConsoleRunningStart,
  taskConsoleSettledTurnUpdates
} from './task-console-execution-time'
import { LOCAL_RUNTIME_TARGET } from './task-console-session-runtime'
import { distillTaskConsoleDecisions } from './task-console-decision-service'
import { processTaskMailboxTurn } from './task-console-mailbox-service'
import {
  clearTaskConsoleSessionActivity,
  recordTaskConsoleSessionActivity
} from './task-console-stall-watchdog'
import { useTaskConsoleStore } from './task-console-store'
import { useTaskConsoleExecutionHistory } from './use-task-console-execution-history'
import {
  projectTaskConsoleMasterReplies,
  type TaskConsoleMasterActivity
} from './task-console-master-replies'
import { extractTaskConsoleThinkingProcess } from './task-console-thinking-process'

export function TaskConsoleSessionObserver({
  groupId,
  sessionId,
  alias,
  taskId,
  showMasterReplyText,
  onMasterActivity
}: {
  groupId: string
  sessionId: string
  alias: string
  taskId?: string
  showMasterReplyText?: boolean
  onMasterActivity?: (activity: TaskConsoleMasterActivity) => void
}): null {
  const { state, readCurrent } = useStructuredAgentSessionRead({
    sessionId,
    target: LOCAL_RUNTIME_TARGET,
    isViewed: false,
    showsReplyText: showMasterReplyText
  })
  const pendingMasterWrites = useRef(new Set<string>())
  const distilledHandoffTurns = useRef(new Set<string>())
  useTaskConsoleExecutionHistory(taskId, sessionId, readCurrent && state.hasOlder)

  useEffect(() => {
    const store = useTaskConsoleStore.getState()
    return () => {
      store.replaceSessionPrompts(sessionId, [])
      clearTaskConsoleSessionActivity(sessionId)
      if (taskId) {
        setTaskConsoleRunningStart(sessionId)
      }
    }
  }, [sessionId, taskId])

  useEffect(() => {
    if (!readCurrent) {
      clearTaskConsoleSessionActivity(sessionId)
      if (taskId) {
        setTaskConsoleRunningStart(sessionId)
      }
      onMasterActivity?.({ sessionId, replies: [], working: false, thinking: null })
      return
    }
    const store = useTaskConsoleStore.getState()
    const prompts = pendingStructuredSessionPrompts({
      journalItems: state.items,
      currentRequests: state.currentRequests,
      actionablePromptIds: state.actionablePromptIds
    })
    store.replaceSessionPrompts(
      sessionId,
      prompts.map(({ itemId, revision, body, observedAt }) => ({
        id: `${sessionId}:${itemId}`,
        groupId,
        sourceAlias: alias,
        sourceLabel: taskId ? `@${alias}` : '主控模型',
        sessionId,
        itemId,
        revision,
        kind: body.kind,
        questions: body.kind === 'question' ? agentSessionPromptQuestions(body) : [],
        ...(body.kind === 'approval' ? { approval: body } : {}),
        createdAt: observedAt
      }))
    )

    const reportError = (error: unknown): void => {
      useTaskConsoleStore
        .getState()
        .setError(error instanceof Error ? error.message : String(error))
    }
    const api = window.api.taskConsole
    const latestTurn =
      state.latestTurn === undefined
        ? latestStructuredAgentSessionTurn(state.items)
        : state.latestTurn
    const tailItem = state.items.at(-1)
    const activityFingerprint = [
      state.items.length,
      tailItem?.itemId ?? '',
      tailItem?.revision ?? 0,
      tailItem?.observedAt ?? 0,
      latestTurn?.itemId ?? '',
      state.activity?.text ?? ''
    ].join('|')
    if (!taskId) {
      const savedIds = new Set(store.detail?.messages.map((message) => message.id))
      const replies = projectTaskConsoleMasterReplies(
        state.items,
        latestTurn,
        savedIds,
        groupId,
        sessionId
      )
      const masterWorking =
        prompts.length === 0 && (state.working ?? latestTurn?.turn.state === 'running')
      const thinking = extractTaskConsoleThinkingProcess(
        state.items,
        latestTurn,
        masterWorking,
        state.activity?.text
      )
      if (masterWorking) {
        recordTaskConsoleSessionActivity({
          sessionId,
          groupId,
          taskId: null,
          alias: 'master',
          fingerprint: activityFingerprint,
          lastStepSummary: state.activity?.text || thinking?.livePreview || null
        })
      } else {
        clearTaskConsoleSessionActivity(sessionId)
      }
      onMasterActivity?.({
        sessionId,
        replies: replies.map(({ message }) => message),
        working: masterWorking,
        thinking
      })
      const pending = pendingMasterWrites.current
      for (const { itemId, message, settled } of replies) {
        if (!settled || pending.has(message.id)) {
          continue
        }
        pending.add(message.id)
        void api
          .appendMessage({
            groupId,
            senderKind: message.senderKind,
            senderAlias: message.senderAlias,
            content: message.content,
            source: { sessionId, itemId, observedAt: message.createdAt }
          })
          .then(store.appendMessageLocal, reportError)
          .finally(() => pending.delete(message.id))
      }
      return
    }

    const task = store.detail?.tasks.find(
      (item) => item.id === taskId && item.sessionId === sessionId
    )
    if (!task) {
      return
    }
    const turn = latestTurn?.turn
    setTaskConsoleRunningStart(
      sessionId,
      turn?.state === 'running' &&
        turn.startedAt &&
        Number.isFinite(turn.startedAt) &&
        turn.startedAt > 0
        ? turn.startedAt
        : undefined
    )
    const executionTurnMs = taskConsoleSettledTurnUpdates(
      sessionId,
      state.items,
      latestTurn,
      task.executionTurnMs
    )
    const projection = projectStructuredAgentSessionStatusSummary(
      state.items,
      state.submissions,
      state.fence
    )
    const working = state.working ?? projection.status === 'working'
    if (working && prompts.length === 0) {
      recordTaskConsoleSessionActivity({
        sessionId,
        groupId,
        taskId,
        alias,
        fingerprint: activityFingerprint,
        lastStepSummary: state.activity?.text ?? null
      })
    } else {
      clearTaskConsoleSessionActivity(sessionId)
    }
    const outcome =
      state.latestTurn?.turn.state === 'running'
        ? null
        : (projection.turnOutcome ?? state.latestTurn?.turn.outcome)
    const status =
      prompts.length > 0
        ? 'waiting_input'
        : working
          ? 'running'
          : outcome === 'success'
            ? 'completed'
            : outcome && outcome !== 'superseded'
              ? 'error'
              : task.status
    const summary =
      status === 'completed'
        ? currentStructuredAgentSessionAnswer(state.items, [], undefined, false, state.fence) ||
          task.lastSummary
        : task.lastSummary
    if (status === 'completed' && !working && latestTurn && summary) {
      void processTaskMailboxTurn({
        groupId,
        task,
        sessionId,
        turnId: latestTurn.itemId,
        assistantText: summary
      }).catch(() => {})
    }
    const activeHandoff = store.chatHandoff
    if (
      status === 'completed' &&
      !working &&
      latestTurn &&
      activeHandoff &&
      activeHandoff.groupId === groupId &&
      activeHandoff.taskId === taskId &&
      (latestTurn.turn.completedAt ?? latestTurn.observedAt) >= activeHandoff.startedAt
    ) {
      const turnKey = `${sessionId}:${latestTurn.itemId}`
      if (!distilledHandoffTurns.current.has(turnKey) && store.detail) {
        distilledHandoffTurns.current.add(turnKey)
        const currentDetail = store.detail
        void distillTaskConsoleDecisions({
          detail: currentDetail,
          focusTaskId: taskId
        }).catch(() => {})
      }
    }
    if (
      task.taskKind === 'integration' &&
      latestTurn?.turn.state !== 'running' &&
      latestTurn &&
      !working
    ) {
      const itemId = `integration-report:${latestTurn.itemId}`
      const messageId = JSON.stringify([groupId, sessionId, itemId])
      const report =
        status === 'completed'
          ? summary
          : status === 'error'
            ? (task.errorMessage ??
              translate(
                'settings.taskConsole.merge.runFailed',
                'The integration session did not complete.'
              ))
            : null
      if (report && !store.detail?.messages.some((message) => message.id === messageId)) {
        const label = translate(
          'settings.taskConsole.merge.report',
          'Master agent’s integration report'
        )
        void api
          .appendMessage({
            groupId,
            taskId,
            senderKind: 'agent',
            senderAlias: alias,
            targetAlias: 'master',
            content: `${label}\n\n${report}`,
            source: {
              sessionId,
              itemId,
              observedAt: latestTurn.turn.completedAt ?? latestTurn.observedAt
            }
          })
          .then(store.appendMessageLocal, reportError)
      }
    }
    const changedStatus = status !== task.status || summary !== task.lastSummary
    const changedTiming = Object.keys(executionTurnMs).length > 0
    if (changedStatus || changedTiming) {
      void api
        .updateTask({
          taskId,
          expectedSessionId: sessionId,
          patch: {
            ...(changedStatus
              ? {
                  status,
                  lastSummary: summary,
                  errorMessage:
                    status === 'error' ? (task.errorMessage ?? '本次会话未成功完成。') : null
                }
              : {}),
            ...(changedTiming ? { executionTurnMs } : {})
          }
        })
        .then((updated) => {
          if (
            updated &&
            useTaskConsoleStore
              .getState()
              .detail?.tasks.some((item) => item.id === taskId && item.sessionId === sessionId)
          ) {
            store.upsertTask(updated)
          }
        }, reportError)
    }
  }, [alias, groupId, onMasterActivity, readCurrent, sessionId, state, taskId])

  return null
}
