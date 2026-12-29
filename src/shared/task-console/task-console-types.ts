import type {
  AgentJournalApprovalItem,
  AgentJournalQuestion
} from '../agent-session/journal/agent-session-journal-types'
import type { TaskConsoleProjectEnvStatus } from './task-console-project-env-types'
import type { TaskConsoleTokenHistory } from './task-console-token-usage'

export type TaskConsoleTaskStatus = 'pending' | 'running' | 'waiting_input' | 'completed' | 'error'

export type TaskConsoleTaskSurface = 'native-chat' | 'terminal'

export type TaskConsoleTaskKind = 'work' | 'reference' | 'integration'

/** An opaque provider option ID; an empty value follows the provider's default. */
export type TaskConsoleEffortLevel = string

export type TaskConsoleCCSwitchProvider = {
  id: string
  name: string
  defaultModel?: string
  models: string[]
  modelEfforts?: Record<string, string[]>
}

export type TaskConsoleCCSwitchEndpointChannel = {
  appType: string
  providerId: string
  providerName: string
  endpoint: string
}

export type TaskConsoleCCSwitchEndpointGroup = {
  endpointHost: string
  providerNames: string[]
  channels: TaskConsoleCCSwitchEndpointChannel[]
}

export type TaskConsoleQuotaTier = 'high' | 'standard'
export type TaskConsoleQuotaOverride = 'inherit' | TaskConsoleQuotaTier
export type TaskConsolePlanAcceptanceMode = 'verifier' | 'manual'

export type TaskConsolePermissionMode = 'default' | 'auto' | 'full'

/**
 * Bot-style reusable Agent Profile (supports multiple configs for the same underlying CLI,
 * e.g. `claude1` -> DeepSeek via CC Switch env, `claude2` -> GLM via CC Switch env).
 */
export type TaskConsoleAgentProfile = {
  id: string
  /** Mention handle used after `@`, e.g. `claude1`, `claude2`, `pr-review` */
  handle: string
  /** Display name, e.g. `Claude1 (DeepSeek)` */
  displayName: string
  /** Bundled mascot key, normalized inline PNG, or legacy emoji. */
  avatar: string
  /** Optional system prompt / role instructions (like Orca's New Bot dialog) */
  systemPrompt: string
  /** Optional console/profile-level markdown prompt file path (Tier 2) */
  promptMdPath: string | null
  /** Underlying Orca agent runtime, e.g. `claude`, `codex`, `dsh`, `opencode`, `gemini` */
  baseAgent: string
  /** Default model id, e.g. `deepseek-v4.1-flash[1m]`, `glm-4.7`, `claude-opus-4-6` */
  defaultModel: string
  effort: TaskConsoleEffortLevel
  permissionMode: TaskConsolePermissionMode
  /** Process-scoped env overrides (e.g. ANTHROPIC_BASE_URL, ANTHROPIC_API_KEY, ANTHROPIC_MODEL, CLAUDE_CONFIG_DIR) */
  envOverrides: Record<string, string>
  planRouteRevision?: string
  createdAt: number
  updatedAt: number
}

export type CreateTaskConsoleProfileInput = {
  handle: string
  displayName: string
  avatar?: string
  systemPrompt?: string
  promptMdPath?: string | null
  baseAgent: string
  defaultModel: string
  effort?: TaskConsoleEffortLevel
  permissionMode?: TaskConsolePermissionMode
  envOverrides?: Record<string, string>
}

export type UpdateTaskConsoleProfilePatch = Partial<CreateTaskConsoleProfileInput>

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
  /** Checkout or folder-workspace ID used as the master session's execution scope. */
  workspaceId: string
  repoId: string
  repoPath: string
  outerWorkspacePath?: string
  /** Branch or detached commit used for Git worktrees. Empty for a folder project. */
  baseBranch: string
  /** Can be a base agent (`claude`) or a custom profile handle (`claude1`) */
  masterAgent: string
  /** Optional explicit model override (`null`/`undefined` inherits profile default, `''` forces provider default) */
  masterModel?: string | null
  /** Optional explicit effort override (`null`/`undefined` inherits profile default, `''` forces provider default) */
  masterEffort?: TaskConsoleEffortLevel | null
  masterSessionId: string | null
  promptMdPath?: string | null
  createdAt: number
  updatedAt: number
}

