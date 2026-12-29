import type { TaskConsoleMailboxState } from '../../../../shared/task-console/task-console-mailbox'
import type { TaskConsolePlan } from '../../../../shared/task-console/task-console-plan'
import type { TaskConsoleGroupDetail } from '../../../../shared/task-console/task-console-types'
import type { TaskConsoleEscalationItem } from './task-console-escalation-types'
import {
  buildObstacleAwareArc,
  type PlacedSwarmPill,
  type SwarmCellPos
} from './task-console-swarm-arcs'

export type { SwarmCellPos }

export type SwarmEventKind =
  | 'dispatch'
  | 'mailbox-ask'
  | 'mailbox-reply'
  | 'mailbox-pending'
  | 'mailbox-notify'
  | 'verifier-pass'
  | 'verifier-fix'
  | 'escalation'
  | 'handoff'

export type SwarmEventTone = 'active' | 'done' | 'waiting'

export type SwarmEvent = {
  id: string
  kind: SwarmEventKind
  tone: SwarmEventTone
  timestamp: number
  fromCellId: string
  toCellId: string
  fromLabel: string
  toLabel: string
  shortBadge: string
  topic: string
  body: string
  replyBody?: string
  contractTitle?: string
  roundLabel?: string
  taskId?: string
}

export type SwarmArc = {
  id: string
  eventId: string
  fromCellId: string
  toCellId: string
  tone: SwarmEventTone
  animated: boolean
  label: string
  pathD: string
  labelX: number
  labelY: number
  pulseX: number
  pulseY: number
}

export function clipSwarmText(value: string, maxLen: number): string {
  const flat = value.replace(/\s+/g, ' ').trim()
  return flat.length <= maxLen ? flat : `${flat.slice(0, maxLen - 1)}…`
}

