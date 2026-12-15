import type { TaskConsolePlan } from '../../../../shared/task-console/task-console-plan'

const waitingWrites = new Map<string, Promise<unknown>>()

export async function readTaskConsolePlans(groupId: string): Promise<{
  plans: TaskConsolePlan[]
  revision: number
}> {
  const saved = await window.api.taskConsole.getWorkflow({ groupId, kind: 'plan' })
  if (!saved) {
    return { plans: [], revision: 0 }
  }
  if (!Array.isArray(saved.value)) {
    throw new Error('编排记录格式无法识别；为避免丢失记录，没有改动数据。')
  }
  return { plans: saved.value, revision: saved.revision }
}

export function updateTaskConsolePlans(
  groupId: string,
  update: (plans: TaskConsolePlan[]) => TaskConsolePlan[]
): Promise<TaskConsolePlan[]> {
  const writing = (waitingWrites.get(groupId) ?? Promise.resolve())
    .catch(() => {})
    .then(async () => {
      const { plans, revision } = await readTaskConsolePlans(groupId)
      const next = update(plans)
      if (next !== plans) {
        await window.api.taskConsole.saveWorkflow({
          groupId,
          kind: 'plan',
          expectedRevision: revision,
          value: next
        })
      }
      return next
    })
  waitingWrites.set(groupId, writing)
  return writing.finally(() => {
    if (waitingWrites.get(groupId) === writing) {
      waitingWrites.delete(groupId)
    }
  })
}

export function updateTaskConsolePlan(
  groupId: string,
  planId: string,
  update: (plan: TaskConsolePlan) => TaskConsolePlan
): Promise<TaskConsolePlan[]> {
  return updateTaskConsolePlans(groupId, (plans) => {
    const index = plans.findIndex(({ id }) => id === planId)
    if (index === -1) {
      throw new Error('找不到此编排清单。')
    }
    const next = update(plans[index])
    return next === plans[index] ? plans : plans.map((item, i) => (i === index ? next : item))
  })
}
