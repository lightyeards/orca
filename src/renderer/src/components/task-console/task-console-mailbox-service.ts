import { createNonSecureContextUuid } from '../../../../shared/identifiers/non-secure-context-uuid'
import {
  parseTaskConsoleMailboxDirectives,
  parseTaskConsoleMailboxState,
  upsertTaskConsoleContract,
  type TaskConsoleContractCategory,
  type TaskConsoleMailboxMessage,
  type TaskConsoleMailboxState,
  type TaskConsoleSharedContract
} from '../../../../shared/task-console/task-console-mailbox'
import {
  resolveMaxCollaborationRounds,
  resolveProfileQuotaTier
} from '../../../../shared/task-console/task-console-quota'
import type { TaskConsoleTask } from '../../../../shared/task-console/task-console-types'
import { sendTaskConsoleFollowup } from './task-console-session-runtime'
import { useTaskConsoleStore } from './task-console-store'

const waitingWrites = new Map<string, Promise<TaskConsoleMailboxState>>()
const processedTurns = new Set<string>()

export async function readTaskConsoleMailbox(
  groupId: string
): Promise<{ state: TaskConsoleMailboxState; revision: number }> {
  const api = window.api?.taskConsole
  if (!api) {
    return { state: { messages: [], contracts: [] }, revision: 0 }
  }
  const saved = await api.getWorkflow({ groupId, kind: 'mailbox' })
  if (!saved) {
    return { state: { messages: [], contracts: [] }, revision: 0 }
  }
  const state = parseTaskConsoleMailboxState(saved.value)
  useTaskConsoleStore.getState().setGroupContractCount(groupId, state.contracts.length)
  return { state, revision: saved.revision }
}

export function updateTaskConsoleMailbox(
  groupId: string,
  updater: (state: TaskConsoleMailboxState) => TaskConsoleMailboxState
): Promise<TaskConsoleMailboxState> {
  const run = (waitingWrites.get(groupId) ?? Promise.resolve(undefined))
    .catch(() => undefined)
    .then(async () => {
      const api = window.api?.taskConsole
      if (!api) {
        return { messages: [], contracts: [] }
      }
      const { state, revision } = await readTaskConsoleMailbox(groupId)
      const next = updater(state)
      if (next === state) {
        return state
      }
      let finalState = next
      try {
        await api.saveWorkflow({
          groupId,
          kind: 'mailbox',
          expectedRevision: revision,
          value: next
        })
      } catch {
        const latest = await readTaskConsoleMailbox(groupId)
        finalState = updater(latest.state)
        await api.saveWorkflow({
          groupId,
          kind: 'mailbox',
          expectedRevision: latest.revision,
          value: finalState
        })
      }
      const store = useTaskConsoleStore.getState()
      store.setGroupContractCount(groupId, finalState.contracts.length)
      store.bumpMailboxRevision()
      return finalState
    })
  waitingWrites.set(groupId, run)
  return run.finally(() => {
    if (waitingWrites.get(groupId) === run) {
      waitingWrites.delete(groupId)
    }
  })
}

async function appendMailboxTimeline(
  groupId: string,
  task: TaskConsoleTask | null,
  fromAlias: string,
  toAlias: string,
  activityKind: 'mailbox' | 'escalation',
  content: string
): Promise<void> {
  const api = window.api?.taskConsole
  if (!api) {
    return
  }
  const msg = await api.appendMessage({
    groupId,
    senderKind: 'system',
    senderAlias: fromAlias,
    targetAlias: toAlias,
    taskId: task?.id ?? null,
    activityKind,
    content
  })
  useTaskConsoleStore.getState().appendMessageLocal(msg)
}

