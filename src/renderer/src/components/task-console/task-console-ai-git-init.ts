import type { StoreApi } from 'zustand'
import { useAppStore } from '@/store'
import { callStructuredAgentSession } from '@/runtime/native-chat/requests/structured-agent-session-call'
import { closeStructuredAgentSession } from '@/runtime/native-chat/requests/structured-agent-session-close'
import type { AgentType } from '../../../../shared/agent-status/contracts/agent-status-types'
import { normalizeRuntimePathForComparison } from '../../../../shared/file-access/cross-platform-path'
import type {
  TaskConsoleAgentProfile,
  TaskConsoleRoutingConfig
} from '../../../../shared/task-console/task-console-types'
import {
  createTaskConsoleAiGitInitCancelActions,
  type PendingCancelAiGitInit
} from './task-console-ai-git-init-cancel'
import { buildTaskConsoleGitInitPrompt } from './task-console-git-init-prompt'

export type { PendingCancelAiGitInit }
import { resolveMasterSelection } from './task-console-master-config'
import { DEFAULT_CONSOLE_AGENTS } from './task-console-route-candidates'
import {
  createTaskConsoleSession,
  LOCAL_RUNTIME_TARGET,
  resolveProfileByHandle,
  sendTaskConsoleTurn
} from './task-console-session-runtime'
import type { TaskConsoleState } from './task-console-store'

export type AiGitInitModelConfig = {
  agent: string
  model: string | null
}

export type TaskConsoleAiGitInitSession = {
  key: string
  repoId: string
  repoPath: string
  repoName: string
  worktreeId: string
  groupId?: string | null
  isGitRepo: boolean
  agent: string
  model: string | null
  sessionId: string | null
  sessionAgent: AgentType | null
  starting: boolean
  startError: string | null
  syncingEnv: boolean
  worktreeReady: boolean
  readyBranch: string | null
  setupError: string | null
}

export type OpenAiGitInitInput = {
  repoId: string
  repoPath: string
  repoName?: string
  worktreeId: string
  groupId?: string | null
  isGitRepo: boolean
  fallbackAgent?: string | null
  fallbackModel?: string | null
}

export function aiGitInitSessionKey(repoPath: string): string {
  return normalizeRuntimePathForComparison(repoPath)
}

function validAiGitInitAgent(
  candidate: string | null | undefined,
  profiles: readonly TaskConsoleAgentProfile[]
): string | null {
  const trimmed = candidate?.trim()
  if (!trimmed) {
    return null
  }
  const profile = resolveProfileByHandle(trimmed, profiles)
  if (profile) {
    return profile.handle
  }
  const lower = trimmed.toLowerCase()
  return DEFAULT_CONSOLE_AGENTS.find((agent) => agent === lower) ?? null
}

export function resolveAiGitInitConfig(input: {
  routingConfig: Pick<
    TaskConsoleRoutingConfig,
    'aiGitInitAgent' | 'aiGitInitModel' | 'balancedProfileId'
  >
  profiles: readonly TaskConsoleAgentProfile[]
  fallbackAgent?: string | null
  fallbackModel?: string | null
}): AiGitInitModelConfig {
  const configuredAgent = validAiGitInitAgent(input.routingConfig.aiGitInitAgent, input.profiles)
  if (configuredAgent) {
    return {
      agent: configuredAgent,
      model: input.routingConfig.aiGitInitModel?.trim() || null
    }
  }
  const fallbackAgent = validAiGitInitAgent(input.fallbackAgent, input.profiles)
  if (fallbackAgent) {
    return {
      agent: fallbackAgent,
      model: input.fallbackModel?.trim() || null
    }
  }
  const balanced = input.profiles.find(({ id }) => id === input.routingConfig.balancedProfileId)
  if (balanced) {
    return { agent: balanced.handle, model: null }
  }
  return { agent: 'claude', model: null }
}

export async function disposeEphemeralAiGitInitSession(sessionId: string): Promise<void> {
  try {
    await callStructuredAgentSession(LOCAL_RUNTIME_TARGET, 'agentSession.delete', { sessionId })
  } catch {
    await closeStructuredAgentSession(LOCAL_RUNTIME_TARGET, sessionId).catch(() => {})
  }
}

function taskConsoleApi() {
  return typeof window !== 'undefined' ? window.api?.taskConsole : undefined
}

function defaultRepoName(repoPath: string): string {
  return (
    repoPath
      .replace(/[\\/]+$/, '')
      .split(/[\\/]/)
      .at(-1) || repoPath
  )
}

