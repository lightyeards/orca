import { openTaskConsoleDatabase } from './task-console-db'
import {
  isTaskConsoleCCSwitchOpenCodeGo,
  listTaskConsoleCCSwitchProviders,
  resolveTaskConsoleClaudeProviderConfig
} from './task-console-cc-switch'
import {
  readGlobalPromptConfig,
  resolveTaskConsolePromptLayers,
  saveGlobalPromptConfig
} from './task-console-prompt-resolver'

export function openTaskConsoleStorage(baseDir: string) {
  const database = openTaskConsoleDatabase(baseDir)
  return {
    ...database,
    listCCSwitchProviders: () => listTaskConsoleCCSwitchProviders(),
    isCCSwitchOpenCodeGo: (providerId: unknown) => isTaskConsoleCCSwitchOpenCodeGo(providerId),
    resolveClaudeSessionEnv: (sessionId: string, wslDistro: string | null) => {
      const overrides = database.getSessionEnvOverrides(sessionId)
      if (!overrides) {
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
