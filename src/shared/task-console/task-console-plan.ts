import type { TaskConsoleAgentProfile, TaskConsolePlanAcceptanceMode } from './task-console-types'

import type {
  TaskConsoleConfirmedPlanRow,
  TaskConsolePlan,
  TaskConsolePlanEvent,
  TaskConsolePlanProfileSnapshot,
  TaskConsolePlanRecord
} from './task-console-plan-types'
export type * from './task-console-plan-types'

export {
  parseTaskConsolePlanOutput,
  TaskConsolePlanError,
  validateTaskConsolePlanRows
} from './task-console-plan-validation'
import {
  readTaskConsolePlanString,
  TaskConsolePlanError,
  validateTaskConsolePlanRows
} from './task-console-plan-validation'

export function createTaskConsolePlan(
  id: string,
  rows: unknown,
  acceptanceMode?: TaskConsolePlanAcceptanceMode
): TaskConsolePlan {
  return {
    id,
    revision: 1,
    rows: validateTaskConsolePlanRows(rows),
    ...(acceptanceMode ? { acceptanceMode } : {}),
    confirmed: null,
    records: {}
  }
}

export function editTaskConsolePlan(
  plan: TaskConsolePlan,
  expectedRevision: number,
  rows: unknown,
  acceptanceMode?: TaskConsolePlanAcceptanceMode
): TaskConsolePlan {
  assertDraftRevision(plan, expectedRevision)
  return {
    ...plan,
    revision: plan.revision + 1,
    rows: validateTaskConsolePlanRows(rows),
    ...(acceptanceMode !== undefined ? { acceptanceMode } : {})
  }
}

function assertDraftRevision(plan: TaskConsolePlan, expectedRevision: number): void {
  if (plan.confirmed || plan.revision !== expectedRevision) {
    throw new TaskConsolePlanError('清单已确认或版本已变化，请重新查看后再操作。')
  }
}

export function taskConsolePlanProfileSnapshots(
  profiles: readonly TaskConsoleAgentProfile[]
): TaskConsolePlanProfileSnapshot[] {
  return profiles.map(
    ({
      id,
      handle,
      displayName,
      baseAgent,
      defaultModel,
      effort,
      permissionMode,
      planRouteRevision,
      updatedAt
    }) => ({
      id,
      handle,
      displayName,
      baseAgent,
      defaultModel,
      effort,
      permissionMode,
      planRouteRevision,
      updatedAt
    })
  )
}

function samePreset(
  actual: TaskConsolePlanProfileSnapshot | undefined,
  expected: TaskConsolePlanProfileSnapshot | undefined
): actual is TaskConsolePlanProfileSnapshot {
  return (
    !!actual &&
    !!expected &&
    actual.id === expected.id &&
    actual.handle === expected.handle &&
    actual.baseAgent === expected.baseAgent &&
    actual.defaultModel === expected.defaultModel &&
    actual.effort === expected.effort &&
    actual.permissionMode === expected.permissionMode &&
    actual.planRouteRevision === expected.planRouteRevision &&
    actual.updatedAt === expected.updatedAt
  )
}

export function confirmTaskConsolePlan(
  plan: TaskConsolePlan,
  expectedRevision: number,
  profiles: readonly TaskConsoleAgentProfile[],
  expectedSnapshots: readonly TaskConsolePlanProfileSnapshot[],
  visibleRows?: unknown,
  acceptanceMode?: TaskConsolePlanAcceptanceMode
): TaskConsolePlan {
  assertDraftRevision(plan, expectedRevision)
  const draft =
    visibleRows === undefined && acceptanceMode === undefined
      ? plan
      : editTaskConsolePlan(plan, expectedRevision, visibleRows ?? plan.rows, acceptanceMode)
  const actual = new Map(
    taskConsolePlanProfileSnapshots(profiles).map((preset) => [preset.id, preset])
  )
  const expected = new Map(expectedSnapshots.map((preset) => [preset.id, preset]))
  const rows = validateTaskConsolePlanRows(draft.rows).map((row) => {
    const preset = actual.get(row.profileId)
    if (!samePreset(preset, expected.get(row.profileId))) {
      throw new TaskConsolePlanError('该任务的 Agent 预设已删除或配置已变化，请重新核对。', row.id)
    }
    return { ...row, preset }
  })
  return { ...draft, revision: draft.revision + 1, confirmed: { revision: draft.revision, rows } }
}

