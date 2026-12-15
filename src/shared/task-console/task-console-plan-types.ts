import type { TaskConsoleAgentProfile } from './task-console-types'

export type TaskConsolePlanRow = {
  id: string
  description: string
  profileId: string
  acceptance: string
  dependsOn: string[]
}

export type TaskConsolePlanProfileSnapshot = Pick<
  TaskConsoleAgentProfile,
  | 'id'
  | 'handle'
  | 'displayName'
  | 'baseAgent'
  | 'defaultModel'
  | 'effort'
  | 'permissionMode'
  | 'planRouteRevision'
  | 'updatedAt'
>

export type TaskConsoleConfirmedPlanRow = TaskConsolePlanRow & {
  preset: TaskConsolePlanProfileSnapshot
  presetRevision?: number
}

export type TaskConsolePlanArtifact = {
  worktreeId?: string
  commit?: string
  outputRef?: string
}

export type TaskConsolePlanRecord = {
  state: 'starting' | 'running' | 'awaiting-acceptance' | 'accepted' | 'failed' | 'retry-ready'
  taskId: string | null
  attempt: number
  error?: string
  artifact?: TaskConsolePlanArtifact
  acceptanceEvidence?: string
}

export type TaskConsolePlan = {
  id: string
  revision: number
  rows: TaskConsolePlanRow[]
  confirmed: null | { revision: number; rows: TaskConsoleConfirmedPlanRow[] }
  records: Record<string, TaskConsolePlanRecord>
}

export type TaskConsolePlanEvent =
  | { type: 'start' }
  | { type: 'running'; taskId: string }
  | { type: 'settled'; taskId: string }
  | { type: 'failed'; taskId?: string; error: string }
  | { type: 'retry' }
  | { type: 'accept'; taskId: string; evidence: string; artifact: TaskConsolePlanArtifact }
