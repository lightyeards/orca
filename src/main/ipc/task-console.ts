import { ipcMain } from 'electron'
import { join } from 'node:path'
import type { Store } from '../persistence/loading-store/store'
import type { IpcHandleRegistrar } from './lazy-ipc-handle-group'
import { listTaskConsoleOpenCodeGoModels } from '../task-console/task-console-opencode-go-catalog'
import { callTaskConsoleStorage } from '../task-console/task-console-storage-client'
import { getProfileUserDataPath } from '../orca-profiles/profile-storage-paths'
import type {
  TaskConsoleStorage,
  TaskConsoleStorageOperation
} from '../task-console/task-console-storage-operations'
import {
  loadTaskConsoleAttachmentPreview,
  saveTaskConsoleAttachment
} from '../task-console/task-console-attachments'
import {
  readTaskConsoleAvatar,
  saveWithTaskConsoleAvatar
} from '../task-console/task-console-avatar-files'
import { prepareGroupWorktreeMerge } from '../task-console/task-console-worktree-merge'
import { readTaskConsolePlanArtifact } from '../task-console/task-console-plan-artifact'
import { readTaskConsoleReviewMaterials } from '../task-console/task-console-review-materials'
import {
  inspectTaskConsoleProjectEnv,
  setupTaskConsoleGitEnv
} from '../task-console/task-console-project-env'
import {
  captureAiGitInitSnapshot,
  inspectAiGitInitRollback,
  rollbackAiGitInit
} from '../task-console/task-console-git-init-rollback'
import {
  collectTaskConsoleTokenHistories,
  readTaskConsoleLiveTokens
} from '../task-console/task-console-token-usage'
import type {
  AppendTaskConsoleMessageInput,
  CreateTaskConsoleGroupInput,
  CreateTaskConsoleProfileInput,
  CreateTaskConsoleTaskInput,
  PrepareGroupMergeInput,
  SaveTaskConsoleAttachmentInput,
  SaveTaskConsoleWorkflow,
  TaskConsoleWorkflowKey,
  TaskConsoleRoutingConfig,
  UpdateTaskConsoleGroupPatch,
  UpdateTaskConsoleProfilePatch,
  RecoverTaskConsoleTaskInput,
  UpdateTaskConsoleTaskPatch
} from '../../shared/task-console/task-console-types'

function getTaskConsoleBaseDir(): string {
  return join(getProfileUserDataPath(), 'task-console')
}

function storage<K extends TaskConsoleStorageOperation>(
  operation: K,
  ...args: Parameters<TaskConsoleStorage[K]>
) {
  return callTaskConsoleStorage(getTaskConsoleBaseDir(), operation, ...args)
}

