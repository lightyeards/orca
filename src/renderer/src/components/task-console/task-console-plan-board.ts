import type {
  TaskConsoleConfirmedPlanRow,
  TaskConsolePlan,
  TaskConsolePlanEvent
} from '../../../../shared/task-console/task-console-plan'
import {
  reserveTaskConsolePlanRows,
  taskConsolePlanDispatchKey,
  transitionTaskConsolePlan
} from '../../../../shared/task-console/task-console-plan'
import type {
  TaskConsoleGroup,
  TaskConsoleTask
} from '../../../../shared/task-console/task-console-types'
import {
  readTaskConsolePlans,
  updateTaskConsolePlan,
  updateTaskConsolePlans
} from './task-console-plan-persistence'
export {
  readTaskConsolePlans,
  updateTaskConsolePlan,
  updateTaskConsolePlans
} from './task-console-plan-persistence'
import { dispatchTaskConsoleWork } from './task-console-dispatcher'
import {
  findTaskConsolePlanTask,
  observeTaskConsolePlanLaunch,
  observeTaskConsolePlanCompletion
} from './task-console-plan-observation'
import { isPlanRowVerifying, runTaskConsolePlanVerifier } from './task-console-plan-verifier'
import { useTaskConsoleStore } from './task-console-store'

const pumping = new Map<string, Promise<TaskConsolePlan[]>>()
const launching = new Set<string>()

export function taskConsolePlanConcurrency(value?: number): number {
  return Number.isInteger(value) && value !== undefined && value >= 1 && value <= 8 ? value : 2
}

function updateLaunch(
  groupId: string,
  planId: string,
  rowId: string,
  attempt: number,
  event: TaskConsolePlanEvent
): Promise<TaskConsolePlan[]> {
  return updateTaskConsolePlan(groupId, planId, (plan) =>
    plan.records[rowId]?.state === 'starting' && plan.records[rowId].attempt === attempt
      ? transitionTaskConsolePlan(plan, rowId, event)
      : plan
  )
}

function handoff(
  plan: TaskConsolePlan,
  row: TaskConsoleConfirmedPlanRow,
  tasks: readonly TaskConsoleTask[]
): string {
  const dependencies = row.dependsOn.map((id) => {
    const accepted = plan.records[id]
    const task = tasks.find(({ id: taskId }) => accepted?.taskId === taskId)
    if (
      accepted?.state !== 'accepted' ||
      !accepted.artifact ||
      !task?.worktreePath ||
      task.worktreeId !== accepted.artifact.worktreeId
    ) {
      throw new Error(`前置任务 ${id} 的验收产物或 Worktree 不再可定位。`)
    }
    return {
      rowId: id,
      taskAlias: task.alias,
      worktreeId: task.worktreeId,
      path: task.worktreePath,
      commit: accepted.artifact.commit,
      outputRef: accepted.artifact.outputRef,
      evidence: accepted.acceptanceEvidence
    }
  })
  return [
    `[本任务验收条件]\n${row.acceptance}`,
    dependencies.length
      ? `[已验收前置产物；Git 以指定提交为准，不以可变工作目录 HEAD 为准]\n${JSON.stringify(dependencies)}`
      : ''
  ]
    .filter(Boolean)
    .join('\n\n')
}

function launch(
  group: TaskConsoleGroup,
  plan: TaskConsolePlan,
  row: TaskConsoleConfirmedPlanRow,
  tasks: readonly TaskConsoleTask[]
): void {
  const dispatchKey = taskConsolePlanDispatchKey(plan.id, row.id)
  const reservation = `${group.id}:${dispatchKey}`
  const { attempt } = plan.records[row.id]
  launching.add(reservation)
  const plannedSiblings = (plan.confirmed?.rows ?? [])
    .filter((candidate) => candidate.id !== row.id)
    .map((candidate) => {
      const siblingTaskId = plan.records[candidate.id]?.taskId
      const siblingTask = siblingTaskId
        ? tasks.find((candidateTask) => candidateTask.id === siblingTaskId)
        : undefined
      return {
        rowId: candidate.id,
        handle: candidate.preset.handle,
        description: candidate.description,
        alias: siblingTask?.alias ?? null,
        dependsOn: candidate.dependsOn
      }
    })
  const execute = async (): Promise<void> => {
    let task: TaskConsoleTask | null = null
    let failure: unknown
    try {
      task = await dispatchTaskConsoleWork({
        groupId: group.id,
        handle: row.preset.handle,
        prompt: row.description,
        attachments: [],
        expectedProfileUpdatedAt: row.preset.updatedAt,
        plan: {
          rowId: row.id,
          dispatchKey,
          profileId: row.preset.id,
          handoff: handoff(plan, row, tasks),
          plannedSiblings,
          retryAttempt: attempt,
          routeRevision: row.preset.planRouteRevision
        }
      })
      if (task.status === 'error' || !task.sessionId) {
        throw new Error(task.errorMessage || '任务未成功启动。')
      }
    } catch (error) {
      failure = error
      task ??= await findTaskConsolePlanTask(group.id, plan.id, row.id).catch(() => null)
    }
    await updateLaunch(
      group.id,
      plan.id,
      row.id,
      attempt,
      failure || !task
        ? {
            type: 'failed',
            taskId: task?.id,
            error:
              failure instanceof Error ? failure.message : String(failure ?? '任务未成功启动。')
          }
        : { type: 'running', taskId: task.id }
    )
  }
  void execute()
    .catch(reportTaskConsolePlanError)
    .finally(() => launching.delete(reservation))
}

