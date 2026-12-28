import type { TaskConsoleAgentProfile, TaskConsolePlanAcceptanceMode } from './task-console-types'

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

export type TaskConsolePlanVerifierState = {
  status: 'verifying' | 'passed' | 'rejected' | 'escalated'
  rounds: number
  maxRounds: number
  verdict?: string
  verifierLabel?: string
  fixSendKey?: string
  baselineTurnId?: string | null
  updatedAt: number
}

export type TaskConsolePlanRecord = {
  state: 'starting' | 'running' | 'awaiting-acceptance' | 'accepted' | 'failed' | 'retry-ready'
  taskId: string | null
  attempt: number
  error?: string
  artifact?: TaskConsolePlanArtifact
  acceptanceEvidence?: string
  verifier?: TaskConsolePlanVerifierState
}

export type TaskConsolePlan = {
  id: string
  revision: number
  rows: TaskConsolePlanRow[]
  acceptanceMode?: TaskConsolePlanAcceptanceMode
  confirmed: null | { revision: number; rows: TaskConsoleConfirmedPlanRow[] }
  records: Record<string, TaskConsolePlanRecord>
}

export type TaskConsolePlanEvent =
  | { type: 'start' }
  | { type: 'running'; taskId: string }
  | { type: 'settled'; taskId: string }
  | { type: 'failed'; taskId?: string; error: string }
  | { type: 'retry' }
  | {
      type: 'verify-start'
      taskId: string
      maxRounds: number
      verifierLabel: string
      now?: number
    }
  | {
      type: 'verify-reject'
      taskId: string
      reason: string
      escalate: boolean
      fixSendKey?: string
      baselineTurnId?: string | null
      now?: number
    }
  | {
      type: 'accept'
      taskId: string
      evidence: string
      artifact: TaskConsolePlanArtifact
      verifierLabel?: string
      now?: number
    }
