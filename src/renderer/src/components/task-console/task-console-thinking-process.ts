import type { AgentSessionLatestTurn } from '../../../../shared/agent-session/agent-session-wire'
import { isRootAgentJournalItem } from '../../../../shared/agent-session/journal/agent-session-journal-producer'
import type { AgentJournalRenderItem } from '../../../../shared/agent-session/journal/agent-session-journal-types'
import { readAgentJournalTurn } from '../../../../shared/agent-session/lifecycle/records/agent-session-turn-record'

export type TaskConsoleThinkingStepKind = 'reasoning' | 'command' | 'edit' | 'search' | 'tool'

export type TaskConsoleThinkingStep = {
  id: string
  kind: TaskConsoleThinkingStepKind
  toolName?: string
  detail: string
  running: boolean
}

export type TaskConsoleThinkingProcess = {
  turnId: string | null
  working: boolean
  steps: TaskConsoleThinkingStep[]
  livePreview: string
  hasCommand: boolean
  hasEdit: boolean
  hasSearch: boolean
  hasTool: boolean
}

const COMMAND_TOOL_RE = /(bash|shell|exec|command|terminal|powershell|pwsh|cmd|run_command)/i
const EDIT_TOOL_RE = /(edit|write|patch|replace|create_file|apply_edits|multiedit|notebookedit)/i
const SEARCH_TOOL_RE =
  /(read|grep|glob|search|find|list|ls|cat|view|outline|fetch|web_search|ls_dir)/i

function classifyToolKind(name: string): Exclude<TaskConsoleThinkingStepKind, 'reasoning'> {
  if (COMMAND_TOOL_RE.test(name)) {
    return 'command'
  }
  if (EDIT_TOOL_RE.test(name)) {
    return 'edit'
  }
  if (SEARCH_TOOL_RE.test(name)) {
    return 'search'
  }
  return 'tool'
}

function summarizeToolInput(input: unknown): string {
  if (typeof input === 'string') {
    return input.replace(/\s+/g, ' ').trim().slice(0, 180)
  }
  if (!input || typeof input !== 'object') {
    return ''
  }
  const record = input as Record<string, unknown>
  const preferredKeys = [
    'command',
    'CommandLine',
    'cmd',
    'description',
    'toolSummary',
    'file_path',
    'filePath',
    'path',
    'Path',
    'pattern',
    'query',
    'url'
  ]
  for (const key of preferredKeys) {
    const value = record[key]
    if (typeof value === 'string' && value.trim()) {
      return value.replace(/\s+/g, ' ').trim().slice(0, 180)
    }
  }
  if (Array.isArray(record.paths) && record.paths.length > 0) {
    return record.paths
      .filter((entry): entry is string => typeof entry === 'string')
      .slice(0, 3)
      .join(', ')
      .slice(0, 180)
  }
  return ''
}

function compactSingleLine(text: string, maxLen = 140): string {
  const line = text
    .split(/\r?\n/)
    .map((part) => part.trim())
    .filter(Boolean)
    .pop()
  if (!line) {
    return ''
  }
  return line.length > maxLen ? `${line.slice(0, maxLen - 1)}…` : line
}

