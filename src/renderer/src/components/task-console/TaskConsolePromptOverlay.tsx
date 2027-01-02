import React, { useState } from 'react'
import { ChevronLeft, ChevronRight, MessageSquareWarning } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { NativeChatStructuredQuestionCard } from '@/components/native-chat/prompts/NativeChatStructuredQuestionCard'
import { NativeChatApprovalCard } from '@/components/native-chat/prompts/NativeChatApprovalCard'
import { chatApprovalFromJournal } from '../../../../shared/native-chat/input/native-chat-interactive-prompt'
import type { AgentSessionPromptResponse } from '../../../../shared/agent-session/requests/prompts/agent-session-question-answer'
import { mutateTaskConsoleSession } from './task-console-session-runtime'
import { submitMirroredPromptAnswer } from './task-console-answer-route'
import { useTaskConsoleStore } from './task-console-store'

/**
 * Mirrors pending Question Cards / decision prompts from any child agent (e.g. `claude0001`)
 * or the Master Console merge model directly inside the Master Console panel,
 * reusing Orca's native `NativeChatStructuredQuestionCard`.
 */
export function TaskConsolePromptOverlay({
  groupId,
  sessionId
}: {
  groupId: string
  sessionId?: string
}): React.JSX.Element | null {
  const t = useTranslate()
  const pendingPrompts = useTaskConsoleStore((s) => s.pendingPrompts)
  const removePendingPrompt = useTaskConsoleStore((s) => s.removePendingPrompt)
  const consumePendingRouteContext = useTaskConsoleStore((s) => s.consumePendingRouteContext)
  const setError = useTaskConsoleStore((s) => s.setError)

  const groupPrompts = pendingPrompts.filter(
    (p) => p.groupId === groupId && (sessionId === undefined || p.sessionId === sessionId)
  )
  const [index, setIndex] = useState(0)
  const [submitting, setSubmitting] = useState(false)

  if (groupPrompts.length === 0) {
    return null
  }

  const safeIndex = Math.min(index, groupPrompts.length - 1)
  const activePrompt = groupPrompts[safeIndex]
  const runAction = async (action: () => Promise<void>): Promise<void> => {
    setSubmitting(true)
    try {
      await action()
    } catch (error) {
      setError(error instanceof Error ? error.message : String(error))
    }
    setSubmitting(false)
  }
  const answer = (response: AgentSessionPromptResponse): Promise<void> =>
    runAction(() => submitMirroredPromptAnswer(activePrompt, response))
  const cancel = (): void => {
    void runAction(async () => {
      if (!consumePendingRouteContext(activePrompt.id)) {
        await mutateTaskConsoleSession(activePrompt.sessionId, 'agentSession.cancel', {
          prompt: { itemId: activePrompt.itemId, expectedRevision: activePrompt.revision }
        })
      }
      removePendingPrompt(activePrompt.id)
    })
  }

  return (
    <div
      data-testid="task-console-question-overlay"
      className="mx-auto mb-3 w-full max-w-3xl rounded-xl border border-amber-500/40 bg-background/95 p-3 shadow-lg backdrop-blur"
    >
      <div className="mb-2 flex items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-1.5 font-medium text-amber-600 dark:text-amber-400">
          <MessageSquareWarning className="size-4" />
          <span>
            {t('settings.taskConsole.previewInputRequested', '{{agent}} is asking for your input', {
              agent: activePrompt.sourceLabel
            })}
          </span>
        </div>
        {groupPrompts.length > 1 ? (
          <div className="flex items-center gap-1 text-muted-foreground">
            <button
              type="button"
              disabled={safeIndex === 0}
              onClick={() => setIndex(Math.max(0, safeIndex - 1))}
              className="rounded p-0.5 hover:bg-accent disabled:opacity-40"
            >
              <ChevronLeft className="size-3.5" />
            </button>
            <span>
              {safeIndex + 1}/{groupPrompts.length}
            </span>
            <button
              type="button"
              disabled={safeIndex >= groupPrompts.length - 1}
              onClick={() => setIndex(Math.min(groupPrompts.length - 1, safeIndex + 1))}
              className="rounded p-0.5 hover:bg-accent disabled:opacity-40"
            >
              <ChevronRight className="size-3.5" />
            </button>
          </div>
        ) : null}
      </div>

      {activePrompt.approval ? (
        <NativeChatApprovalCard
          approval={chatApprovalFromJournal(activePrompt.approval)}
          memoryKey={`task-console:${activePrompt.id}:${activePrompt.revision}`}
          isSubmitting={submitting}
          onChoose={(optionId) => void answer({ kind: 'option', optionId })}
          onCancel={cancel}
          placement="stacked"
        />
      ) : (
        <NativeChatStructuredQuestionCard
          questions={activePrompt.questions}
          memoryKey={`task-console:${activePrompt.id}:${activePrompt.revision}`}
          isSubmitting={submitting}
          onAnswer={answer}
          onCancel={cancel}
        />
      )}
    </div>
  )
}
