import type {
  AppendTaskConsoleMessageInput,
  CreateTaskConsoleGroupInput,
  CreateTaskConsoleProfileInput,
  CreateTaskConsoleTaskInput,
  PrepareGroupMergeInput,
  PrepareGroupMergeResult,
  ResolvedTaskConsolePromptLayers,
  TaskConsoleGlobalPromptConfig,
  SaveTaskConsoleAttachmentInput,
  TaskConsoleAgentProfile,
  TaskConsoleAttachment,
  TaskConsoleCCSwitchProvider,
  TaskConsoleGroup,
  TaskConsoleGroupDetail,
  TaskConsoleMessage,
  TaskConsoleRoutingConfig,
  TaskConsoleTask,
  UpdateTaskConsoleGroupPatch,
  UpdateTaskConsoleProfilePatch,
  UpdateTaskConsoleTaskPatch
} from '../../../shared/task-console/task-console-types'
import type {
  TaskConsoleTokenHistory,
  TaskConsoleTokenSamples
} from '../../../shared/task-console/task-console-token-usage'

export type TaskConsolePreloadApi = {
  getRoutingConfig: () => Promise<TaskConsoleRoutingConfig>
  saveRoutingConfig: (patch: Partial<TaskConsoleRoutingConfig>) => Promise<TaskConsoleRoutingConfig>
  getGlobalPrompt: () => Promise<TaskConsoleGlobalPromptConfig>
  saveGlobalPrompt: (args: { content: string }) => Promise<TaskConsoleGlobalPromptConfig>
  resolvePromptLayers: (args: {
    worktreePath?: string | null
    groupId?: string | null
    profileId?: string | null
  }) => Promise<ResolvedTaskConsolePromptLayers>
  readAvatar: (reference: string) => Promise<string | null>
  listCCSwitchProviders: (agent?: 'claude' | 'dsh') => Promise<TaskConsoleCCSwitchProvider[]>
  listCCSwitchCatalogModels: (providerId: string) => Promise<string[]>
  listProfiles: () => Promise<TaskConsoleAgentProfile[]>
  createProfile: (input: CreateTaskConsoleProfileInput) => Promise<TaskConsoleAgentProfile>
  updateProfile: (args: {
    profileId: string
    patch: UpdateTaskConsoleProfilePatch
  }) => Promise<TaskConsoleAgentProfile | null>
  deleteProfile: (args: { profileId: string }) => Promise<boolean>
  bindSessionEnv: (args: {
    sessionId: string
    profileId: string | null
    ccSwitchProviderId?: string
    agent?: string
    model?: string
  }) => Promise<void>
  getSessionCCSwitchProvider: (sessionId: string) => Promise<string | null>
  listGroups: (args?: { query?: string }) => Promise<TaskConsoleGroup[]>
  getGroupDetail: (args: { groupId: string }) => Promise<TaskConsoleGroupDetail | null>
  refreshTokenHistory: (args: {
    groupId: string
    taskIds: string[]
  }) => Promise<Record<string, TaskConsoleTokenHistory>>
  readLiveTokens: (sessionIds: string[]) => Promise<Record<string, TaskConsoleTokenSamples>>
  createGroup: (input: CreateTaskConsoleGroupInput) => Promise<TaskConsoleGroup>
  updateGroup: (args: {
    groupId: string
    patch: UpdateTaskConsoleGroupPatch
  }) => Promise<TaskConsoleGroup | null>
  deleteGroup: (args: { groupId: string }) => Promise<boolean>
  createTask: (input: CreateTaskConsoleTaskInput) => Promise<TaskConsoleTask>
  updateTask: (args: {
    taskId: string
    expectedSessionId?: string
    patch: UpdateTaskConsoleTaskPatch
  }) => Promise<TaskConsoleTask | null>
  setTaskArchived: (args: {
    groupId: string
    taskId: string
    archived: boolean
  }) => Promise<boolean>
  appendMessage: (input: AppendTaskConsoleMessageInput) => Promise<TaskConsoleMessage>
  saveAttachment: (input: SaveTaskConsoleAttachmentInput) => Promise<TaskConsoleAttachment>
  prepareMerge: (input: PrepareGroupMergeInput) => Promise<PrepareGroupMergeResult>
  readReviewMaterials: (input: { groupId: string; taskIds: string[] }) => Promise<string>
}
