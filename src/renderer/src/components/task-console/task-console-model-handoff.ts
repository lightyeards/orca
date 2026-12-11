import type { AgentSessionHistoryPage } from '../../../../shared/agent-session/agent-session-wire'
import { agentSessionTranscriptRows } from '../../../../shared/agent-session/conversation-context/agent-session-context-clear'
import { projectStructuredAgentSessionStatusSummary } from '../../../../shared/agent-session/view/structured-agent-session-projection'

export function assertTaskConsoleSessionCanSwitch(page: AgentSessionHistoryPage): void {
  const status = projectStructuredAgentSessionStatusSummary(
    page.items,
    page.submissions,
    page.fence
  )
  if (
    (page.working ?? status.status === 'working') ||
    page.latestTurn?.turn.state === 'running' ||
    (page.actionablePromptIds ? page.actionablePromptIds.length > 0 : status.status === 'attention')
  ) {
    throw new Error('请等当前回合结束，并处理待确认事项后再切换模型。')
  }
  if (page.queuedMessages?.length) {
    throw new Error('旧会话还有排队消息，请先发送或清除再切换模型。')
  }
}

const MAX_HISTORY_CHARS = 24_000
const HANDOFF_PREFIX = '【任务总控模型接力】'

export function buildTaskConsoleHandoffPrompt(params: {
  alias: string
  originalPrompt: string
  promptLayers: string
  page: Pick<AgentSessionHistoryPage, 'items' | 'hasOlder'>
}): string {
  let remaining = MAX_HISTORY_CHARS
  let shortened = params.page.hasOlder
  const recent: string[] = []
  for (const row of agentSessionTranscriptRows(params.page.items).toReversed()) {
    const { body } = row
    if (body.kind !== 'message' || (body.role !== 'user' && body.role !== 'assistant')) {
      continue
    }
    const text = body.blocks
      .flatMap((block) => (block.type === 'text' ? [block.text] : []))
      .join('\n')
      .trim()
    // A previous handoff is not a new user request; carry its excerpt without nesting the wrapper.
    const pastHandoff = body.role === 'user' && text.startsWith(HANDOFF_PREFIX)
    const section = pastHandoff ? (text.split('\n【近期对话摘录】\n').at(-1) ?? '') : text
    if (!section) {
      continue
    }
    const label = pastHandoff ? '' : body.role === 'user' ? '用户：' : '助手：'
    const budget = remaining - label.length - 2
    if (budget <= 0) {
      shortened = true
      break
    }
    if (row.shortened || section.length > budget) {
      shortened = true
    }
    const excerpt = section.length > budget ? section.slice(-budget) : section
    recent.push(label + excerpt)
    remaining -= label.length + excerpt.length + 2
  }
  return [
    `${HANDOFF_PREFIX}你在同一 Worktree 中接力 @${params.alias}。先查看现有改动，继续原任务；不要重复已完成的操作。Worktree 外的写入仍需原生审批。`,
    params.promptLayers,
    `【原始任务】\n${params.originalPrompt}`,
    `【近期对话摘录】\n${shortened ? '部分较早或过长的消息未带入。\n' : ''}${recent.toReversed().join('\n\n')}`
  ]
    .filter(Boolean)
    .join('\n\n')
}
