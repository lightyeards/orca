import { taskConsoleAvatarAgentId } from '../../../../shared/task-console/task-console-avatar'
import type { TaskConsoleMailboxState } from '../../../../shared/task-console/task-console-mailbox'
import type { TaskConsolePlan } from '../../../../shared/task-console/task-console-plan'
import type {
  TaskConsoleAgentProfile,
  TaskConsoleGroupDetail,
  TaskConsolePendingPrompt,
  TaskConsoleTask
} from '../../../../shared/task-console/task-console-types'
import type { TaskConsoleEscalationItem } from './task-console-escalation-types'
import {
  buildSwarmArcsAtCursor,
  buildSwarmEvents,
  clipSwarmText,
  formatSwarmSpan,
  type SwarmArc,
  type SwarmEvent,
  type SwarmEventKind,
  type SwarmEventTone
} from './task-console-swarm-events'

export {
  buildSwarmArcsAtCursor,
  formatSwarmSpan,
  type SwarmArc,
  type SwarmEvent,
  type SwarmEventKind,
  type SwarmEventTone
}

export type SwarmMemberStatus =
  | 'coord'
  | 'running'
  | 'completed'
  | 'waiting'
  | 'error'
  | 'queued'
  | 'verifier'

export type SwarmMember = {
  id: string
  alias: string
  rowId?: string
  title: string
  modelLabel: string
  avatar?: string | null
  status: SwarmMemberStatus
  commit?: string
  task?: TaskConsoleTask
  dependsOn: string[]
}

export type SwarmHexCell = {
  id: string
  kind: 'coordinator' | 'group' | 'verifier'
  title: string
  completedCount: number
  totalCount: number
  status: SwarmMemberStatus
  x: number
  y: number
  members: SwarmMember[]
}

export type TaskConsoleSwarmModel = {
  planModeLabel: string | null
  hasPlan: boolean
  completedTasks: number
  totalTasks: number
  runningCount: number
  waitingCount: number
  cells: SwarmHexCell[]
  members: SwarmMember[]
  events: SwarmEvent[]
  contractsCount: number
  spanMs: number
}

export const SWARM_CANVAS_WIDTH = 1260
export const SWARM_CANVAS_HEIGHT = 640
export const SWARM_HEX_RADIUS = 112
const CENTER_X = 630
const CENTER_Y = 320
const DX = 192
const DY = 110

const OUTER_SLOTS: readonly { x: number; y: number }[] = [
  { x: CENTER_X - DX, y: CENTER_Y - DY },
  { x: CENTER_X + DX, y: CENTER_Y - DY },
  { x: CENTER_X - DX, y: CENTER_Y + DY },
  { x: CENTER_X + DX, y: CENTER_Y + DY },
  { x: CENTER_X, y: CENTER_Y - DY * 2 + 8 },
  { x: CENTER_X, y: CENTER_Y + DY * 2 - 8 }
]

export function hexPolygonPoints(cx: number, cy: number, radius = SWARM_HEX_RADIUS): string {
  const points: string[] = []
  for (let i = 0; i < 6; i += 1) {
    const angle = (Math.PI / 180) * (60 * i)
    points.push(
      `${(cx + radius * Math.cos(angle)).toFixed(1)},${(cy + radius * Math.sin(angle)).toFixed(1)}`
    )
  }
  return points.join(' ')
}

function fallbackAgentAvatar(agent: string | null | undefined): string | null {
  if (!agent) {
    return null
  }
  const candidate = `agent:${agent}`
  return taskConsoleAvatarAgentId(candidate) ? candidate : null
}

function mapTaskStatus(
  task: TaskConsoleTask | undefined,
  recordState: string | undefined,
  hasAttention: boolean
): SwarmMemberStatus {
  if (hasAttention || task?.status === 'waiting_input') {
    return 'waiting'
  }
  if (recordState === 'accepted') {
    return 'completed'
  }
  if (recordState === 'failed' || task?.status === 'error') {
    return 'error'
  }
  if (recordState === 'running' || recordState === 'starting' || task?.status === 'running') {
    return 'running'
  }
  if (task?.status === 'completed') {
    return 'completed'
  }
  return 'queued'
}

