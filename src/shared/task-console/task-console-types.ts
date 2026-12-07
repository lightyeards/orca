import type { AgentJournalQuestion } from '../agent-session/journal/agent-session-journal-types'

export type TaskConsoleTaskStatus = 'pending' | 'running' | 'waiting_input' | 'completed' | 'error'

export type TaskConsoleTaskSurface = 'native-chat' | 'terminal'

export type TaskConsoleAttachment = {
  id: string
  fileName: string
  mimeType: string
  /** Absolute path on local disk inside userData/task-console/attachments/<groupId>/ */
  localPath: string
  /** Optional inline preview URL (data:image/... or file URL) for fast rendering */
  previewDataUrl?: string
  sizeBytes?: number
}

export type TaskConsoleGroup = {
  id: string
  title: string
  workspaceId: string
  repoId: string
  repoPath: string
  baseBranch: string
  masterAgent: string
  masterSessionId: string | null
  createdAt: number
  updatedAt: number
}

export type TaskConsoleTask = {
  id: string
  groupId: string
  /** Group-scoped numbered alias, e.g. claude0001, codex0001, dsh0001 */
  alias: string
  /** Base agent identifier, e.g. claude, codex, dsh, opencode */
  agent: string
  title: string
  prompt: string
  status: TaskConsoleTaskStatus
  worktreeId: string | null
  worktreePath: string | null
  branchName: string | null
  sessionId: string | null
  tabId: string
  surface: TaskConsoleTaskSurface
  lastSummary: string | null
  errorMessage: string | null
  createdAt: number
  updatedAt: number
}

export type TaskConsoleMessageSenderKind = 'user' | 'master' | 'agent' | 'system'

export type TaskConsoleMessage = {
  id: string
  groupId: string
  senderKind: TaskConsoleMessageSenderKind
  /** e.g. 'user', 'master', 'claude0001' */
  senderAlias: string
  /** e.g. 'claude0001' or 'master' */
  targetAlias: string | null
  content: string
  attachments: TaskConsoleAttachment[]
  taskId: string | null
  createdAt: number
}

export type TaskConsoleGroupDetail = {
  group: TaskConsoleGroup
  tasks: TaskConsoleTask[]
  messages: TaskConsoleMessage[]
}

export type TaskConsolePendingPrompt = {
  id: string
  groupId: string
  /** 'master' or task alias like 'claude0001' */
  sourceAlias: string
  sourceLabel: string
  sessionId: string
  itemId: string
  revision: number
  kind: 'question' | 'approval'
  questions: readonly AgentJournalQuestion[]
  createdAt: number
}

export type CreateTaskConsoleGroupInput = {
  title: string
  workspaceId: string
  repoId: string
  repoPath: string
  baseBranch: string
  masterAgent: string
}

export type CreateTaskConsoleTaskInput = {
  groupId: string
  alias: string
  agent: string
  title: string
  prompt: string
  worktreeId?: string | null
  worktreePath?: string | null
  branchName?: string | null
  sessionId?: string | null
  tabId: string
  surface?: TaskConsoleTaskSurface
}

export type UpdateTaskConsoleTaskPatch = {
  status?: TaskConsoleTaskStatus
  worktreeId?: string | null
  worktreePath?: string | null
  branchName?: string | null
  sessionId?: string | null
  surface?: TaskConsoleTaskSurface
  lastSummary?: string | null
  errorMessage?: string | null
}

export type AppendTaskConsoleMessageInput = {
  groupId: string
  senderKind: TaskConsoleMessageSenderKind
  senderAlias: string
  targetAlias?: string | null
  content: string
  attachments?: TaskConsoleAttachment[]
  taskId?: string | null
}

export type SaveTaskConsoleAttachmentInput = {
  groupId: string
  fileName: string
  mimeType: string
  /** Base64 payload (raw or data URL) */
  base64Data: string
}

export type PrepareGroupMergeInput = {
  groupId: string
  useIntegrationBranch: boolean
  integrationBranchName?: string
}

export type PrepareGroupMergeResult = {
  targetBranch: string
  createdIntegrationBranch: boolean
  worktreePath: string
  branchesToMerge: Array<{
    alias: string
    agent: string
    branchName: string
    worktreePath: string
    prompt: string
    hasUncommittedChanges: boolean
  }>
}
