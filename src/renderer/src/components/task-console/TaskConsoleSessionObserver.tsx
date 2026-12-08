import { useEffect } from 'react'
import { useStructuredAgentSessionRead } from '@/components/native-chat/session/structured/read/use-structured-agent-session-read'
import { pendingStructuredSessionPrompts } from '../../../../shared/agent-session/view/structured-agent-session-message-projection'
import { projectStructuredAgentSessionStatusSummary } from '../../../../shared/agent-session/view/structured-agent-session-projection'
import { agentSessionPromptQuestions } from '../../../../shared/agent-session/requests/prompts/agent-session-question-answer'
import { currentStructuredAgentSessionAnswer } from '../../../../shared/agent-session/requests/structured-agent-session-current-answer'
import { LOCAL_RUNTIME_TARGET } from './task-console-session-runtime'
import { useTaskConsoleStore } from './task-console-store'

export function TaskConsoleSessionObserver({
  groupId,
  sessionId,
  alias,
  taskId
}: {
  groupId: string
  sessionId: string
  alias: string
  taskId?: string
}): null {
  const { state, readCurrent } = useStructuredAgentSessionRead({
    sessionId,
    target: LOCAL_RUNTIME_TARGET,
    isViewed: false
  })

  useEffect(() => {
    const store = useTaskConsoleStore.getState()
    return () => store.replaceSessionPrompts(sessionId, [])
  }, [sessionId])

  useEffect(() => {
    if (!readCurrent) {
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
    if (!taskId) {
      const savedIds = new Set(store.detail?.messages.map((message) => message.id))
      for (const { itemId, body, observedAt } of state.items) {
        if (
          body.kind !== 'message' ||
          body.role !== 'assistant' ||
          body.completedAt === undefined
        ) {
          continue
        }
        if (savedIds.has(JSON.stringify([groupId, sessionId, itemId]))) {
          continue
        }
        const content = body.blocks
          .flatMap((block) => (block.type === 'text' ? [block.text] : []))
          .join('\n')
          .trim()
        if (content) {
          void api
            .appendMessage({
              groupId,
              senderKind: 'master',
              senderAlias: 'master',
              content,
              source: { sessionId, itemId, observedAt }
            })
            .then(store.appendMessageLocal, reportError)
        }
      }
      return
    }

    const task = store.detail?.tasks.find(
      (item) => item.id === taskId && item.sessionId === sessionId
    )
    if (!task) {
      return
    }
    const projection = projectStructuredAgentSessionStatusSummary(
      state.items,
      state.submissions,
      state.fence
    )
    const working = state.working ?? projection.status === 'working'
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
    if (status !== task.status || summary !== task.lastSummary) {
      void api
        .updateTask({
          taskId,
          expectedSessionId: sessionId,
          patch: {
            status,
            lastSummary: summary,
            errorMessage: status === 'error' ? (task.errorMessage ?? '本次会话未成功完成。') : null
          }
        })
        .then((updated) => {
          if (updated) {
            store.upsertTask(updated)
          }
        }, reportError)
    }
  }, [alias, groupId, readCurrent, sessionId, state, taskId])

  return null
}