export function reconfirmTaskConsolePlanRow(
  plan: TaskConsolePlan,
  expectedRevision: number,
  rowId: string,
  profileId: string,
  profiles: readonly TaskConsoleAgentProfile[],
  expectedSnapshot: TaskConsolePlanProfileSnapshot
): TaskConsolePlan {
  const confirmed = plan.confirmed
  const record = plan.records[rowId]
  const stillUnbound =
    !record || (!record.taskId && (record.state === 'failed' || record.state === 'retry-ready'))
  if (
    !confirmed ||
    plan.revision !== expectedRevision ||
    !stillUnbound ||
    !confirmed.rows.some((row) => row.id === rowId)
  ) {
    throw new TaskConsolePlanError('清单状态已变化，或该任务已派发，不能重新确认。', rowId)
  }
  const preset = taskConsolePlanProfileSnapshots(profiles).find((item) => item.id === profileId)
  if (!samePreset(preset, expectedSnapshot)) {
    throw new TaskConsolePlanError('请选择并核对最新的 Agent 预设。', rowId)
  }
  const revision = plan.revision + 1
  const records = { ...plan.records }
  delete records[rowId]
  return {
    ...plan,
    revision,
    records,
    rows: plan.rows.map((row) => (row.id === rowId ? { ...row, profileId } : row)),
    confirmed: {
      ...confirmed,
      rows: confirmed.rows.map((row) =>
        row.id === rowId ? { ...row, profileId, preset, presetRevision: revision } : row
      )
    }
  }
}

export function readyTaskConsolePlanRows(
  plan: TaskConsolePlan,
  profiles: readonly TaskConsoleAgentProfile[],
  maxParallel: number
): { ready: TaskConsoleConfirmedPlanRow[]; blocked: Record<string, string> } {
  const presets = new Map(
    taskConsolePlanProfileSnapshots(profiles).map((preset) => [preset.id, preset])
  )
  const active = Object.values(plan.records).filter(
    ({ state }) => state === 'starting' || state === 'running'
  ).length
  const limit = Number.isFinite(maxParallel) ? Math.max(0, Math.floor(maxParallel) - active) : 0
  const ready: TaskConsoleConfirmedPlanRow[] = []
  const blocked: Record<string, string> = {}
  for (const row of plan.confirmed?.rows ?? []) {
    const record = plan.records[row.id]
    if (record && record.state !== 'retry-ready') {
      continue
    }
    if (!samePreset(presets.get(row.profileId), row.preset)) {
      blocked[row.id] = 'Agent 预设已删除或配置已变化。'
    } else if (!row.dependsOn.every((id) => plan.records[id]?.state === 'accepted')) {
      blocked[row.id] = '等待前置任务验收。'
    } else if (ready.length < limit) {
      ready.push(row)
    }
  }
  return { ready, blocked }
}

export function taskConsolePlanDispatchKey(planId: string, rowId: string): string {
  return JSON.stringify([planId, rowId])
}

