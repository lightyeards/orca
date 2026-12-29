import React, { useMemo, useState } from 'react'
import {
  ArrowUpRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  MessageSquareWarning
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { NativeChatStructuredQuestionCard } from '@/components/native-chat/prompts/NativeChatStructuredQuestionCard'
import { NativeChatApprovalCard } from '@/components/native-chat/prompts/NativeChatApprovalCard'
import { chatApprovalFromJournal } from '../../../../shared/native-chat/input/native-chat-interactive-prompt'
import type { AgentSessionPromptResponse } from '../../../../shared/agent-session/requests/prompts/agent-session-question-answer'
import type {
  TaskConsolePendingPrompt,
  TaskConsoleTask
} from '../../../../shared/task-console/task-console-types'

const EMPTY_TASKS: TaskConsoleTask[] = []
import { submitMirroredPromptAnswer } from './task-console-answer-route'
import { applyTaskConsoleEscalationDecision } from './task-console-escalation-actions'
import {
  TaskConsoleEscalationDockCard,
  type DockErrorCardItem
} from './TaskConsoleEscalationDockCard'
import type { TaskConsoleEscalationItem } from './task-console-escalation-types'
import { canRetryAsCheck, recoverFailedTask } from './task-console-recovery'
import { mutateTaskConsoleSession } from './task-console-session-runtime'
import { MASTER_TAB_ID, useTaskConsoleStore } from './task-console-store'

type DockEntry =
  | { type: 'prompt'; id: string; prompt: TaskConsolePendingPrompt }
  | { type: 'escalation'; id: string; escalation: TaskConsoleEscalationItem }
  | { type: 'task-error'; id: string; errorItem: DockErrorCardItem }

function entrySummary(entry: DockEntry): {
  sourceAlias: string
  sourceLabel: string
  headline: string
  sessionId?: string
  taskId?: string | null
} {
  if (entry.type === 'prompt') {
    const first = entry.prompt.questions[0]
    return {
      sourceAlias: entry.prompt.sourceAlias,
      sourceLabel: entry.prompt.sourceLabel,
      headline:
        entry.prompt.kind === 'approval'
          ? entry.prompt.approval?.title || '请求执行权限审批'
          : first?.header || first?.question || '等待你的业务确认',
      sessionId: entry.prompt.sessionId
    }
  }
  if (entry.type === 'escalation') {
    return {
      sourceAlias: entry.escalation.sourceAlias,
      sourceLabel:
        entry.escalation.sourceAlias === 'master' ? '主控' : `@${entry.escalation.sourceAlias}`,
      headline: entry.escalation.title,
      taskId: entry.escalation.sourceTaskId
    }
  }
  return {
    sourceAlias: entry.errorItem.sourceAlias,
    sourceLabel: `@${entry.errorItem.sourceAlias}`,
    headline: entry.errorItem.errorMessage,
    taskId: entry.errorItem.taskId
  }
}

/**
 * Unified bottom-docked confirmation, approval, escalation and error-explanation card.
 * Docks right above the Master Console composer (DeepSeek Harness / NativeChatQuestionCard style),
 * and follows in compact single-line mode on other tabs so no confirmation is ever missed.
 */
export function TaskConsolePromptOverlay({
  groupId,
  sessionId,
  excludeSessionId,
  compactOnly = false,
  inlineExpandable = false
}: {
  groupId: string
  sessionId?: string
  excludeSessionId?: string
  compactOnly?: boolean
  inlineExpandable?: boolean
}): React.JSX.Element | null {
  const t = useTranslate()
  const detail = useTaskConsoleStore((s) => s.detail)
  const pendingPrompts = useTaskConsoleStore((s) => s.pendingPrompts)
  const escalations = useTaskConsoleStore((s) => s.escalations)
  const dismissedErrorVersions = useTaskConsoleStore((s) => s.dismissedErrorVersions)
  const collapsed = useTaskConsoleStore((s) => s.promptDockCollapsed)
  const overviewDockOpen = useTaskConsoleStore((s) => s.overviewPromptDockOpen)
  const focusedPromptAlias = useTaskConsoleStore((s) => s.focusedPromptAlias)
  const openOverviewPromptDock = useTaskConsoleStore((s) => s.openOverviewPromptDock)
  const closeOverviewPromptDock = useTaskConsoleStore((s) => s.closeOverviewPromptDock)
  const sidebarCollapsed = useTaskConsoleStore((s) => s.sidebarCollapsed)
  const taskListCollapsed = useTaskConsoleStore((s) => s.taskListCollapsed)
  const wideMode = sidebarCollapsed && taskListCollapsed
  const setCollapsed = useTaskConsoleStore((s) => s.setPromptDockCollapsed)
  const removePendingPrompt = useTaskConsoleStore((s) => s.removePendingPrompt)
  const consumePendingRouteContext = useTaskConsoleStore((s) => s.consumePendingRouteContext)
  const resolveEscalation = useTaskConsoleStore((s) => s.resolveEscalation)
  const dismissTaskErrorPrompt = useTaskConsoleStore((s) => s.dismissTaskErrorPrompt)
  const openAndFocusTaskTab = useTaskConsoleStore((s) => s.openAndFocusTaskTab)
  const setActiveConsoleTabId = useTaskConsoleStore((s) => s.setActiveConsoleTabId)
  const setChatHandoff = useTaskConsoleStore((s) => s.setChatHandoff)
  const setError = useTaskConsoleStore((s) => s.setError)

  const [index, setIndex] = useState(0)
  const [submitting, setSubmitting] = useState(false)

  const tasks = detail?.group.id === groupId ? detail.tasks : EMPTY_TASKS

  const entries = useMemo<DockEntry[]>(() => {
    const promptEntries: DockEntry[] = pendingPrompts
      .filter(
        (p) =>
          p.groupId === groupId &&
          (sessionId === undefined || p.sessionId === sessionId) &&
          (excludeSessionId === undefined || p.sessionId !== excludeSessionId)
      )
      .map((prompt) => ({ type: 'prompt', id: prompt.id, prompt }))

    if (sessionId !== undefined) {
      return promptEntries
    }

    const escalationEntries: DockEntry[] = escalations
      .filter((item) => item.groupId === groupId)
      .map((escalation) => ({ type: 'escalation', id: escalation.id, escalation }))

    const errorEntries: DockEntry[] = tasks
      .filter(
        (task) =>
          !task.archived &&
          task.status === 'error' &&
          task.taskKind !== 'integration' &&
          dismissedErrorVersions[task.id] !== task.updatedAt &&
          (excludeSessionId === undefined || task.sessionId !== excludeSessionId)
      )
      .map((task) => ({
        type: 'task-error',
        id: `error:${task.id}:${task.updatedAt}`,
        errorItem: {
          kind: 'task-error',
          id: `error:${task.id}:${task.updatedAt}`,
          taskId: task.id,
          sourceAlias: task.alias,
          errorMessage: task.errorMessage || '本次会话未成功完成。',
          canRetryReadOnly: canRetryAsCheck(task),
          updatedAt: task.updatedAt
        }
      }))

    return [...promptEntries, ...escalationEntries, ...errorEntries]
  }, [
    dismissedErrorVersions,
    escalations,
    excludeSessionId,
    groupId,
    pendingPrompts,
    sessionId,
    tasks
  ])

  if (entries.length === 0) {
    return null
  }

  const focusedIdx =
    inlineExpandable && focusedPromptAlias
      ? entries.findIndex(
          (entry) =>
            entrySummary(entry).sourceAlias.toLowerCase() === focusedPromptAlias.toLowerCase()
        )
      : -1
  const safeIndex = focusedIdx !== -1 ? focusedIdx : Math.min(index, entries.length - 1)
  const active = entries[safeIndex]
  const isCollapsed = inlineExpandable ? !overviewDockOpen : compactOnly || collapsed
  const collapseDock = (): void => {
    if (inlineExpandable) {
      closeOverviewPromptDock()
    } else {
      setCollapsed(true)
    }
  }
  const meta = entrySummary(active)
  const linkedTask = meta.taskId
    ? tasks.find((task) => task.id === meta.taskId)
    : meta.sessionId
      ? tasks.find((task) => task.sessionId === meta.sessionId)
      : tasks.find((task) => task.alias.toLowerCase() === meta.sourceAlias.toLowerCase())

  const runAction = async (action: () => Promise<void>): Promise<void> => {
    setSubmitting(true)
    try {
      await action()
    } catch (error) {
      setError(error instanceof Error ? error.message : String(error))
    }
    setSubmitting(false)
  }

  const openLinkedTaskChat = (): void => {
    if (!linkedTask) {
      setActiveConsoleTabId(MASTER_TAB_ID)
      setCollapsed(false)
      return
    }
    setChatHandoff({
      groupId,
      taskId: linkedTask.id,
      alias: linkedTask.alias,
      title: meta.headline,
      reason:
        active.type === 'escalation'
          ? active.escalation.reason
          : active.type === 'task-error'
            ? active.errorItem.errorMessage
            : '',
      ...(active.type === 'prompt' ? { promptId: active.prompt.id } : {}),
      ...(active.type === 'escalation' ? { escalationId: active.escalation.id } : {}),
      startedAt: Date.now()
    })
    openAndFocusTaskTab(linkedTask)
  }

  const handleEscalationDecision = (
    escalation: TaskConsoleEscalationItem,
    decisionText: string,
    optionAction?: TaskConsoleEscalationItem['options'][number]['action']
  ): Promise<void> =>
    applyTaskConsoleEscalationDecision({
      groupId,
      tasks,
      escalation,
      decisionText,
      optionAction,
      onOpenChat: openLinkedTaskChat
    })

  const cancelPrompt = (prompt: TaskConsolePendingPrompt): void =>
    void runAction(async () => {
      if (!consumePendingRouteContext(prompt.id)) {
        await mutateTaskConsoleSession(prompt.sessionId, 'agentSession.cancel', {
          prompt: { itemId: prompt.itemId, expectedRevision: prompt.revision }
        })
      }
      removePendingPrompt(prompt.id)
    })

  if (isCollapsed) {
    return (
      <div
        data-testid="task-console-prompt-dock-collapsed"
        className={
          wideMode
            ? 'mx-auto mb-2 flex w-full max-w-5xl items-center justify-between gap-2 rounded-lg border border-status-warning-border bg-status-warning-background/70 px-3 py-1.5 text-xs'
            : 'mx-auto mb-2 flex w-full max-w-4xl items-center justify-between gap-2 rounded-lg border border-status-warning-border bg-status-warning-background/70 px-3 py-1.5 text-xs'
        }
      >
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <MessageSquareWarning
            className="size-3.5 shrink-0 text-status-warning-text"
            aria-hidden="true"
          />
          <span className="shrink-0 font-semibold text-status-warning-text">
            {t('settings.taskConsole.dock.pendingBadge', '{{count}} pending', {
              count: entries.length
            })}
          </span>
          <span className="shrink-0 font-mono text-foreground">{meta.sourceLabel}</span>
          <span className="truncate text-muted-foreground">{meta.headline}</span>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {linkedTask ? (
            <Button
              type="button"
              size="xs"
              variant="outline"
              data-testid="dock-open-chat-btn"
              onClick={openLinkedTaskChat}
            >
              {t('settings.taskConsole.dock.goToChat', 'Open chat')}
              <ArrowUpRight className="size-3" aria-hidden="true" />
            </Button>
          ) : null}
          <Button
            type="button"
            size="xs"
            variant="secondary"
            data-testid="dock-expand-btn"
            onClick={() => {
              if (inlineExpandable) {
                openOverviewPromptDock()
              } else {
                setCollapsed(false)
                if (compactOnly) {
                  setActiveConsoleTabId(MASTER_TAB_ID)
                }
              }
            }}
          >
            <ChevronUp className="size-3" aria-hidden="true" />
            {inlineExpandable
              ? t('settings.taskConsole.dock.handleInline', 'Handle here')
              : compactOnly
                ? t('settings.taskConsole.dock.handleInMaster', 'Review in master')
                : t('settings.taskConsole.dock.expand', 'Expand')}
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div
      data-testid="task-console-question-overlay"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !submitting) {
          event.stopPropagation()
          collapseDock()
        }
      }}
      className={
        wideMode
          ? 'mx-auto mb-2.5 w-full max-w-5xl rounded-xl border border-question-card-border bg-card p-3 shadow-lg'
          : 'mx-auto mb-2.5 w-full max-w-4xl rounded-xl border border-question-card-border bg-card p-3 shadow-lg'
      }
    >
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-2 text-xs">
        <div className="flex min-w-0 items-center gap-1.5">
          <MessageSquareWarning
            className="size-4 shrink-0 text-status-warning-text"
            aria-hidden="true"
          />
          <span className="rounded-full bg-status-warning-background px-2 py-0.5 text-[11px] font-medium text-status-warning-text">
            {active.type === 'task-error'
              ? t('settings.taskConsole.dock.tagError', 'Error explanation')
              : active.type === 'escalation'
                ? active.escalation.kind === 'stall'
                  ? t('settings.taskConsole.dock.tagStall', 'Possible stall')
                  : t('settings.taskConsole.dock.tagEscalation', 'Decision needed')
                : active.prompt.kind === 'approval'
                  ? t('settings.taskConsole.dock.tagApproval', 'Approval')
                  : t('settings.taskConsole.dock.tagQuestion', 'Confirmation')}
          </span>
          <span className="truncate font-medium text-foreground">
            {t('settings.taskConsole.previewInputRequested', '{{agent}} is asking for your input', {
              agent: meta.sourceLabel
            })}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {entries.length > 1 ? (
            <div className="mr-1 flex items-center gap-0.5 text-muted-foreground">
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                disabled={safeIndex === 0}
                aria-label={t('settings.taskConsole.dock.prevItem', 'Previous item')}
                onClick={() => setIndex(Math.max(0, safeIndex - 1))}
              >
                <ChevronLeft className="size-3.5" />
              </Button>
              <span className="px-1 font-mono text-[11px]">
                {safeIndex + 1}/{entries.length}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                disabled={safeIndex >= entries.length - 1}
                aria-label={t('settings.taskConsole.dock.nextItem', 'Next item')}
                onClick={() => setIndex(Math.min(entries.length - 1, safeIndex + 1))}
              >
                <ChevronRight className="size-3.5" />
              </Button>
            </div>
          ) : null}

          {linkedTask ? (
            <Button
              type="button"
              variant="outline"
              size="xs"
              data-testid="dock-open-chat-btn"
              onClick={openLinkedTaskChat}
            >
              {t('settings.taskConsole.dock.goToChat', 'Open chat')}
              <ArrowUpRight className="size-3" aria-hidden="true" />
            </Button>
          ) : null}

          <Button
            type="button"
            variant="ghost"
            size="xs"
            data-testid="dock-collapse-btn"
            onClick={collapseDock}
          >
            <ChevronDown className="size-3.5" aria-hidden="true" />
            {t('settings.taskConsole.dock.collapse', 'Collapse')}
          </Button>
        </div>
      </div>

      {active.type === 'prompt' ? (
        active.prompt.approval ? (
          <NativeChatApprovalCard
            approval={chatApprovalFromJournal(active.prompt.approval)}
            memoryKey={`task-console:${active.prompt.id}:${active.prompt.revision}`}
            isSubmitting={submitting}
            onChoose={(optionId) =>
              void runAction(() =>
                submitMirroredPromptAnswer(active.prompt, { kind: 'option', optionId })
              )
            }
            onCancel={() => cancelPrompt(active.prompt)}
            placement="stacked"
          />
        ) : (
          <NativeChatStructuredQuestionCard
            questions={active.prompt.questions}
            memoryKey={`task-console:${active.prompt.id}:${active.prompt.revision}`}
            isSubmitting={submitting}
            onAnswer={(response: AgentSessionPromptResponse) =>
              void runAction(() => submitMirroredPromptAnswer(active.prompt, response))
            }
            onCollapse={collapseDock}
            onCancel={() => cancelPrompt(active.prompt)}
          />
        )
      ) : (
        <TaskConsoleEscalationDockCard
          item={active.type === 'escalation' ? active.escalation : active.errorItem}
          submitting={submitting}
          onSelectEscalationOption={(escalation, optionId) => {
            const opt = escalation.options.find((candidate) => candidate.id === optionId)
            if (!opt) {
              return
            }
            void runAction(() => handleEscalationDecision(escalation, opt.label, opt.action))
          }}
          onSubmitEscalationReply={(escalation, reply) => {
            void runAction(() => handleEscalationDecision(escalation, reply, 'reply'))
          }}
          onDismissEscalation={(escalation) => resolveEscalation(escalation.id)}
          onRetryError={(taskId, checkOnly) => {
            const target = tasks.find((task) => task.id === taskId)
            if (!target) {
              return
            }
            void runAction(async () => {
              await recoverFailedTask(target, undefined, checkOnly)
              dismissTaskErrorPrompt(taskId, target.updatedAt)
            })
          }}
          onSendErrorGuidance={(taskId, guidance) => {
            const target = tasks.find((task) => task.id === taskId)
            if (!target) {
              return
            }
            void runAction(async () => {
              await recoverFailedTask(
                target,
                { raw: `@${target.alias} ${guidance}`, text: guidance, attachments: [] },
                false
              )
              dismissTaskErrorPrompt(taskId, target.updatedAt)
            })
          }}
          onDismissError={(taskId, updatedAt) => dismissTaskErrorPrompt(taskId, updatedAt)}
        />
      )}
    </div>
  )
}