function resolvePairMaxRounds(sender: TaskConsoleTask, receiver?: TaskConsoleTask): number {
  const { profiles, routingConfig, ccSwitchEndpointGroups } = useTaskConsoleStore.getState()
  const senderProfile = profiles.find((p) => p.id === sender.profileId) ?? null
  const receiverProfile = receiver
    ? (profiles.find((p) => p.id === receiver.profileId) ?? null)
    : null
  const senderTier = resolveProfileQuotaTier(
    senderProfile,
    routingConfig,
    ccSwitchEndpointGroups
  ).tier
  const receiverTier = resolveProfileQuotaTier(
    receiverProfile,
    routingConfig,
    ccSwitchEndpointGroups
  ).tier
  const effectiveTier = senderTier === 'high' || receiverTier === 'high' ? 'high' : 'standard'
  return resolveMaxCollaborationRounds(effectiveTier, routingConfig)
}

export async function processTaskMailboxTurn(input: {
  groupId: string
  task: TaskConsoleTask
  sessionId: string
  turnId: string
  assistantText: string
}): Promise<void> {
  const turnKey = `${input.sessionId}:${input.turnId}`
  if (processedTurns.has(turnKey)) {
    return
  }
  const directives = parseTaskConsoleMailboxDirectives(input.assistantText)
  if (directives.length === 0) {
    return
  }
  processedTurns.add(turnKey)

  const store = useTaskConsoleStore.getState()
  const detail = store.detail
  if (!detail || detail.group.id !== input.groupId) {
    return
  }
  const { state: currentState } = await readTaskConsoleMailbox(input.groupId)
  if (currentState.messages.some((message) => message.sourceTurnKey === turnKey)) {
    return
  }

  for (const directive of directives) {
    const now = Date.now()
    const msgId = `tcm_${createNonSecureContextUuid().slice(0, 10)}`

    if (directive.action === 'ask') {
      const target = detail.tasks.find(
        (candidate) =>
          !candidate.archived && candidate.alias.toLowerCase() === directive.to.toLowerCase()
      )
      const maxRounds = resolvePairMaxRounds(input.task, target)
      const priorRounds = currentState.messages.filter(
        (m) =>
          m.kind === 'ask' &&
          m.fromAlias.toLowerCase() === input.task.alias.toLowerCase() &&
          m.toAlias.toLowerCase() === directive.to.toLowerCase()
      ).length
      const round = priorRounds + 1

      if (target?.sessionId && round <= maxRounds) {
        const entry: TaskConsoleMailboxMessage = {
          id: msgId,
          kind: 'ask',
          fromAlias: input.task.alias,
          toAlias: target.alias,
          topic: directive.topic,
          body: directive.body,
          round,
          maxRounds,
          status: 'delivered',
          sourceTurnKey: turnKey,
          createdAt: now,
          updatedAt: now
        }
        await updateTaskConsoleMailbox(input.groupId, (prev) => ({
          ...prev,
          messages: [...prev.messages, entry].slice(-120)
        }))
        await sendTaskConsoleFollowup(
          target,
          [
            `[来自 @${input.task.alias} 的跨任务异步协作询问 · 第 ${round}/${maxRounds} 轮 · 消息ID: ${msgId}]`,
            `主题：${directive.topic}`,
            directive.body,
            `请在回复末尾附上 \`\`\`orca-mailbox {"action":"reply","to":"@${input.task.alias}","replyTo":"${msgId}","topic":"${directive.topic}","body":"你的结论","contract":{"key":"...","category":"api","title":"...","value":"..."}} \`\`\` 以便自动回传并沉淀到集合共享契约板。`
          ].join('\n'),
          []
        ).catch(() => {})
        await appendMailboxTimeline(
          input.groupId,
          target,
          input.task.alias,
          target.alias,
          'mailbox',
          `异步信箱（第 ${round}/${maxRounds} 轮）@${input.task.alias} → @${target.alias}：${directive.topic}\n${directive.body}`
        )
      } else {
        const entry: TaskConsoleMailboxMessage = {
          id: msgId,
          kind: 'ask',
          fromAlias: input.task.alias,
          toAlias: directive.to,
          topic: directive.topic,
          body: directive.body,
          round,
          maxRounds,
          status: 'escalated',
          sourceTurnKey: turnKey,
          createdAt: now,
          updatedAt: now
        }
        await updateTaskConsoleMailbox(input.groupId, (prev) => ({
          ...prev,
          messages: [...prev.messages, entry].slice(-120)
        }))
        const reason = !target?.sessionId
          ? `@${input.task.alias} 向 @${directive.to} 发起协作询问，但目标任务不可用。`
          : `@${input.task.alias} 与 @${directive.to} 已达自动协作轮次上限（${round}/${maxRounds}），转由你拍板。`
        useTaskConsoleStore.getState().pushEscalation({
          id: `mailbox:${msgId}`,
          groupId: input.groupId,
          kind: 'mailbox',
          sourceAlias: input.task.alias,
          sourceTaskId: input.task.id,
          title: `跨任务协作升级：${directive.topic}`,
          reason,
          question: directive.body,
          mailboxMessageId: msgId,
          options: [
            {
              id: 'open_chat',
              label: `去 @${input.task.alias} 聊天窗补充说明`,
              action: 'open-chat'
            }
          ],
          createdAt: now
        })
        await appendMailboxTimeline(
          input.groupId,
          input.task,
          input.task.alias,
          'user',
          'escalation',
          `${reason}\n主题：${directive.topic}`
        )
      }
      continue
    }

    if (directive.action === 'reply') {
      const target = detail.tasks.find(
        (candidate) =>
          !candidate.archived && candidate.alias.toLowerCase() === directive.to.toLowerCase()
      )
      const contract: TaskConsoleSharedContract | null = directive.contract
        ? {
            id: `tcc_${createNonSecureContextUuid().slice(0, 10)}`,
            key: directive.contract.key,
            category: directive.contract.category,
            title: directive.contract.title,
            value: directive.contract.value,
            sourceAlias: input.task.alias,
            status: 'active',
            updatedAt: now
          }
        : null
      const entry: TaskConsoleMailboxMessage = {
        id: msgId,
        kind: 'reply',
        fromAlias: input.task.alias,
        toAlias: target?.alias ?? directive.to,
        topic: directive.topic,
        body: directive.body,
        ...(contract ? { contractKey: contract.key } : {}),
        round: 1,
        maxRounds: resolvePairMaxRounds(input.task, target),
        status: 'answered',
        ...(directive.replyTo ? { replyToId: directive.replyTo } : {}),
        sourceTurnKey: turnKey,
        createdAt: now,
        updatedAt: now
      }
      await updateTaskConsoleMailbox(input.groupId, (prev) => ({
        messages: [
          ...prev.messages.map((item) =>
            directive.replyTo && item.id === directive.replyTo
              ? { ...item, status: 'answered' as const, updatedAt: now }
              : item
          ),
          entry
        ].slice(-120),
        contracts: contract ? upsertTaskConsoleContract(prev.contracts, contract) : prev.contracts
      }))
      if (target?.sessionId) {
        await sendTaskConsoleFollowup(
          target,
          [
            `[来自 @${input.task.alias} 的协作回复 · 主题：${directive.topic}]`,
            directive.body,
            contract ? `已同步写入集合共享契约（${contract.title}）：${contract.value}` : ''
          ]
            .filter(Boolean)
            .join('\n'),
          []
        ).catch(() => {})
      }
      await appendMailboxTimeline(
        input.groupId,
        input.task,
        input.task.alias,
        target?.alias ?? directive.to,
        'mailbox',
        `异步信箱已对齐 · @${input.task.alias} 回复 @${target?.alias ?? directive.to}（${directive.topic}）：${directive.body}${contract ? `\n已沉淀共享契约：${contract.title}` : ''}`
      )
      continue
    }

    if (directive.action === 'notify') {
      const contract: TaskConsoleSharedContract | null = directive.contract
        ? {
            id: `tcc_${createNonSecureContextUuid().slice(0, 10)}`,
            key: directive.contract.key,
            category: directive.contract.category,
            title: directive.contract.title,
            value: directive.contract.value,
            sourceAlias: input.task.alias,
            status: 'active',
            updatedAt: now
          }
        : null
      const entry: TaskConsoleMailboxMessage = {
        id: msgId,
        kind: 'notify',
        fromAlias: input.task.alias,
        toAlias: directive.to,
        topic: directive.topic,
        body: directive.body,
        ...(contract ? { contractKey: contract.key } : {}),
        round: 1,
        maxRounds: 1,
        status: 'delivered',
        sourceTurnKey: turnKey,
        createdAt: now,
        updatedAt: now
      }
      await updateTaskConsoleMailbox(input.groupId, (prev) => ({
        messages: [...prev.messages, entry].slice(-120),
        contracts: contract ? upsertTaskConsoleContract(prev.contracts, contract) : prev.contracts
      }))
      await appendMailboxTimeline(
        input.groupId,
        input.task,
        input.task.alias,
        directive.to,
        'mailbox',
        `共享契约广播 · @${input.task.alias}：${contract ? `${contract.title} — ${contract.value}` : directive.body}`
      )
      continue
    }

    if (directive.action === 'escalate') {
      const pendingContract: TaskConsoleSharedContract | null = directive.contract
        ? {
            id: `tcc_${createNonSecureContextUuid().slice(0, 10)}`,
            key: directive.contract.key,
            category: directive.contract.category,
            title: directive.contract.title,
            value: directive.contract.value,
            sourceAlias: input.task.alias,
            status: 'pending_confirm',
            updatedAt: now
          }
        : null
      const entry: TaskConsoleMailboxMessage = {
        id: msgId,
        kind: 'escalate',
        fromAlias: input.task.alias,
        toAlias: 'user',
        topic: directive.topic,
        body: directive.question,
        ...(pendingContract ? { contractKey: pendingContract.key } : {}),
        round: 1,
        maxRounds: 1,
        status: 'escalated',
        sourceTurnKey: turnKey,
        createdAt: now,
        updatedAt: now
      }
      await updateTaskConsoleMailbox(input.groupId, (prev) => ({
        messages: [...prev.messages, entry].slice(-120),
        contracts: pendingContract
          ? upsertTaskConsoleContract(prev.contracts, pendingContract)
          : prev.contracts
      }))
      useTaskConsoleStore.getState().pushEscalation({
        id: `escalate:${msgId}`,
        groupId: input.groupId,
        kind: 'business',
        sourceAlias: input.task.alias,
        sourceTaskId: input.task.id,
        title: directive.topic,
        reason: directive.reason,
        question: directive.question,
        mailboxMessageId: msgId,
        ...(pendingContract ? { contractKey: pendingContract.key } : {}),
        options: [
          ...directive.options.map((label, idx) => ({
            id: `opt_${idx + 1}`,
            label,
            action: 'reply' as const
          })),
          {
            id: 'open_chat',
            label: `去 @${input.task.alias} 聊天窗详聊`,
            action: 'open-chat' as const
          }
        ],
        createdAt: now
      })
      await appendMailboxTimeline(
        input.groupId,
        input.task,
        input.task.alias,
        'user',
        'escalation',
        `业务确认升级 · @${input.task.alias}：${directive.topic}\n${directive.question}`
      )
    }
  }
}

export async function saveManualSharedContract(input: {
  groupId: string
  id?: string | null
  key: string
  category: TaskConsoleContractCategory
  title: string
  value: string
  sourceAlias?: string
}): Promise<TaskConsoleMailboxState> {
  const now = Date.now()
  const contract: TaskConsoleSharedContract = {
    id: input.id || `tcc_${createNonSecureContextUuid().slice(0, 10)}`,
    key: input.key.trim() || input.title.trim().toLowerCase().replace(/\s+/g, '-').slice(0, 64),
    category: input.category,
    title: input.title.trim().slice(0, 120),
    value: input.value.trim().slice(0, 2000),
    sourceAlias: input.sourceAlias || 'master',
    status: 'active',
    updatedAt: now
  }
  return updateTaskConsoleMailbox(input.groupId, (prev) => ({
    ...prev,
    contracts: upsertTaskConsoleContract(prev.contracts, contract)
  }))
}

export async function deleteSharedContract(
  groupId: string,
  contractId: string
): Promise<TaskConsoleMailboxState> {
  return updateTaskConsoleMailbox(groupId, (prev) => ({
    ...prev,
    contracts: prev.contracts.filter((item) => item.id !== contractId)
  }))
}