export type TaskConsoleTask = {
  id: string
  groupId: string
  /** Group-scoped numbered alias, e.g. `claude0001` or `claude1-0001` */
  alias: string
  /** Underlying agent identifier, e.g. `claude`, `codex`, `dsh` */
  agent: string
  /** Bot that owns this task; model switches must not change it. */
  profileId: string | null
  /** Active model id (editable mid-task in the task tab to escalate to flagship models) */
  model: string | null
  effort: TaskConsoleEffortLevel
  title: string
  prompt: string
  status: TaskConsoleTaskStatus
  archived?: boolean
  worktreeId: string | null
  worktreePath: string | null
  branchName: string | null
  sessionId: string | null
  tabId: string
  surface: TaskConsoleTaskSurface
  taskKind: TaskConsoleTaskKind
  lastSummary: string | null
  errorMessage: string | null
  /** Settled duration per [session ID, turn ID] so resumed tasks never double-count a turn. */
  executionTurnMs?: Record<string, number>
  tokenHistory?: TaskConsoleTokenHistory
  createdAt: number
  updatedAt: number
}

export type TaskConsoleMessageSenderKind = 'user' | 'master' | 'agent' | 'system'
export type TaskConsoleActivityKind =
  | 'dispatch'
  | 'followup'
  | 'routing'
  | 'verifier'
  | 'escalation'
  | 'mailbox'

export type TaskConsoleMessage = {
  id: string
  groupId: string
  senderKind: TaskConsoleMessageSenderKind
  /** e.g. 'user', 'master', 'claude0001', 'claude1-0001' */
  senderAlias: string
  /** e.g. 'claude0001', 'claude1-0001', or 'master' */
  targetAlias: string | null
  content: string
  attachments: TaskConsoleAttachment[]
  taskId: string | null
  activityKind?: TaskConsoleActivityKind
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
  approval?: AgentJournalApprovalItem
  questions: readonly AgentJournalQuestion[]
  createdAt: number
}

export type CreateTaskConsoleGroupInput = {
  title: string
  workspaceId: string
  repoId: string
  repoPath: string
  outerWorkspacePath?: string
  baseBranch: string
  masterAgent: string
  masterModel?: string | null
  masterEffort?: TaskConsoleEffortLevel | null
}

export type UpdateTaskConsoleGroupPatch = {
  title?: string
  workspaceId?: string
  repoPath?: string
  baseBranch?: string
  masterAgent?: string
  masterModel?: string | null
  masterEffort?: TaskConsoleEffortLevel | null
  masterSessionId?: string | null
}

export type {
  TaskConsoleProjectEnvIssue,
  TaskConsoleProjectEnvStatus
} from './task-console-project-env-types'

export type TaskConsoleSetupGitEnvResult = {
  status: TaskConsoleProjectEnvStatus
  group?: TaskConsoleGroup | null
  updatedGroups?: TaskConsoleGroup[]
  initializedGit: boolean
  createdInitialCommit: boolean
  upgradedRepo: boolean
  error?: string
}

export type TaskConsoleAiGitInitRollbackChange = {
  path: '.git/' | '.gitignore'
  kind: 'created' | 'modified'
}

export type TaskConsoleAiGitInitRollbackInspection = {
  hasChanges: boolean
  changes: TaskConsoleAiGitInitRollbackChange[]
}

export type TaskConsoleAiGitInitRollbackResult = {
  rolledBack: boolean
  reverted: TaskConsoleAiGitInitRollbackChange[]
  error?: string
}

export type CreateTaskConsoleTaskInput = {
  dispatchKey?: string
  plannedAliasHandle?: string
  groupId: string
  alias: string
  agent: string
  profileId?: string | null
  model?: string | null
  effort?: TaskConsoleEffortLevel
  title: string
  prompt: string
  worktreeId?: string | null
  worktreePath?: string | null
  branchName?: string | null
  sessionId?: string | null
  tabId: string
  surface?: TaskConsoleTaskSurface
  taskKind?: TaskConsoleTaskKind
}

export type RecoverTaskConsoleTaskInput = {
  groupId: string
  taskId: string
  expectedUpdatedAt: number
  checkOnly: boolean
}

export type UpdateTaskConsoleTaskPatch = {
  status?: TaskConsoleTaskStatus
  model?: string | null
  effort?: TaskConsoleEffortLevel
  worktreeId?: string | null
  worktreePath?: string | null
  branchName?: string | null
  sessionId?: string | null
  surface?: TaskConsoleTaskSurface
  lastSummary?: string | null
  errorMessage?: string | null
  executionTurnMs?: TaskConsoleTask['executionTurnMs']
}