function aggregateCellStatus(members: readonly SwarmMember[]): SwarmMemberStatus {
  if (members.some((m) => m.status === 'waiting')) {
    return 'waiting'
  }
  if (members.some((m) => m.status === 'error')) {
    return 'error'
  }
  if (members.some((m) => m.status === 'running')) {
    return 'running'
  }
  if (members.length > 0 && members.every((m) => m.status === 'completed')) {
    return 'completed'
  }
  return 'queued'
}

export function buildTaskConsoleSwarmModel(input: {
  detail: TaskConsoleGroupDetail
  plans: readonly TaskConsolePlan[]
  mailbox: TaskConsoleMailboxState
  escalations: readonly TaskConsoleEscalationItem[]
  pendingPrompts: readonly TaskConsolePendingPrompt[]
  profiles: readonly TaskConsoleAgentProfile[]
}): TaskConsoleSwarmModel {
  const { detail, plans, mailbox, escalations, pendingPrompts, profiles } = input
  const activePlan = plans.toReversed().find((plan) => Boolean(plan.confirmed)) ?? null
  const activeTasks = detail.tasks.filter((task) => !task.archived)
  const attentionTaskIds = new Set<string>()
  const attentionAliases = new Set<string>()

  for (const esc of escalations) {
    if (esc.groupId === detail.group.id) {
      if (esc.sourceTaskId) {
        attentionTaskIds.add(esc.sourceTaskId)
      }
      attentionAliases.add(esc.sourceAlias.toLowerCase())
    }
  }
  for (const prompt of pendingPrompts) {
    if (prompt.groupId === detail.group.id) {
      attentionAliases.add(prompt.sourceAlias.toLowerCase())
    }
  }

  const masterProfile = profiles.find(
    (p) => p.handle.toLowerCase() === detail.group.masterAgent.toLowerCase()
  )
  const workerMembers: SwarmMember[] = []
  const usedTaskIds = new Set<string>()

  if (activePlan?.confirmed) {
    for (const row of activePlan.confirmed.rows) {
      const record = activePlan.records[row.id]
      const task = record?.taskId ? activeTasks.find((t) => t.id === record.taskId) : undefined
      if (task) {
        usedTaskIds.add(task.id)
      }
      const profile =
        (task?.profileId ? profiles.find((p) => p.id === task.profileId) : undefined) ??
        profiles.find((p) => p.id === row.preset.id)
      const alias = task?.alias ?? row.preset.handle
      const hasAttention = Boolean(
        (task && attentionTaskIds.has(task.id)) || attentionAliases.has(alias.toLowerCase())
      )
      workerMembers.push({
        id: task?.id ?? `row:${row.id}`,
        alias,
        rowId: row.id,
        title: clipSwarmText(row.description, 32),
        modelLabel: task?.model || row.preset.defaultModel || row.preset.baseAgent,
        avatar: profile?.avatar || fallbackAgentAvatar(row.preset.baseAgent),
        status: mapTaskStatus(task, record?.state, hasAttention),
        commit: record?.artifact?.commit?.slice(0, 7),
        task,
        dependsOn: [...row.dependsOn]
      })
    }
  }

  for (const task of activeTasks) {
    if (usedTaskIds.has(task.id)) {
      continue
    }
    const profile = profiles.find((p) => p.id === task.profileId)
    const hasAttention =
      attentionTaskIds.has(task.id) || attentionAliases.has(task.alias.toLowerCase())
    workerMembers.push({
      id: task.id,
      alias: task.alias,
      title: clipSwarmText(task.prompt || task.title, 32),
      modelLabel: task.model || task.agent,
      avatar: profile?.avatar || fallbackAgentAvatar(task.agent),
      status: mapTaskStatus(task, undefined, hasAttention),
      task,
      dependsOn: []
    })
  }

  const hasVerifierNode =
    activePlan?.acceptanceMode === 'verifier' ||
    detail.messages.some((m) => m.activityKind === 'verifier')
  const maxWorkerCells = hasVerifierNode ? 5 : 6

  const groupedWorkers: SwarmMember[][] = []
  if (workerMembers.length <= maxWorkerCells) {
    for (const member of workerMembers) {
      groupedWorkers.push([member])
    }
  } else {
    const bucketSize = Math.ceil(workerMembers.length / maxWorkerCells)
    for (let i = 0; i < workerMembers.length; i += bucketSize) {
      groupedWorkers.push(workerMembers.slice(i, i + bucketSize))
    }
  }

  const completedTasks = workerMembers.filter((m) => m.status === 'completed').length
  const runningCount = workerMembers.filter((m) => m.status === 'running').length
  const waitingCount = workerMembers.filter(
    (m) => m.status === 'waiting' || m.status === 'error'
  ).length

  const coordMember: SwarmMember = {
    id: 'coordinator',
    alias: detail.group.masterAgent,
    title: detail.group.title,
    modelLabel: detail.group.masterModel || detail.group.masterAgent,
    avatar: masterProfile?.avatar || fallbackAgentAvatar(masterProfile?.baseAgent),
    status: 'coord',
    dependsOn: []
  }

  const cells: SwarmHexCell[] = [
    {
      id: 'coordinator',
      kind: 'coordinator',
      title: detail.group.title,
      completedCount: completedTasks,
      totalCount: workerMembers.length,
      status: 'coord',
      x: CENTER_X,
      y: CENTER_Y,
      members: [coordMember]
    }
  ]

  const aliasToCellId = new Map<string, string>([
    [detail.group.masterAgent.toLowerCase(), 'coordinator'],
    ['master', 'coordinator'],
    ['user', 'coordinator']
  ])
  const rowToCellId = new Map<string, string>()

  groupedWorkers.forEach((group, idx) => {
    const slot = OUTER_SLOTS[idx % OUTER_SLOTS.length]
    const cellId = `cell-${idx + 1}`
    const doneInCell = group.filter((m) => m.status === 'completed').length
    const title =
      group.length === 1
        ? group[0].title
        : clipSwarmText(group.map((m) => m.rowId || m.alias).join(' / '), 26)
    cells.push({
      id: cellId,
      kind: 'group',
      title,
      completedCount: doneInCell,
      totalCount: group.length,
      status: aggregateCellStatus(group),
      x: slot.x,
      y: slot.y,
      members: group
    })
    for (const member of group) {
      aliasToCellId.set(member.alias.toLowerCase(), cellId)
      if (member.rowId) {
        rowToCellId.set(member.rowId.toLowerCase(), cellId)
      }
    }
  })

  let verifierMember: SwarmMember | null = null
  if (hasVerifierNode) {
    const verifierSlot = OUTER_SLOTS[Math.min(groupedWorkers.length, OUTER_SLOTS.length - 1)]
    const acceptedCount = activePlan?.confirmed
      ? Object.values(activePlan.records).filter((r) => r.state === 'accepted').length
      : 0
    verifierMember = {
      id: 'verifier',
      alias: 'verifier',
      title: '独立 Verifier 验收',
      modelLabel: 'auto-verifier',
      status: 'verifier',
      dependsOn: []
    }
    cells.push({
      id: 'verifier',
      kind: 'verifier',
      title: '独立 Verifier 验收',
      completedCount: acceptedCount,
      totalCount: workerMembers.length,
      status: 'verifier',
      x: verifierSlot.x,
      y: verifierSlot.y,
      members: [verifierMember]
    })
    aliasToCellId.set('verifier', 'verifier')
  }

  const events = buildSwarmEvents({
    detail,
    activePlan,
    mailbox,
    escalations,
    hasVerifierNode,
    aliasToCellId,
    rowToCellId
  })
  const lastTimestamp = events.at(-1)?.timestamp ?? 0
  const spanMs = events.length >= 2 ? Math.max(0, lastTimestamp - events[0].timestamp) : 0

  return {
    planModeLabel: activePlan
      ? activePlan.acceptanceMode === 'verifier'
        ? 'Plan · 独立 Verifier 自动验收'
        : 'Plan · 人工逐项验收'
      : null,
    hasPlan: Boolean(activePlan),
    completedTasks,
    totalTasks: workerMembers.length,
    runningCount,
    waitingCount,
    cells,
    members: [coordMember, ...workerMembers, ...(verifierMember ? [verifierMember] : [])],
    events,
    contractsCount: mailbox.contracts.length,
    spanMs
  }
}