export function transitionTaskConsolePlan(
  plan: TaskConsolePlan,
  rowId: string,
  event: TaskConsolePlanEvent
): TaskConsolePlan {
  const row = plan.confirmed?.rows.find((item) => item.id === rowId)
  const current = plan.records[rowId]
  const invalid = () => new TaskConsolePlanError('当前任务状态不允许这项操作。', rowId)
  if (!row) {
    throw invalid()
  }
  let next: TaskConsolePlanRecord
  if (event.type === 'start') {
    if (
      (current && current.state !== 'retry-ready') ||
      !row.dependsOn.every((id) => plan.records[id]?.state === 'accepted')
    ) {
      throw invalid()
    }
    next = {
      state: 'starting',
      taskId: current?.taskId ?? null,
      attempt: (current?.attempt ?? 0) + 1
    }
  } else {
    if (
      !current ||
      ('taskId' in event &&
        event.taskId !== undefined &&
        (!event.taskId || (current.taskId !== null && current.taskId !== event.taskId)))
    ) {
      throw invalid()
    }
    switch (event.type) {
      case 'running':
        if (!event.taskId || current.state !== 'starting') {
          throw invalid()
        }
        next = { ...current, state: 'running', taskId: event.taskId }
        break
      case 'settled':
        if (current.state !== 'running') {
          throw invalid()
        }
        next = {
          ...current,
          state: 'awaiting-acceptance',
          ...(current.verifier
            ? {
                verifier: {
                  ...current.verifier,
                  fixSendKey: undefined,
                  baselineTurnId: undefined
                }
              }
            : {})
        }
        break
      case 'failed':
        if (current.state !== 'running' && current.state !== 'starting') {
          throw invalid()
        }
        next = {
          ...current,
          state: 'failed',
          taskId: event.taskId ?? current.taskId,
          error: event.error.slice(0, 2000)
        }
        break
      case 'retry':
        if (current.state !== 'failed') {
          throw invalid()
        }
        next = { state: 'retry-ready', taskId: current.taskId, attempt: current.attempt }
        break
      case 'verify-start':
        if (current.state !== 'awaiting-acceptance') {
          throw invalid()
        }
        next = {
          ...current,
          verifier: {
            status: 'verifying',
            rounds: current.verifier?.rounds ?? 0,
            maxRounds: Math.max(0, Math.min(10, Math.floor(event.maxRounds))),
            verifierLabel: event.verifierLabel.slice(0, 160),
            updatedAt: event.now ?? Date.now()
          }
        }
        break
      case 'verify-reject': {
        if (current.state !== 'awaiting-acceptance') {
          throw invalid()
        }
        const reason = readTaskConsolePlanString(event.reason, 2000) ?? '独立验证未通过，请复核。'
        const rounds = (current.verifier?.rounds ?? 0) + 1
        const maxRounds = current.verifier?.maxRounds ?? rounds
        const verifier = {
          status: event.escalate ? ('escalated' as const) : ('rejected' as const),
          rounds,
          maxRounds,
          verdict: reason,
          verifierLabel: current.verifier?.verifierLabel,
          ...(event.escalate
            ? {}
            : {
                fixSendKey: event.fixSendKey,
                baselineTurnId: event.baselineTurnId
              }),
          updatedAt: event.now ?? Date.now()
        }
        next = event.escalate
          ? { ...current, state: 'awaiting-acceptance', verifier }
          : { ...current, state: 'running', verifier }
        break
      }
      case 'accept': {
        const evidence = readTaskConsolePlanString(event.evidence, 4000)
        const worktreeId = readTaskConsolePlanString(event.artifact.worktreeId, 512)
        const commit = readTaskConsolePlanString(event.artifact.commit, 64)
        const outputRef = readTaskConsolePlanString(event.artifact.outputRef, 512)
        if (
          current.state !== 'awaiting-acceptance' ||
          !evidence ||
          (event.artifact.commit !== undefined
            ? !worktreeId || !commit || !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i.test(commit)
            : !outputRef)
        ) {
          throw invalid()
        }
        next = {
          ...current,
          state: 'accepted',
          acceptanceEvidence: evidence,
          artifact: {
            ...(worktreeId ? { worktreeId } : {}),
            ...(commit ? { commit } : {}),
            ...(outputRef ? { outputRef } : {})
          },
          ...(event.verifierLabel || current.verifier
            ? {
                verifier: {
                  status: 'passed',
                  rounds: (current.verifier?.rounds ?? 0) + 1,
                  maxRounds: current.verifier?.maxRounds ?? 1,
                  verdict: evidence.slice(0, 600),
                  verifierLabel: event.verifierLabel ?? current.verifier?.verifierLabel,
                  updatedAt: event.now ?? Date.now()
                }
              }
            : {})
        }
        break
      }
    }
  }
  return { ...plan, revision: plan.revision + 1, records: { ...plan.records, [rowId]: next } }
}

export function reserveTaskConsolePlanRows(
  plans: readonly TaskConsolePlan[],
  profiles: readonly TaskConsoleAgentProfile[],
  maxParallel: number
): {
  plans: TaskConsolePlan[]
  claims: { plan: TaskConsolePlan; row: TaskConsoleConfirmedPlanRow }[]
} {
  const activeCount = (plan: TaskConsolePlan) =>
    Object.values(plan.records).filter(({ state }) => state === 'starting' || state === 'running')
      .length
  let capacity = maxParallel - plans.reduce((sum, plan) => sum + activeCount(plan), 0)
  const claims: { plan: TaskConsolePlan; row: TaskConsoleConfirmedPlanRow }[] = []
  const updated = plans.map((plan) => {
    const { ready } = readyTaskConsolePlanRows(
      plan,
      profiles,
      activeCount(plan) + Math.max(0, capacity)
    )
    let next = plan
    for (const row of ready) {
      next = transitionTaskConsolePlan(next, row.id, { type: 'start' })
      claims.push({ plan: next, row })
      capacity -= 1
    }
    return next
  })
  return { plans: updated, claims }
}