export function createTaskConsoleAiGitInitActions(
  set: StoreApi<TaskConsoleState>['setState'],
  get: StoreApi<TaskConsoleState>['getState']
) {
  const launchSeqByKey = new Map<string, number>()
  const bumpLaunchSeq = (key: string): void => {
    launchSeqByKey.set(key, (launchSeqByKey.get(key) ?? 0) + 1)
  }

  const patchSession = (
    key: string,
    patch: Partial<TaskConsoleAiGitInitSession>
  ): TaskConsoleAiGitInitSession | null => {
    const current = get().aiGitInitSessions[key]
    if (!current) {
      return null
    }
    const next = { ...current, ...patch }
    set((state) => ({
      aiGitInitSessions: { ...state.aiGitInitSessions, [key]: next }
    }))
    return next
  }

  const removeSession = (key: string): void => {
    set((state) => {
      if (!Object.hasOwn(state.aiGitInitSessions, key)) {
        return state
      }
      const nextSessions = { ...state.aiGitInitSessions }
      delete nextSessions[key]
      return {
        aiGitInitSessions: nextSessions,
        activeAiGitInitKey: state.activeAiGitInitKey === key ? null : state.activeAiGitInitKey,
        projectEnvRevision: state.projectEnvRevision + 1
      }
    })
  }

  const launchSession = async (key: string, agent: string, model: string | null): Promise<void> => {
    const current = get().aiGitInitSessions[key]
    if (!current || current.syncingEnv) {
      return
    }
    const seq = (launchSeqByKey.get(key) ?? 0) + 1
    launchSeqByKey.set(key, seq)
    const previousSessionId = current.sessionId
    patchSession(key, {
      agent,
      model,
      sessionId: null,
      sessionAgent: null,
      starting: true,
      startError: null,
      setupError: null
    })
    if (previousSessionId) {
      void disposeEphemeralAiGitInitSession(previousSessionId)
    }

    let createdSessionId: string | null = null
    try {
      await taskConsoleApi()
        ?.captureAiGitInitSnapshot?.({ repoId: current.repoId, repoPath: current.repoPath })
        .catch(() => {})
      if (launchSeqByKey.get(key) !== seq || !get().aiGitInitSessions[key]) {
        return
      }
      const resolved = resolveMasterSelection(
        { masterAgent: agent, masterModel: model, masterEffort: null },
        get().profiles
      )
      const created = await createTaskConsoleSession({
        agent: resolved.baseAgent,
        worktreeId: current.worktreeId,
        model: resolved.model || undefined,
        effort: resolved.effort || undefined,
        profile: resolved.profile
      })
      createdSessionId = created.sessionId
      // Discard session if superseded by a restart or close while creation was in flight.
      if (launchSeqByKey.get(key) !== seq || !get().aiGitInitSessions[key]) {
        void disposeEphemeralAiGitInitSession(created.sessionId)
        return
      }
      patchSession(key, {
        sessionId: created.sessionId,
        sessionAgent: resolved.baseAgent as AgentType,
        starting: false
      })
      await sendTaskConsoleTurn({
        sessionId: created.sessionId,
        agent: resolved.baseAgent,
        model: resolved.model || null,
        text: buildTaskConsoleGitInitPrompt({
          repoPath: current.repoPath,
          isGitRepo: current.isGitRepo
        }),
        attachments: []
      })
    } catch (reason) {
      if (launchSeqByKey.get(key) !== seq || !get().aiGitInitSessions[key]) {
        if (createdSessionId) {
          void disposeEphemeralAiGitInitSession(createdSessionId)
        }
        return
      }
      patchSession(key, {
        starting: false,
        startError: reason instanceof Error ? reason.message : String(reason)
      })
    }
  }

  return {
    openAiGitInit: (input: OpenAiGitInitInput): void => {
      const key = aiGitInitSessionKey(input.repoPath)
      const existing = get().aiGitInitSessions[key]
      if (existing) {
        patchSession(key, {
          repoId: input.repoId,
          worktreeId: input.worktreeId,
          isGitRepo: input.isGitRepo,
          ...(input.groupId !== undefined ? { groupId: input.groupId } : {}),
          ...(input.repoName ? { repoName: input.repoName } : {})
        })
        set({ activeAiGitInitKey: key })
        return
      }
      const { agent, model } = resolveAiGitInitConfig({
        routingConfig: get().routingConfig,
        profiles: get().profiles,
        fallbackAgent: input.fallbackAgent,
        fallbackModel: input.fallbackModel
      })
      const entry: TaskConsoleAiGitInitSession = {
        key,
        repoId: input.repoId,
        repoPath: input.repoPath,
        repoName: input.repoName?.trim() || defaultRepoName(input.repoPath),
        worktreeId: input.worktreeId,
        groupId: input.groupId ?? null,
        isGitRepo: input.isGitRepo,
        agent,
        model,
        sessionId: null,
        sessionAgent: null,
        starting: true,
        startError: null,
        syncingEnv: false,
        worktreeReady: false,
        readyBranch: null,
        setupError: null
      }
      set((state) => ({
        aiGitInitSessions: { ...state.aiGitInitSessions, [key]: entry },
        activeAiGitInitKey: key
      }))
      void launchSession(key, agent, model)
    },

    focusAiGitInit: (key: string): void => {
      if (get().aiGitInitSessions[key]) {
        set({ activeAiGitInitKey: key })
      }
    },

    minimizeAiGitInit: (): void => {
      set({ activeAiGitInitKey: null })
    },

    restartAiGitInit: (key: string, config: AiGitInitModelConfig): void => {
      void launchSession(key, config.agent, config.model)
    },

    ...createTaskConsoleAiGitInitCancelActions({
      set,
      get,
      bumpLaunchSeq,
      patchSession,
      removeSession,
      disposeSession: disposeEphemeralAiGitInitSession
    }),

    /** Inspects the directory after the agent acts and auto-binds Orca Worktree once an initial commit exists. */
    syncAiGitInitEnv: async (key: string): Promise<boolean> => {
      const entry = get().aiGitInitSessions[key]
      const api = taskConsoleApi()
      if (
        !entry ||
        entry.syncingEnv ||
        entry.worktreeReady ||
        !api?.inspectProjectEnv ||
        !api?.setupGitEnv
      ) {
        return Boolean(entry?.worktreeReady)
      }
      patchSession(key, { syncingEnv: true, setupError: null })
      try {
        const status = await api.inspectProjectEnv({
          repoId: entry.repoId,
          repoPath: entry.repoPath,
          ...(entry.groupId ? { groupId: entry.groupId } : {})
        })
        if (!status.isGitRepo || !status.hasInitialCommit) {
          patchSession(key, { syncingEnv: false, isGitRepo: status.isGitRepo })
          return false
        }
        if (
          status.issues.includes('git-tree-unreadable') ||
          status.issues.includes('check-failed')
        ) {
          patchSession(key, { syncingEnv: false, setupError: status.detail || null })
          return false
        }
        // Repo already has an initial commit from the agent; setupGitEnv upgrades Orca metadata,
        // ensures the Worktree root is ready, and auto-binds any unbound collections for this repo.
        const result = await api.setupGitEnv({
          repoId: entry.repoId,
          repoPath: entry.repoPath,
          ...(entry.groupId ? { groupId: entry.groupId } : {})
        })
        const syncedGroups = result.updatedGroups?.length
          ? result.updatedGroups
          : result.group
            ? [result.group]
            : []
        for (const group of syncedGroups) {
          get().upsertGroup(group)
        }
        if (result.error) {
          patchSession(key, { syncingEnv: false, setupError: result.error })
          return false
        }
        const appState = useAppStore.getState()
        await appState.fetchReposForAllHosts()
        await appState.awaitLocalRepoCatalogSettlement()
        await appState.fetchWorktrees(entry.repoId, { forceLocalOwner: true })
        patchSession(key, {
          syncingEnv: false,
          isGitRepo: result.status.isGitRepo,
          worktreeReady: result.status.worktreeReady,
          readyBranch: result.status.branch || null
        })
        if (result.status.worktreeReady) {
          if (
            get().pendingCancelAiGitInit?.key === key &&
            !get().pendingCancelAiGitInit?.rollingBack
          ) {
            set({ pendingCancelAiGitInit: null })
          }
          void taskConsoleApi()
            ?.rollbackAiGitInit?.({
              repoId: entry.repoId,
              repoPath: entry.repoPath,
              clearOnly: true
            })
            .catch(() => {})
        }
        set((state) => ({ projectEnvRevision: state.projectEnvRevision + 1 }))
        return result.status.worktreeReady
      } catch (reason) {
        patchSession(key, {
          syncingEnv: false,
          setupError: reason instanceof Error ? reason.message : String(reason)
        })
        return false
      }
    }
  }
}
