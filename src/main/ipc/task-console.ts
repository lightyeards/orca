import { app, ipcMain } from 'electron'
import { join } from 'node:path'
import type { IpcHandleRegistrar } from './lazy-ipc-handle-group'
import { TaskConsoleDatabase } from '../task-console/task-console-db'
import { saveTaskConsoleAttachment } from '../task-console/task-console-attachments'
import { prepareGroupWorktreeMerge } from '../task-console/task-console-worktree-merge'
import { readGlobalPromptConfig, resolveTaskConsolePromptLayers, saveGlobalPromptConfig } from '../task-console/task-console-prompt-resolver'
import type {
  AppendTaskConsoleMessageInput,
  CreateTaskConsoleGroupInput,
  CreateTaskConsoleProfileInput,
  CreateTaskConsoleTaskInput,
  PrepareGroupMergeInput,
  SaveTaskConsoleAttachmentInput,
  TaskConsoleRoutingConfig,
  UpdateTaskConsoleProfilePatch,
  UpdateTaskConsoleTaskPatch
} from '../../shared/task-console/task-console-types'

let sharedDb: TaskConsoleDatabase | null = null

function getTaskConsoleBaseDir(): string {
  return join(app.getPath('userData'), 'task-console')
}

function getTaskConsoleDb(): TaskConsoleDatabase {
  if (!sharedDb) {
    sharedDb = new TaskConsoleDatabase(getTaskConsoleBaseDir())
  }
  return sharedDb
}

export function registerTaskConsoleHandlers(ipc: IpcHandleRegistrar = ipcMain): void {
  ipc.handle('taskConsole:getRoutingConfig', () => getTaskConsoleDb().getRoutingConfig())

  ipc.handle('taskConsole:saveRoutingConfig', (_event, patch: Partial<TaskConsoleRoutingConfig>) =>
    getTaskConsoleDb().saveRoutingConfig(patch)
  )

  ipc.handle('taskConsole:getGlobalPrompt', () => readGlobalPromptConfig(getTaskConsoleBaseDir()))

  ipc.handle('taskConsole:saveGlobalPrompt', (_event, args: { content: string }) =>
    saveGlobalPromptConfig(getTaskConsoleBaseDir(), args.content)
  )

  ipc.handle(
    'taskConsole:resolvePromptLayers',
    (
      _event,
      args: { worktreePath?: string | null; groupId?: string | null; profileId?: string | null }
    ) => {
      const db = getTaskConsoleDb()
      const group = args.groupId ? db.getGroup(args.groupId) : null
      const profile = args.profileId
        ? db.listProfiles().find((p) => p.id === args.profileId) ?? null
        : null
      return resolveTaskConsolePromptLayers({
        baseDir: getTaskConsoleBaseDir(),
        worktreePath: args.worktreePath ?? group?.repoPath ?? null,
        groupPromptMdPath: group?.promptMdPath ?? null,
        profilePromptMdPath: profile?.promptMdPath ?? null,
        profileSystemPrompt: profile?.systemPrompt ?? null
      })
    }
  )

  ipc.handle('taskConsole:listProfiles', () => getTaskConsoleDb().listProfiles())

  ipc.handle('taskConsole:createProfile', (_event, input: CreateTaskConsoleProfileInput) =>
    getTaskConsoleDb().createProfile(input)
  )

  ipc.handle(
    'taskConsole:updateProfile',
    (_event, args: { profileId: string; patch: UpdateTaskConsoleProfilePatch }) =>
      getTaskConsoleDb().updateProfile(args.profileId, args.patch)
  )

  ipc.handle('taskConsole:deleteProfile', (_event, args: { profileId: string }) =>
    getTaskConsoleDb().deleteProfile(args.profileId)
  )

  ipc.handle('taskConsole:listGroups', (_event, args?: { query?: string }) =>
    getTaskConsoleDb().listGroups(args?.query)
  )

  ipc.handle('taskConsole:getGroupDetail', (_event, args: { groupId: string }) =>
    getTaskConsoleDb().getGroupDetail(args.groupId)
  )

  ipc.handle('taskConsole:createGroup', (_event, input: CreateTaskConsoleGroupInput) =>
    getTaskConsoleDb().createGroup(input)
  )

  ipc.handle(
    'taskConsole:updateGroup',
    (
      _event,
      args: {
        groupId: string
        patch: { title?: string; masterAgent?: string; masterSessionId?: string | null }
      }
    ) => getTaskConsoleDb().updateGroup(args.groupId, args.patch)
  )

  ipc.handle('taskConsole:deleteGroup', (_event, args: { groupId: string }) =>
    getTaskConsoleDb().deleteGroup(args.groupId)
  )

  ipc.handle('taskConsole:createTask', (_event, input: CreateTaskConsoleTaskInput) =>
    getTaskConsoleDb().createTask(input)
  )

  ipc.handle(
    'taskConsole:updateTask',
    (_event, args: { taskId: string; patch: UpdateTaskConsoleTaskPatch }) =>
      getTaskConsoleDb().updateTask(args.taskId, args.patch)
  )

  ipc.handle('taskConsole:appendMessage', (_event, input: AppendTaskConsoleMessageInput) =>
    getTaskConsoleDb().appendMessage(input)
  )

  ipc.handle('taskConsole:saveAttachment', (_event, input: SaveTaskConsoleAttachmentInput) =>
    saveTaskConsoleAttachment(getTaskConsoleBaseDir(), input)
  )

  ipc.handle('taskConsole:prepareMerge', async (_event, input: PrepareGroupMergeInput) => {
    const detail = getTaskConsoleDb().getGroupDetail(input.groupId)
    if (!detail) {
      throw new Error(`Task console group not found: ${input.groupId}`)
    }
    return prepareGroupWorktreeMerge(detail, input)
  })
}
