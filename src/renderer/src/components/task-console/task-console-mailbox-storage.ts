import { createNonSecureContextUuid } from '../../../../shared/identifiers/non-secure-context-uuid'
import {
  parseTaskConsoleMailboxState,
  upsertTaskConsoleContract,
  type TaskConsoleContractCategory,
  type TaskConsoleMailboxState,
  type TaskConsoleSharedContract
} from '../../../../shared/task-console/task-console-mailbox'
import type { TaskConsoleTask } from '../../../../shared/task-console/task-console-types'
import { readTaskConsolePlans } from './task-console-plan-persistence'
import { useTaskConsoleStore } from './task-console-store'

const waitingWrites = new Map<string, Promise<TaskConsoleMailboxState>>()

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

export async function resolveMailboxTarget(
  groupId: string,
  tasks: readonly TaskConsoleTask[],
  rawTo: string
): Promise<{ task?: TaskConsoleTask; pendingPlanRowId?: string }> {
  const normalized = rawTo.trim().toLowerCase()
  const direct = tasks.find(
    (candidate) => !candidate.archived && candidate.alias.toLowerCase() === normalized
  )
  if (direct) {
    return { task: direct }
  }
  const { plans } = await readTaskConsolePlans(groupId).catch(() => ({ plans: [] }))
  for (const plan of plans.toReversed()) {
    const matchedRow = plan.confirmed?.rows.find((row) => row.id.toLowerCase() === normalized)
    if (!matchedRow) {
      continue
    }
    const taskId = plan.records[matchedRow.id]?.taskId
    const linked = taskId
      ? tasks.find((candidate) => !candidate.archived && candidate.id === taskId)
      : undefined
    return linked ? { task: linked } : { pendingPlanRowId: matchedRow.id }
  }
  return {}
}

export async function markTaskConsoleMailboxDelivered(
  groupId: string,
  messageIds: readonly string[],
  resolvedAlias: string
): Promise<void> {
  const idSet = new Set(messageIds)
  if (idSet.size === 0) {
    return
  }
  const now = Date.now()
  await updateTaskConsoleMailbox(groupId, (prev) => ({
    ...prev,
    messages: prev.messages.map((item) =>
      idSet.has(item.id)
        ? { ...item, toAlias: resolvedAlias, status: 'delivered' as const, updatedAt: now }
        : item
    )
  }))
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