export type AppendTaskConsoleMessageInput = {
  groupId: string
  senderKind: TaskConsoleMessageSenderKind
  senderAlias: string
  targetAlias?: string | null
  content: string
  attachments?: TaskConsoleAttachment[]
  taskId?: string | null
  activityKind?: TaskConsoleActivityKind
  source?: { sessionId: string; itemId: string; observedAt: number }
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
  targetCommit?: string
  targetProblem?: 'unavailable' | 'dirty' | 'conflict' | 'integration-active'
  skipped?: {
    alias: string
    branchName: string | null
    reason:
      | 'reference'
      | 'unfinished'
      | 'unavailable'
      | 'branch-changed'
      | 'dirty'
      | 'conflict'
      | 'already-merged'
  }[]
  branchesToMerge: {
    alias: string
    agent: string
    branchName: string
    worktreePath: string
    prompt: string
    hasUncommittedChanges: boolean
    commit?: string
  }[]
}

export type TaskConsoleGlobalPromptConfig = {
  globalPromptMdPath: string
  globalPromptContent: string
}

export type ResolvedTaskConsolePromptLayers = {
  projectMd: { path: string; content: string } | null
  consoleMd: { source: string; content: string } | null
  globalMd: { path: string; content: string } | null
  composedSystemBlock: string
}

/** Mutually exclusive default routing mode for messages without an explicit @mention. */
export type TaskConsoleRoutingMode = 'master' | 'suggest' | 'auto'

export type TaskConsoleRouteCandidate = {
  handle: string
  displayName: string
  baseAgent: string
  model: string
  score: number
  reason: string
  recommended: boolean
}

export type TaskConsoleRoutingConfig = {
  balancedProfileId?: string | null
  flagshipProfileId?: string | null
  /** Default profile id (or `agent:<name>`) for the per-collection overview board summary. */
  overviewProfileId?: string | null
  /** Automatically refresh the overview board summary once all running tasks settle. */
  overviewAutoRefresh?: boolean
  /** Custom instructions prepended to the overview board AI summary prompt (null uses built-in default). */
  overviewSummaryPrompt?: string | null
  /** Default profile handle or built-in agent for AI Git initialization (null follows current master). */
  aiGitInitAgent?: string | null
  /** Optional explicit model override for AI Git initialization (null follows preset/provider default). */
  aiGitInitModel?: string | null
  /** Normalized endpoint hostnames (e.g. `opencode.ai`) treated as high-quota channels. */
  highQuotaEndpoints?: string[]
  /** Optional per-profile quota override (`high` | `standard`); omitted profiles inherit from endpoint. */
  profileQuotaOverrides?: Record<string, TaskConsoleQuotaTier>
  /** Profile id (or `agent:<name>`) assigned to independent @plan Verifier auto-acceptance. */
  verifierProfileId?: string | null
  /** Profile id (or `agent:<name>`) assigned to distilling decisions into the Confirmation Ledger. */
  decisionSummarizerProfileId?: string | null
  /** Default acceptance mode for new @plan workflows. */
  planDefaultAcceptanceMode?: TaskConsolePlanAcceptanceMode
  /** Max automated collaboration / verifier fix rounds for high-quota models (1-10, default 5). */
  highQuotaMaxRounds?: number
  /** Max automated collaboration / verifier fix rounds for standard-quota models (0-5, default 1). */
  standardMaxRounds?: number
  /** Silent-stall watchdog threshold in seconds (60-1800, default 180). */
  stallThresholdSec?: number
  planConcurrency?: number
  /** Agent/profile handle for @suggest (e.g. flagship profile or 'master' to follow group master) */
  suggestAgent: string
  /** Optional explicit model override for @suggest (e.g. 'claude-opus-4-6') */
  suggestModel: string
  /** Agent/profile handle for @auto ('local-rules' for zero-token instant classifier, or fast profile like 'claude1') */
  autoAgent: string
  /** Optional explicit model override for @auto (e.g. 'deepseek-v4.1-flash[1m]') */
  autoModel: string
}

export type TaskConsoleWorkflowKey = {
  groupId: string
  kind: 'plan' | 'flagship' | 'discussion' | 'overview' | 'decisions' | 'mailbox'
}
export type TaskConsoleWorkflowRecord = { revision: number; value: unknown }
export type SaveTaskConsoleWorkflow = TaskConsoleWorkflowKey & {
  expectedRevision: number
  value: unknown
}