export function buildSwarmEvents(input: {
  detail: TaskConsoleGroupDetail
  activePlan: TaskConsolePlan | null
  mailbox: TaskConsoleMailboxState
  escalations: readonly TaskConsoleEscalationItem[]
  hasVerifierNode: boolean
  aliasToCellId: ReadonlyMap<string, string>
  rowToCellId: ReadonlyMap<string, string>
}): SwarmEvent[] {
  const { detail, activePlan, mailbox, escalations, hasVerifierNode, aliasToCellId, rowToCellId } =
    input

  const resolveCell = (ref: string | null | undefined): string => {
    if (!ref) {
      return 'coordinator'
    }
    const norm = ref.replace(/^@/, '').trim().toLowerCase()
    return aliasToCellId.get(norm) ?? rowToCellId.get(norm) ?? 'coordinator'
  }

  const events: SwarmEvent[] = []
  const replyByAskId = new Map(
    mailbox.messages
      .filter((m) => m.kind === 'reply' && m.replyToId)
      .map((m) => [m.replyToId as string, m])
  )
  const consumedReplyIds = new Set<string>()
  const contractTitleByKey = new Map(mailbox.contracts.map((c) => [c.key.toLowerCase(), c.title]))

  for (const msg of mailbox.messages) {
    if (msg.kind === 'reply' && msg.replyToId && consumedReplyIds.has(msg.id)) {
      continue
    }
    if (msg.kind === 'ask') {
      const paired = replyByAskId.get(msg.id)
      if (paired) {
        consumedReplyIds.add(paired.id)
      }
      const contractTitle = paired?.contractKey
        ? contractTitleByKey.get(paired.contractKey.toLowerCase())
        : undefined
      const isUnlaunchedRow =
        msg.toAlias.startsWith('t') && !aliasToCellId.has(msg.toAlias.toLowerCase())
      events.push({
        id: `mb:${msg.id}`,
        kind:
          msg.status === 'pending' ? 'mailbox-pending' : paired ? 'mailbox-reply' : 'mailbox-ask',
        tone: msg.status === 'pending' ? 'waiting' : 'active',
        timestamp: paired?.createdAt ?? msg.createdAt,
        fromCellId: resolveCell(msg.fromAlias),
        toCellId: resolveCell(msg.toAlias),
        fromLabel: `@${msg.fromAlias}`,
        toLabel: isUnlaunchedRow ? msg.toAlias : `@${msg.toAlias}`,
        shortBadge:
          msg.status === 'pending'
            ? `留信：${clipSwarmText(msg.topic, 14)}`
            : clipSwarmText(msg.topic, 16),
        topic: msg.topic,
        body: msg.body,
        ...(paired ? { replyBody: paired.body } : {}),
        ...(contractTitle ? { contractTitle } : {}),
        roundLabel: `${msg.round}/${msg.maxRounds}`
      })
    } else if (msg.kind === 'notify') {
      const contractTitle = msg.contractKey
        ? contractTitleByKey.get(msg.contractKey.toLowerCase())
        : undefined
      events.push({
        id: `mb:${msg.id}`,
        kind: 'mailbox-notify',
        tone: 'done',
        timestamp: msg.createdAt,
        fromCellId: resolveCell(msg.fromAlias),
        toCellId: 'coordinator',
        fromLabel: `@${msg.fromAlias}`,
        toLabel: '共享契约',
        shortBadge: clipSwarmText(contractTitle || msg.topic, 16),
        topic: msg.topic,
        body: msg.body,
        ...(contractTitle ? { contractTitle } : {})
      })
    } else if (msg.kind === 'escalate') {
      events.push({
        id: `mb:${msg.id}`,
        kind: 'escalation',
        tone: 'waiting',
        timestamp: msg.createdAt,
        fromCellId: resolveCell(msg.fromAlias),
        toCellId: 'coordinator',
        fromLabel: `@${msg.fromAlias}`,
        toLabel: '需要你拍板',
        shortBadge: clipSwarmText(msg.topic, 14),
        topic: msg.topic,
        body: msg.body
      })
    }
  }

  for (const message of detail.messages) {
    if (message.activityKind === 'verifier') {
      const targetCell = resolveCell(message.targetAlias)
      const isPass = /通过|放行|passed|accepted/i.test(message.content)
      events.push({
        id: `msg:${message.id}`,
        kind: isPass ? 'verifier-pass' : 'verifier-fix',
        tone: isPass ? 'done' : 'active',
        timestamp: message.createdAt,
        fromCellId: hasVerifierNode ? 'verifier' : 'coordinator',
        toCellId: targetCell,
        fromLabel: '独立 Verifier',
        toLabel: message.targetAlias ? `@${message.targetAlias}` : '子任务',
        shortBadge: isPass ? 'Verifier 通过放行' : 'Verifier 打回修复',
        topic: isPass ? '独立验收通过' : '独立验收打回修复',
        body: message.content,
        taskId: message.taskId ?? undefined
      })
    } else if (message.activityKind === 'dispatch' && message.targetAlias) {
      events.push({
        id: `msg:${message.id}`,
        kind: 'dispatch',
        tone: 'done',
        timestamp: message.createdAt,
        fromCellId: 'coordinator',
        toCellId: resolveCell(message.targetAlias),
        fromLabel: `@${detail.group.masterAgent}`,
        toLabel: `@${message.targetAlias}`,
        shortBadge: `派发 @${message.targetAlias}`,
        topic: '派发任务',
        body: message.content,
        taskId: message.taskId ?? undefined
      })
    }
  }

  for (const esc of escalations) {
    if (esc.groupId !== detail.group.id) {
      continue
    }
    if (events.some((ev) => ev.kind === 'escalation' && ev.fromLabel === `@${esc.sourceAlias}`)) {
      continue
    }
    events.push({
      id: `esc:${esc.id}`,
      kind: 'escalation',
      tone: 'waiting',
      timestamp: esc.createdAt,
      fromCellId: resolveCell(esc.sourceAlias),
      toCellId: 'coordinator',
      fromLabel: `@${esc.sourceAlias}`,
      toLabel: '需要你拍板',
      shortBadge: '待你拍板',
      topic: esc.title,
      body: esc.question || esc.reason,
      taskId: esc.sourceTaskId ?? undefined
    })
  }

  if (activePlan?.confirmed) {
    for (const row of activePlan.confirmed.rows) {
      const toCellId = rowToCellId.get(row.id.toLowerCase())
      if (!toCellId) {
        continue
      }
      for (const depId of row.dependsOn) {
        const depRecord = activePlan.records[depId]
        const fromCellId = rowToCellId.get(depId.toLowerCase())
        if (!fromCellId || fromCellId === toCellId) {
          continue
        }
        const accepted = depRecord?.state === 'accepted'
        const shortCommit = depRecord?.artifact?.commit?.slice(0, 7)
        events.push({
          id: `dep:${depId}->${row.id}`,
          kind: 'handoff',
          tone: accepted ? 'done' : 'waiting',
          timestamp: depRecord?.verifier?.updatedAt ?? detail.group.updatedAt,
          fromCellId,
          toCellId,
          fromLabel: depId,
          toLabel: row.id,
          shortBadge: accepted
            ? shortCommit
              ? `交付 ${shortCommit}`
              : `解锁 ${row.id}`
            : `等待 ${depId}`,
          topic: accepted ? `${depId} 验收交付至 ${row.id}` : `${row.id} 等待前置 ${depId}`,
          body: accepted
            ? `前置任务 ${depId} 已通过验收${shortCommit ? `（commit ${shortCommit}）` : ''}，已解锁 ${row.id}。`
            : `${row.id} 依赖 ${depId} 完成后自动启动。`
        })
      }
    }
  }

  events.sort((a, b) => a.timestamp - b.timestamp)
  return events
}

