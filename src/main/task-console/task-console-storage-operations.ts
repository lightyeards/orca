import { taskConsolePlanProfiles } from './task-console-plan-profiles'
import { openTaskConsoleDatabase } from './task-console-db'
import type { TaskConsoleTokenFileSource } from './task-console-token-file-reader'
import {
  listTaskConsoleDshProviders,
  resolveTaskConsoleDshProvider
} from './task-console-cc-switch-dsh'
import { TASK_CONSOLE_DSH_CC_SWITCH_SOURCE } from '../../shared/task-console/task-console-env-overrides'
import {
  isTaskConsoleCCSwitchOpenCodeGo,
  listTaskConsoleCCSwitchProviders,
  resolveTaskConsoleClaudeProviderConfig
} from './task-console-cc-switch'
import { listTaskConsoleCCSwitchEndpointGroups } from './task-console-cc-switch-endpoints'
import {
  readGlobalPromptConfig,
  resolveTaskConsolePromptLayers,
  saveGlobalPromptConfig
} from './task-console-prompt-resolver'

export function openTaskConsoleStorage(baseDir: string) {
  const database = openTaskConsoleDatabase(baseDir)
  return {
    ...database,
    listPlanProfiles: () => taskConsolePlanProfiles(database.listProfiles()),
    readTokenFile: async (provider: TaskConsoleTokenFileSource, path: string, nativeId: string) =>
      (await import('./task-console-token-file-reader')).readTaskConsoleTokenFile(
        provider,
        path,
        nativeId
      ),
    listCCSwitchProviders: (agent: 'claude' | 'dsh' = 'claude') =>
      agent === 'dsh' ? listTaskConsoleDshProviders() : listTaskConsoleCCSwitchProviders(),
    listCCSwitchEndpointGroups: () => listTaskConsoleCCSwitchEndpointGroups(),
    resolveDshSessionProvider: (sessionId: string, model?: string) => {
      const source = database.getSessionEnvOverrides(sessionId)?.[TASK_CONSOLE_DSH_CC_SWITCH_SOURCE]
      if (!source) {
        throw new Error('此 DeepSeek Harness 会话的 CC Switch 绑定缺失，无法安全启动。')
      }
      return resolveTaskConsoleDshProvider(source, model)
    },
    isCCSwitchOpenCodeGo: (providerId: unknown) => isTaskConsoleCCSwitchOpenCodeGo(providerId),
    resolveClaudeSessionEnv: (sessionId: string, wslDistro: string | null) => {
      const overrides = database.getSessionEnvOverrides(sessionId)
      if (!overrides || overrides[TASK_CONSOLE_DSH_CC_SWITCH_SOURCE]) {
        throw new Error('此 Claude 会话的 Agent 预设绑定缺失，无法安全启动。')
      }
      return resolveTaskConsoleClaudeProviderConfig(overrides, wslDistro)
    },
    getGlobalPrompt: () => readGlobalPromptConfig(baseDir),
    saveGlobalPrompt: (content: string) => saveGlobalPromptConfig(baseDir, content),
    resolvePromptLayers: (args: {
      worktreePath?: string | null
      groupId?: string | null
      profileId?: string | null
    }) => {
      const group = args.groupId ? database.getGroup(args.groupId) : null
      const profile = args.profileId
        ? database.listProfiles().find((candidate) => candidate.id === args.profileId)
        : null
      return resolveTaskConsolePromptLayers({
        baseDir,
        worktreePath: args.worktreePath ?? group?.repoPath ?? null,
        outerWorkspacePath: group?.outerWorkspacePath,
        groupPromptMdPath: group?.promptMdPath ?? null,
        profilePromptMdPath: profile?.promptMdPath ?? null,
        profileSystemPrompt: profile?.systemPrompt ?? null
      })
    }
  }
}

export type TaskConsoleStorage = ReturnType<typeof openTaskConsoleStorage>
export type TaskConsoleStorageOperation = Exclude<keyof TaskConsoleStorage, 'close'>

export type TaskConsoleStorageRequest = {
  id: number
  baseDir: string
  operation: TaskConsoleStorageOperation
  args: unknown[]
}

export type TaskConsoleStorageResponse =
  | { id: number; ok: true; value: unknown }
  | { id: number; ok: false; error: string }
