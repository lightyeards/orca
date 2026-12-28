import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { installWindowVisibilityInterval } from '@/lib/window-activity/window-visibility-interval'
import type { TaskConsolePlan } from '../../../../shared/task-console/task-console-plan'
import type {
  TaskConsoleGroup,
  TaskConsoleTask
} from '../../../../shared/task-console/task-console-types'
import { pumpTaskConsolePlans, reportTaskConsolePlanError } from './task-console-plan-board'

export function useTaskConsolePlans(group: TaskConsoleGroup, tasks: readonly TaskConsoleTask[]) {
  const [plans, setPlans] = useState<TaskConsolePlan[]>([])
  const generation = useRef(0)
  const taskStates = useMemo(
    () => JSON.stringify(tasks.map(({ id, status, sessionId }) => [id, status, sessionId])),
    [tasks]
  )
  const recovering = plans.some((plan) =>
    Object.values(plan.records).some(
      ({ state, verifier }) =>
        state === 'starting' || state === 'running' || verifier?.status === 'verifying'
    )
  )
  const refresh = useEffectEvent((): void => {
    const requested = ++generation.current
    const onUpdated = (next: TaskConsolePlan[]): void => {
      if (requested === generation.current) {
        setPlans(next)
      }
    }
    void pumpTaskConsolePlans(group, false, onUpdated).then(
      (next) => {
        if (requested === generation.current) {
          setPlans(next)
        }
      },
      (error) => {
        if (requested === generation.current) {
          reportTaskConsolePlanError(error)
        }
      }
    )
  })
  useEffect(() => {
    refresh()
    return () => {
      generation.current += 1
    }
  }, [group.id, taskStates])
  useEffect(() => {
    if (!recovering) {
      return
    }
    return installWindowVisibilityInterval({
      run: () => refresh(),
      intervalMs: 6000,
      slowWhileUnfocused: true
    })
  }, [group.id, recovering])

  return {
    plans,
    updatePlans(next: TaskConsolePlan[]): void {
      const requested = ++generation.current
      setPlans(next)
      const onUpdated = (updated: TaskConsolePlan[]): void => {
        if (requested === generation.current) {
          setPlans(updated)
        }
      }
      void pumpTaskConsolePlans(group, true, onUpdated).then((result) => {
        if (requested === generation.current) {
          setPlans(result)
        }
      }, reportTaskConsolePlanError)
    }
  }
}