export function buildSwarmArcsAtCursor(
  model: {
    cells: readonly SwarmCellPos[]
    events: readonly SwarmEvent[]
  },
  cursorIndex: number | null,
  hexRadius = 112,
  center = { x: 630, y: 320 }
): { visibleEvents: SwarmEvent[]; arcs: SwarmArc[] } {
  const effectiveEnd =
    cursorIndex === null
      ? model.events.length
      : Math.max(0, Math.min(model.events.length, cursorIndex + 1))
  const visibleEvents = model.events.slice(0, effectiveEnd)
  const cellById = new Map(model.cells.map((cell) => [cell.id, cell]))

  const latestByPair = new Map<string, SwarmEvent>()
  const hasNonDispatch = visibleEvents.some((other) => other.kind !== 'dispatch')
  for (const event of visibleEvents) {
    if (event.fromCellId === event.toCellId) {
      continue
    }
    if (event.kind === 'dispatch' && hasNonDispatch) {
      continue
    }
    latestByPair.set(`${event.fromCellId}->${event.toCellId}`, event)
  }

  const placedPills: PlacedSwarmPill[] = []
  const arcs: SwarmArc[] = []
  const focusedEventId = visibleEvents.at(-1)?.id

  for (const event of latestByPair.values()) {
    const fromCell = cellById.get(event.fromCellId)
    const toCell = cellById.get(event.toCellId)
    if (!fromCell || !toCell) {
      continue
    }
    const geom = buildObstacleAwareArc({
      from: fromCell,
      to: toCell,
      allCells: model.cells,
      placedPills,
      label: event.shortBadge,
      hexRadius,
      center
    })
    placedPills.push(geom.pill)
    const animated =
      event.tone === 'active' ||
      event.id === focusedEventId ||
      event.kind === 'mailbox-ask' ||
      event.kind === 'mailbox-reply' ||
      event.kind === 'verifier-fix'
    arcs.push({
      id: `arc:${event.id}`,
      eventId: event.id,
      fromCellId: event.fromCellId,
      toCellId: event.toCellId,
      tone: event.tone,
      animated,
      label: event.shortBadge,
      pathD: geom.pathD,
      labelX: geom.labelX,
      labelY: geom.labelY,
      pulseX: geom.pulseX,
      pulseY: geom.pulseY
    })
  }

  return { visibleEvents, arcs }
}

export function formatSwarmSpan(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000))
  if (totalSec < 60) {
    return `${totalSec}s`
  }
  const mins = Math.floor(totalSec / 60)
  const secs = totalSec % 60
  return `${mins}m ${String(secs).padStart(2, '0')}s`
}
