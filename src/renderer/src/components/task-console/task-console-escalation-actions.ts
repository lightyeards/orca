import { transitionTaskConsolePlan } from '../../../../shared/task-console/task-console-plan'
import type { TaskConsoleTask } from '../../../../shared/task-console/task-console-types'
import { recordDecisionEntry } from './task-console-decision-service'
import type {
  TaskConsoleEscalationItem,
  TaskConsoleEscalationOption
} from './task-console-escalation-types'
import { updateTaskConsoleMailbox } from './task-console-mailbox-service'
import { updateTaskConsolePlan } from './task-console-plan-board'
import {
  cancelTaskConsoleTurn,
  sendTaskConsoleFollowup,
  sendTaskConsoleTurn
} from './task-console-session-runtime'
import {
  clearTaskConsoleSessionActivity,
  snoozeTaskConsoleSessionStall
} from './task-console-stall-watchdog'
import { useTaskConsoleStore } from './task-console-store'

export async function applyTaskConsoleEscalationDecision(input: {
  groupId: string
  tasks: readonly TaskConsoleTask[]
  escalation: TaskConsoleEscalationItem
  decisionText: string
  optionAction?: TaskConsoleEscalationOption['action']
  onOpenChat: () => void
}): Promise<void> {
  const { groupId, tasks, escalation, decisionText, optionAction, onOpenChat } = input
  const store = useTaskConsoleStore.getState()

  if (optionAction === 'open-chat') {
    onOpenChat()
    return
  }
  if (optionAction === 'dismiss') {
    store.resolveEscalation(escalation.id)
    return
  }

  const targetTask = escalation.sourceTaskId
    ? tasks.find((task) => task.id === escalation.sourceTaskId)
    : tasks.find((task) => task.alias.toLowerCase() === escalation.sourceAlias.toLowerCase())
  const targetSessionId = escalation.sessionId ?? targetTask?.sessionId ?? undefined

  if (optionAction === 'snooze-stall') {
    if (targetSessionId) {
      snoozeTaskConsoleSessionStall(targetSessionId)
    } else {
      store.resolveEscalation(escalation.id)
    }
    return
  }
  if (optionAction === 'cancel-turn') {
    if (targetSessionId) {
      await cancelTaskConsoleTurn(targetSessionId).catch(() => false)
      clearTaskConsoleSessionActivity(targetSessionId)
    }
    store.resolveEscalation(escalation.id)
    return
  }
  if (escalation.kind === 'stall') {
    if (targetSessionId) {
      await cancelTaskConsoleTurn(targetSessionId).catch(() => false)
      clearTaskConsoleSessionActivity(targetSessionId)
    }
    if (targetTask?.sessionId) {
      await sendTaskConsoleFollowup(targetTask, decisionText, [])
    } else if (targetSessionId) {
      await sendTaskConsoleTurn({
        sessionId: targetSessionId,
        text: decisionText,
        attachments: []
      })
    }
    store.resolveEscalation(escalation.id)
    return
  }

  if (optionAction === 'accept' && escalation.planId && escalation.planRowId && targetTask) {
    const artifact = await window.api.taskConsole.readPlanArtifact({
      groupId,
      taskId: targetTask.id
    })
    await updateTaskConsolePlan(groupId, escalation.planId, (plan) =>
      transitionTaskConsolePlan(plan, escalation.planRowId!, {
        type: 'accept',
        taskId: targetTask.id,
        evidence: `用户确认放行：${decisionText}`,
        artifact
      })
    )
  } else if (targetTask?.sessionId) {
    await sendTaskConsoleFollowup(
      targetTask,
      `[用户在总控面板确认了决策]\n问题：${escalation.question || escalation.title}\n确认结论：${decisionText}\n请按该结论继续执行。`,
      []
    )
  }

  await recordDecisionEntry({
    groupId,
    category: escalation.kind === 'mailbox' ? 'contract' : 'business',
    title: escalation.title,
    question: escalation.question || escalation.reason,
    decision: decisionText,
    source: escalation.kind === 'mailbox' ? 'mailbox' : 'question-card',
    sourceAlias: escalation.sourceAlias,
    sourceTaskId: targetTask?.id ?? escalation.sourceTaskId,
    sourcePromptId: escalation.id
  }).catch(() => {})

  if (escalation.mailboxMessageId || escalation.contractKey) {
    const now = Date.now()
    await updateTaskConsoleMailbox(groupId, (prev) => ({
      messages: prev.messages.map((item) =>
        escalation.mailboxMessageId && item.id === escalation.mailboxMessageId
          ? { ...item, status: 'answered', updatedAt: now }
          : item
      ),
      contracts: prev.contracts.map((item) =>
        escalation.contractKey && item.key === escalation.contractKey
          ? { ...item, status: 'active', value: decisionText, updatedAt: now }
          : item
      )
    })).catch(() => {})
  }

  const api = window.api?.taskConsole
  if (api) {
    const msg = await api.appendMessage({
      groupId,
      senderKind: 'system',
      senderAlias: 'system',
      targetAlias: escalation.sourceAlias,
      taskId: targetTask?.id ?? null,
      activityKind: 'escalation',
      content: `已确认「${escalation.title}」：${decisionText}（已记入确认清单）`
    })
    useTaskConsoleStore.getState().appendMessageLocal(msg)
  }
  store.resolveEscalation(escalation.id)
}