function collectTurnSteps(
  turnItems: readonly AgentJournalRenderItem[],
  working: boolean
): TaskConsoleThinkingStep[] {
  const steps: TaskConsoleThinkingStep[] = []
  for (const item of turnItems) {
    const { body, itemId } = item
    if (body.kind === 'message' && body.role === 'reasoning') {
      const text = body.blocks
        .flatMap((block) => (block.type === 'text' ? [block.text] : []))
        .join('\n')
        .trim()
      if (text) {
        steps.push({
          id: itemId,
          kind: 'reasoning',
          detail: text,
          running: working && body.state === 'running'
        })
      }
      continue
    }
    if (body.kind === 'tool-call') {
      const kind = classifyToolKind(body.name)
      const summary = summarizeToolInput(body.input)
      steps.push({
        id: itemId,
        kind,
        toolName: body.name,
        detail: summary ? (kind === 'tool' ? `${body.name} · ${summary}` : summary) : body.name,
        running: working && body.state === 'running'
      })
      continue
    }
    if (body.kind === 'diff') {
      const label =
        body.paths && body.paths.length > 0 ? body.paths.slice(0, 3).join(', ') : body.path
      if (label) {
        steps.push({
          id: itemId,
          kind: 'edit',
          detail: label,
          running: false
        })
      }
      continue
    }
    if (body.kind === 'message' && body.role === 'assistant') {
      body.blocks.forEach((block, index) => {
        if (block.type !== 'tool-call') {
          return
        }
        const kind = classifyToolKind(block.name)
        const summary = summarizeToolInput(block.input)
        steps.push({
          id: `${itemId}:tc:${block.callId ?? index}`,
          kind,
          toolName: block.name,
          detail: summary ? (kind === 'tool' ? `${block.name} · ${summary}` : summary) : block.name,
          running: working && block.state === 'running'
        })
      })
    }
  }
  return steps
}

function buildProcess(
  turnId: string | null,
  steps: TaskConsoleThinkingStep[],
  working: boolean,
  activityText?: string | null
): TaskConsoleThinkingProcess | null {
  if (!working && steps.length === 0) {
    return null
  }
  const latestReasoning = [...steps].reverse().find((step) => step.kind === 'reasoning')
  const latestStep = steps.at(-1)
  const livePreview = compactSingleLine(
    latestReasoning?.detail || activityText?.trim() || latestStep?.detail || ''
  )
  return {
    turnId,
    working,
    steps,
    livePreview,
    hasCommand: steps.some((step) => step.kind === 'command'),
    hasEdit: steps.some((step) => step.kind === 'edit'),
    hasSearch: steps.some((step) => step.kind === 'search'),
    hasTool: steps.some((step) => step.kind === 'tool')
  }
}

function sliceLatestTurnItems(
  items: readonly AgentJournalRenderItem[],
  latestTurn: AgentSessionLatestTurn | null
): { turnId: string | null; turnItems: AgentJournalRenderItem[] } {
  const rootItems = items.filter(isRootAgentJournalItem)
  const targetTurnId =
    latestTurn?.itemId ??
    [...rootItems].reverse().find((item) => readAgentJournalTurn(item.body) !== null)?.itemId ??
    null
  if (targetTurnId) {
    const scoped = rootItems.filter(
      (item) => item.turnScope?.kind === 'turn' && item.turnScope.turnItemId === targetTurnId
    )
    if (scoped.length > 0) {
      return { turnId: targetTurnId, turnItems: scoped }
    }
    const startIdx = rootItems.findIndex((item) => item.itemId === targetTurnId)
    if (startIdx >= 0) {
      return { turnId: targetTurnId, turnItems: rootItems.slice(startIdx + 1) }
    }
  }
  let lastUserIdx = -1
  for (let i = rootItems.length - 1; i >= 0; i -= 1) {
    const body = rootItems[i].body
    if (body.kind === 'message' && body.role === 'user') {
      lastUserIdx = i
      break
    }
  }
  return {
    turnId: targetTurnId,
    turnItems: lastUserIdx >= 0 ? rootItems.slice(lastUserIdx + 1) : rootItems
  }
}

/** Extract the live/latest turn's collapsible thinking steps and action summary. */
export function extractTaskConsoleThinkingProcess(
  items: readonly AgentJournalRenderItem[],
  latestTurn: AgentSessionLatestTurn | null,
  working: boolean,
  activityText?: string | null
): TaskConsoleThinkingProcess | null {
  const { turnId, turnItems } = sliceLatestTurnItems(items, latestTurn)
  const steps = collectTurnSteps(turnItems, working)
  return buildProcess(turnId, steps, working, activityText)
}
