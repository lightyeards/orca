import type {
  AppendTaskConsoleMessageInput,
  CreateTaskConsoleGroupInput,
  CreateTaskConsoleTaskInput,
  PrepareGroupMergeInput,
  PrepareGroupMergeResult,
  SaveTaskConsoleAttachmentInput,
  TaskConsoleAttachment,
  TaskConsoleGroup,
  TaskConsoleGroupDetail,
  TaskConsoleMessage,
  TaskConsoleTask,
  UpdateTaskConsoleTaskPatch
} from '../../../shared/task-console/task-console-types'

export type TaskConsolePreloadApi = {
  listGroups: (args?: { query?: string }) => Promise<TaskConsoleGroup[]>
  getGroupDetail: (args: { groupId: string }) => Promise<TaskConsoleGroupDetail | null>
  createGroup: (input: CreateTaskConsoleGroupInput) => Promise<TaskConsoleGroup>
  updateGroup: (args: {
    groupId: string
    patch: { title?: string; masterAgent?: string; masterSessionId?: string | null }
  }) => Promise<TaskConsoleGroup | null>
  deleteGroup: (args: { groupId: string }) => Promise<boolean>
  createTask: (input: CreateTaskConsoleTaskInput) => Promise<TaskConsoleTask>
  updateTask: (args: {
    taskId: string
    patch: UpdateTaskConsoleTaskPatch
  }) => Promise<TaskConsoleTask | null>
  appendMessage: (input: AppendTaskConsoleMessageInput) => Promise<TaskConsoleMessage>
  saveAttachment: (input: SaveTaskConsoleAttachmentInput) => Promise<TaskConsoleAttachment>
  prepareMerge: (input: PrepareGroupMergeInput) => Promise<PrepareGroupMergeResult>
}