export async function reconcileTaskConsolePlanLaunch(
  groupId: string,
  plan: TaskConsolePlan,
  rowId: string
): Promise<TaskConsolePlan[]> {
  const current = plan.records[rowId]
  if (
    current?.state !== 'starting' ||
    launching.has(`${groupId}:${taskConsolePlanDispatchKey(plan.id, rowId)}`)
  ) {
    throw new Error('任务正在启动，请等待当前操作结束。')
  }
  const observation = await observeTaskConsolePlanLaunch(groupId, plan, rowId)
  return updateLaunch(groupId, plan.id, rowId, current.attempt, observation)
}

async function planObservations(
  groupId: string,
  plans: readonly TaskConsolePlan[],
  tasks: readonly TaskConsoleTask[]
): Promise<Map<string, TaskConsolePlanEvent>> {
  const observations = new Map<string, TaskConsolePlanEvent>()
  for (const plan of plans) {
    for (const [rowId, record] of Object.entries(plan.records)) {
      const key = taskConsolePlanDispatchKey(plan.id, rowId)
      const task = tasks.find(({ id }) => record.taskId === id)
      if (record.state === 'starting' && !launching.has(`${groupId}:${key}`)) {
        const event = await observeTaskConsolePlanLaunch(groupId, plan, rowId).catch(() => null)
        // Reconnect only to already admitted work; inconclusive starts need an explicit recovery.
        if (event?.type === 'running') {
          observations.set(key, event)
        }
      } else if (record.state === 'running' && task) {
        const event = await observeTaskConsolePlanCompletion(
          task,
          record.attempt,
          record.verifier
        ).catch(() => null)
        if (event) {
          observations.set(key, event)
        }
      }
    }
  }
  return observations
}

export function pumpTaskConsolePlans(
  group: TaskConsoleGroup,
  afterCurrent = false,
  onPlansUpdated?: (plans: TaskConsolePlan[]) => void
): Promise<TaskConsolePlan[]> {
  const previous = pumping.get(group.id)
  if (previous) {
    return afterCurrent
      ? previous.catch(() => []).then(() => pumpTaskConsolePlans(group, false, onPlansUpdated))
      : previous
  }
  const run = (async () => {
    const state = useTaskConsoleStore.getState()
    if (state.detail?.group.id !== group.id) {
      return (await readTaskConsolePlans(group.id)).plans
    }
    const { tasks } = state.detail
    const current = await readTaskConsolePlans(group.id)
    if (current.plans.length === 0 || !current.plans.some(({ confirmed }) => confirmed)) {
      return current.plans
    }
    const [profiles, config, observations] = await Promise.all([
      window.api.taskConsole.listPlanProfiles(),
      window.api.taskConsole.getRoutingConfig(),
      planObservations(group.id, current.plans, tasks)
    ])
    const claims: { plan: TaskConsolePlan; row: TaskConsoleConfirmedPlanRow }[] = []
    const plans = await updateTaskConsolePlans(group.id, (active) => {
      if (useTaskConsoleStore.getState().detail?.group.id !== group.id) {
        return active
      }
      const updated = active.map((plan) => {
        // Do not apply a read from history to a newly retried version.
        if (current.plans.find(({ id }) => id === plan.id)?.revision !== plan.revision) {
          return plan
        }
        let next = plan
        for (const rowId of Object.keys(plan.records)) {
          const event = observations.get(taskConsolePlanDispatchKey(plan.id, rowId))
          if (event) {
            next = transitionTaskConsolePlan(next, rowId, event)
          }
        }
        return next
      })
      const { plans: next, claims: reservations } = reserveTaskConsolePlanRows(
        updated,
        profiles,
        taskConsolePlanConcurrency(config.planConcurrency)
      )
      claims.push(...reservations)
      return next.every((plan, i) => plan === active[i]) ? active : next
    })
    for (const { plan, row } of claims) {
      launch(group, plan, row, tasks)
    }
    for (const plan of plans) {
      if (plan.acceptanceMode !== 'verifier' || !plan.confirmed) {
        continue
      }
      for (const row of plan.confirmed.rows) {
        const record = plan.records[row.id]
        if (
          record?.state !== 'awaiting-acceptance' ||
          record.verifier?.status === 'verifying' ||
          record.verifier?.status === 'escalated' ||
          isPlanRowVerifying(group.id, plan.id, row.id)
        ) {
          continue
        }
        const task = tasks.find((candidate) => candidate.id === record.taskId)
        if (!task) {
          continue
        }
        void runTaskConsolePlanVerifier({
          group,
          plan,
          row,
          task,
          onPlansUpdated: (nextPlans) => onPlansUpdated?.(nextPlans),
          onPumpAfterAccept: () => {
            void pumpTaskConsolePlans(group, true, onPlansUpdated).then(
              (refreshed) => onPlansUpdated?.(refreshed),
              reportTaskConsolePlanError
            )
          }
        })
      }
    }
    return plans
  })().finally(() => {
    if (pumping.get(group.id) === run) {
      pumping.delete(group.id)
    }
  })
  pumping.set(group.id, run)
  return run
}

export function reportTaskConsolePlanError(error: unknown): void {
  useTaskConsoleStore.getState().setError(error instanceof Error ? error.message : String(error))
}
