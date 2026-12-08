import { callStructuredAgentSession } from '@/runtime/native-chat/requests/structured-agent-session-call'
import type { AgentSessionPromptResponse } from '../../../../shared/agent-session/requests/prompts/agent-session-question-answer'
import type { TaskConsolePendingPrompt } from '../../../../shared/task-console/task-console-types'
import { dispatchTaskConsoleMessage } from './task-console-dispatcher'
import { LOCAL_RUNTIME_TARGET } from './task-console-session-runtime'
import { useTaskConsoleStore } from './task-console-store'

/**
 * Route an answer submitted from the Master Console's mirrored Question Card
 * directly back to the child agent (or master model) session.
 */
export async function submitMirroredPromptAnswer(
  prompt: TaskConsolePendingPrompt,
  response: AgentSessionPromptResponse
): Promise<void> {
  const store = useTaskConsoleStore.getState()
  const routeCtx = store.consumePendingRouteContext(prompt.id)
  if (routeCtx) {
    store.removePendingPrompt(prompt.id)
    const selectedHandle =
      response.kind === 'option'
        ? response.optionId
        : (response.answers?.[0]?.optionIds?.[0] ??
          response.answers?.[0]?.other?.trim().replace(/^@/, '') ??
          '')
    if (selectedHandle) {
      await dispatchTaskConsoleMessage({
        groupId: routeCtx.groupId,
        rawInput: `@${selectedHandle} ${routeCtx.prompt}`,
        attachments: routeCtx.attachments
      })
    }
    return
  }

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
