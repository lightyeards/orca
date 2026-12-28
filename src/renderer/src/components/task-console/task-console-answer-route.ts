import type { AgentSessionPromptResponse } from '../../../../shared/agent-session/requests/prompts/agent-session-question-answer'
import type { TaskConsolePendingPrompt } from '../../../../shared/task-console/task-console-types'
import { dispatchTaskConsoleMessage } from './task-console-dispatcher'
import { recordConfirmedPromptDecision } from './task-console-decision-service'
import { mutateTaskConsoleSession } from './task-console-session-runtime'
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
  const routeCtx = store.pendingRouteContexts[prompt.id]
  if (routeCtx) {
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
      store.consumePendingRouteContext(prompt.id)
      store.removePendingPrompt(prompt.id)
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

  await mutateTaskConsoleSession(
    prompt.sessionId,
    method,
    fields,
    `agentSession.respondTo:${prompt.kind}`
  )
  if (prompt.kind === 'question') {
    void recordConfirmedPromptDecision(prompt, response)
  }
  store.removePendingPrompt(prompt.id)
}