export function registerTaskConsoleHandlers(
  ipc: IpcHandleRegistrar = ipcMain,
  appStore?: Store
): void {
  ipc.handle(
    'taskConsole:readPlanArtifact',
    async (_event, args: { groupId: string; taskId: string }) => {
      const detail = await storage('getGroupDetail', args.groupId)
      if (!detail) {
        throw new Error('任务集合体已不存在。')
      }
      return readTaskConsolePlanArtifact(detail, args.taskId)
    }
  )
  ipc.handle(
    'taskConsole:findPlannedTask',
    (_event, args: { groupId: string; dispatchKey: string }) =>
      storage('findPlannedTask', args.groupId, args.dispatchKey)
  )
  ipc.handle('taskConsole:getWorkflow', (_event, input: TaskConsoleWorkflowKey) =>
    storage('getWorkflow', input)
  )
  ipc.handle('taskConsole:saveWorkflow', (_event, input: SaveTaskConsoleWorkflow) =>
    storage('saveWorkflow', input)
  )
  ipc.handle('taskConsole:getRoutingConfig', () => storage('getRoutingConfig'))

  ipc.handle('taskConsole:saveRoutingConfig', (_event, patch: Partial<TaskConsoleRoutingConfig>) =>
    storage('saveRoutingConfig', patch)
  )

  ipc.handle('taskConsole:getGlobalPrompt', () => storage('getGlobalPrompt'))

  ipc.handle('taskConsole:saveGlobalPrompt', (_event, args: { content: string }) =>
    storage('saveGlobalPrompt', args.content)
  )

  ipc.handle(
    'taskConsole:resolvePromptLayers',
    (
      _event,
      args: { worktreePath?: string | null; groupId?: string | null; profileId?: string | null }
    ) => storage('resolvePromptLayers', args)
  )

  ipc.handle('taskConsole:listCCSwitchProviders', (_event, agent?: 'claude' | 'dsh') =>
    storage('listCCSwitchProviders', agent)
  )
  ipc.handle('taskConsole:listCCSwitchEndpointGroups', () => storage('listCCSwitchEndpointGroups'))
  ipc.handle('taskConsole:listCCSwitchCatalogModels', async (_event, providerId: unknown) =>
    (await storage('isCCSwitchOpenCodeGo', providerId)) ? listTaskConsoleOpenCodeGoModels() : []
  )
  ipc.handle('taskConsole:listProfiles', () => storage('listProfiles'))
  ipc.handle('taskConsole:listPlanProfiles', () => storage('listPlanProfiles'))
  ipc.handle('taskConsole:readAvatar', (_event, reference: unknown) =>
    readTaskConsoleAvatar(getTaskConsoleBaseDir(), reference)
  )

  ipc.handle('taskConsole:createProfile', (_event, input: CreateTaskConsoleProfileInput) =>
    saveWithTaskConsoleAvatar(getTaskConsoleBaseDir(), input, (fields) =>
      storage('createProfile', fields)
    )
  )

  ipc.handle(
    'taskConsole:updateProfile',
    (_event, args: { profileId: string; patch: UpdateTaskConsoleProfilePatch }) =>
      saveWithTaskConsoleAvatar(getTaskConsoleBaseDir(), args.patch, (fields) =>
        storage('updateProfile', args.profileId, fields)
      )
  )

  ipc.handle('taskConsole:deleteProfile', (_event, args: { profileId: string }) =>
    storage('deleteProfile', args.profileId)
  )

  ipc.handle(
    'taskConsole:bindSessionEnv',
    (
      _event,
      args: {
        sessionId: string
        profileId: string | null
        ccSwitchProviderId?: string
        agent?: string
        model?: string
      }
    ) =>
      storage(
        'bindSessionEnv',
        args.sessionId,
        args.profileId,
        args.ccSwitchProviderId,
        args.agent,
        args.model
      )
  )
  ipc.handle('taskConsole:getSessionCCSwitchProvider', (_event, sessionId: string) =>
    storage('getSessionCCSwitchProvider', sessionId)
  )

  ipc.handle('taskConsole:listGroups', (_event, args?: { query?: string }) =>
    storage('listGroups', args?.query)
  )

  ipc.handle('taskConsole:getGroupDetail', async (_event, args: { groupId: string }) => {
    const detail = await storage('getGroupDetail', args.groupId)
    return (
      detail && {
        ...detail,
        messages: await Promise.all(
          detail.messages.map(async (message) => ({
            ...message,
            attachments: await Promise.all(
              message.attachments.map((attachment) =>
                loadTaskConsoleAttachmentPreview(getTaskConsoleBaseDir(), args.groupId, attachment)
              )
            )
          }))
        )
      }
    )
  })

  ipc.handle(
    'taskConsole:refreshTokenHistory',
    async (_event, args: { groupId: string; taskIds: string[] }) => {
      const ids = new Set(args.taskIds)
      const tasks = (await storage('listGroupTasks', args.groupId)).filter((task) =>
        ids.has(task.id)
      )
      const updates = await collectTaskConsoleTokenHistories(getTaskConsoleBaseDir(), tasks)
      return updates.length > 0 ? storage('saveTokenHistories', args.groupId, updates) : {}
    }
  )

  ipc.handle('taskConsole:readLiveTokens', (_event, sessionIds: string[]) =>
    readTaskConsoleLiveTokens(sessionIds)
  )

  ipc.handle('taskConsole:createGroup', (_event, input: CreateTaskConsoleGroupInput) =>
    storage('createGroup', input)
  )

  ipc.handle(
    'taskConsole:updateGroup',
    (
      _event,
      args: {
        groupId: string
        patch: UpdateTaskConsoleGroupPatch
      }
    ) => storage('updateGroup', args.groupId, args.patch)
  )

  ipc.handle('taskConsole:deleteGroup', (_event, args: { groupId: string }) =>
    storage('deleteGroup', args.groupId)
  )

  ipc.handle('taskConsole:createTask', (_event, input: CreateTaskConsoleTaskInput) =>
    storage('createTask', input)
  )

  ipc.handle(
    'taskConsole:updateTask',
    (
      _event,
      args: { taskId: string; patch: UpdateTaskConsoleTaskPatch; expectedSessionId?: string }
    ) => storage('updateTask', args.taskId, args.patch, args.expectedSessionId)
  )

  ipc.handle('taskConsole:recoverTask', (_event, input: RecoverTaskConsoleTaskInput) =>
    storage('recoverTask', input)
  )
  ipc.handle(
    'taskConsole:deleteArchivedTask',
    (_event, args: { groupId: string; taskId: string }) =>
      storage('deleteArchivedTask', args.groupId, args.taskId)
  )
  ipc.handle(
    'taskConsole:setTaskArchived',
    (_event, args: { groupId: string; taskId: string; archived: boolean }) =>
      storage('setTaskArchived', args.groupId, args.taskId, args.archived)
  )

  ipc.handle('taskConsole:appendMessage', async (_event, input: AppendTaskConsoleMessageInput) => {
    const message = await storage('appendMessage', input)
    return { ...message, attachments: input.attachments ?? message.attachments }
  })

  ipc.handle(
    'taskConsole:saveAttachment',
    async (_event, input: SaveTaskConsoleAttachmentInput) => {
      if (!(await storage('getGroup', input.groupId))) {
        throw new Error('Task collection is missing')
      }
      return saveTaskConsoleAttachment(getTaskConsoleBaseDir(), input)
    }
  )

  ipc.handle('taskConsole:prepareMerge', async (_event, input: PrepareGroupMergeInput) => {
    const detail = await storage('getGroupDetail', input.groupId)
    if (!detail) {
      throw new Error(`Task console group not found: ${input.groupId}`)
    }
    return prepareGroupWorktreeMerge(detail, input)
  })
  ipc.handle(
    'taskConsole:readReviewMaterials',
    async (_event, input: { groupId: string; taskIds: string[] }) => {
      const detail = await storage('getGroupDetail', input.groupId)
      if (!detail) {
        throw new Error(`Task console group not found: ${input.groupId}`)
      }
      return readTaskConsoleReviewMaterials(detail, input.taskIds)
    }
  )
  ipc.handle(
    'taskConsole:inspectProjectEnv',
    async (_event, input: { repoId: string; repoPath: string; groupId?: string }) => {
      const group = input.groupId ? await storage('getGroup', input.groupId) : null
      return inspectTaskConsoleProjectEnv({
        store: appStore,
        repoId: input.repoId,
        repoPath: input.repoPath,
        group
      })
    }
  )
  ipc.handle(
    'taskConsole:setupGitEnv',
    async (_event, input: { repoId: string; repoPath: string; groupId?: string }) => {
      const group = input.groupId ? await storage('getGroup', input.groupId) : null
      return setupTaskConsoleGitEnv({
        store: appStore,
        repoId: input.repoId,
        repoPath: input.repoPath,
        group,
        listGroups: () => storage('listGroups'),
        updateGroup: (groupId, patch) => storage('updateGroup', groupId, patch)
      })
    }
  )
  ipc.handle(
    'taskConsole:captureAiGitInitSnapshot',
    async (_event, input: { repoId: string; repoPath: string }) =>
      captureAiGitInitSnapshot({
        store: appStore,
        repoId: input.repoId,
        repoPath: input.repoPath
      })
  )
  ipc.handle(
    'taskConsole:inspectAiGitInitRollback',
    async (_event, input: { repoId: string; repoPath: string }) =>
      inspectAiGitInitRollback({
        store: appStore,
        repoId: input.repoId,
        repoPath: input.repoPath
      })
  )
  ipc.handle(
    'taskConsole:rollbackAiGitInit',
    async (_event, input: { repoId: string; repoPath: string; clearOnly?: boolean }) =>
      rollbackAiGitInit({
        store: appStore,
        repoId: input.repoId,
        repoPath: input.repoPath,
        clearOnly: input.clearOnly
      })
  )
}
