export type TaskConsoleEscalationKind =
  | 'verifier'
  | 'mailbox'
  | 'business'
  | 'plan-acceptance'
  | 'stall'

export type TaskConsoleEscalationOption = {
  id: string
  label: string
  description?: string
  action?: 'accept' | 'retry' | 'reply' | 'open-chat' | 'dismiss' | 'cancel-turn' | 'snooze-stall'
}

export type TaskConsoleEscalationItem = {
  id: string
  groupId: string
  kind: TaskConsoleEscalationKind
  sourceAlias: string
  sourceTaskId: string | null
  sessionId?: string
  title: string
  reason: string
  question?: string
  options: TaskConsoleEscalationOption[]
  planId?: string
  planRowId?: string
  mailboxMessageId?: string
  contractKey?: string
  createdAt: number
}

export type TaskConsoleChatHandoff = {
  groupId: string
  taskId: string
  alias: string
  title: string
  reason: string
  promptId?: string
  escalationId?: string
  startedAt: number
}
