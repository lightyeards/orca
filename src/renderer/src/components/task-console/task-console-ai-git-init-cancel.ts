import type { StoreApi } from 'zustand'
import { useAppStore } from '@/store'
import type { TaskConsoleAiGitInitRollbackChange } from '../../../../shared/task-console/task-console-types'
import type { TaskConsoleAiGitInitSession } from './task-console-ai-git-init'
import type { TaskConsoleState } from './task-console-store'

export type PendingCancelAiGitInit = {
  key: string
  repoId: string
  repoPath: string
  repoName: string
  changes: TaskConsoleAiGitInitRollbackChange[]
  rollingBack: boolean
  error: string | null
}

type CancelActionDeps = {
  set: StoreApi<TaskConsoleState>['setState']
  get: StoreApi<TaskConsoleState>['getState']
  bumpLaunchSeq: (key: string) => void
  patchSession: (
    key: string,
    patch: Partial<TaskConsoleAiGitInitSession>
  ) => TaskConsoleAiGitInitSession | null
  removeSession: (key: string) => void
  disposeSession: (sessionId: string) => Promise<void>
}

function taskConsoleApi() {
  return typeof window !== 'undefined' ? window.api?.taskConsole : undefined
}

export function createTaskConsoleAiGitInitCancelActions(deps: CancelActionDeps) {
  const { set, get, bumpLaunchSeq, patchSession, removeSession, disposeSession } = deps
  const inspectCancelInFlight = new Set<string>()

  return {
    closeAiGitInit: (key: string): void => {
      const entry = get().aiGitInitSessions[key]
      if (!entry || entry.syncingEnv) {
        return
      }
      bumpLaunchSeq(key)
      const sessionId = entry.sessionId
      removeSession(key)
      if (get().pendingCancelAiGitInit?.key === key) {
        set({ pendingCancelAiGitInit: null })
      }
      void taskConsoleApi()
        ?.rollbackAiGitInit?.({
          repoId: entry.repoId,
          repoPath: entry.repoPath,
          clearOnly: true
        })
        .catch(() => {})
      if (sessionId) {
        void disposeSession(sessionId)
      }
    },

    requestCloseAiGitInit: async (key: string): Promise<void> => {
      const entry = get().aiGitInitSessions[key]
      if (
        !entry ||
        entry.syncingEnv ||
        inspectCancelInFlight.has(key) ||
        get().pendingCancelAiGitInit?.rollingBack
      ) {
        return
      }
      if (entry.worktreeReady) {
        get().closeAiGitInit(key)
        return
      }
      const inspectRollback = taskConsoleApi()?.inspectAiGitInitRollback
      if (!inspectRollback) {
        get().closeAiGitInit(key)
        return
      }
      inspectCancelInFlight.add(key)
      try {
        const inspection = await inspectRollback({
          repoId: entry.repoId,
          repoPath: entry.repoPath
        }).catch(() => ({ hasChanges: false, changes: [] }))
        const latest = get().aiGitInitSessions[key]
        if (!latest || latest.syncingEnv) {
          return
        }
        if (latest.worktreeReady || !inspection.hasChanges) {
          get().closeAiGitInit(key)
          return
        }
        set({
          pendingCancelAiGitInit: {
            key,
            repoId: latest.repoId,
            repoPath: latest.repoPath,
            repoName: latest.repoName,
            changes: inspection.changes,
            rollingBack: false,
            error: null
          }
        })
      } finally {
        inspectCancelInFlight.delete(key)
      }
    },

    dismissCancelAiGitInit: (): void => {
      if (get().pendingCancelAiGitInit?.rollingBack) {
        return
      }
      set({ pendingCancelAiGitInit: null })
    },

    confirmCloseAiGitInit: async (
      mode: 'keep' | 'rollback'
    ): Promise<{
      ok: boolean
      reverted: TaskConsoleAiGitInitRollbackChange[]
      error?: string
    }> => {
      const pending = get().pendingCancelAiGitInit
      if (!pending || pending.rollingBack) {
        return { ok: false, reverted: [] }
      }
      const entry = get().aiGitInitSessions[pending.key]
      if (entry?.syncingEnv) {
        return { ok: false, reverted: [] }
      }
      if (mode === 'keep') {
        set({ pendingCancelAiGitInit: null })
        if (entry) {
          get().closeAiGitInit(pending.key)
        } else {
          void taskConsoleApi()
            ?.rollbackAiGitInit?.({
              repoId: pending.repoId,
              repoPath: pending.repoPath,
              clearOnly: true
            })
            .catch(() => {})
          set((state) => ({ projectEnvRevision: state.projectEnvRevision + 1 }))
        }
        return { ok: true, reverted: [] }
      }

      set({
        pendingCancelAiGitInit: {
          ...pending,
          rollingBack: true,
          error: null
        }
      })
      bumpLaunchSeq(pending.key)
      const sessionId = entry?.sessionId ?? null
      if (entry) {
        // Clear sessionId before disposal so the env watcher unmounts and cannot race with rollback.
        patchSession(pending.key, {
          sessionId: null,
          sessionAgent: null,
          starting: false
        })
      }
      if (sessionId) {
        await disposeSession(sessionId)
      }

      const rollbackApi = taskConsoleApi()?.rollbackAiGitInit
      if (!rollbackApi) {
        set({ pendingCancelAiGitInit: null })
        removeSession(pending.key)
        return { ok: true, reverted: [] }
      }
      try {
        const result = await rollbackApi({
          repoId: pending.repoId,
          repoPath: pending.repoPath
        })
        if (result.error) {
          set({
            pendingCancelAiGitInit: {
              ...pending,
              rollingBack: false,
              error: result.error
            }
          })
          return { ok: false, reverted: result.reverted, error: result.error }
        }
        set({ pendingCancelAiGitInit: null })
        removeSession(pending.key)
        const appState = useAppStore.getState()
        await appState.fetchReposForAllHosts().catch(() => {})
        await appState.fetchWorktrees(pending.repoId, { forceLocalOwner: true }).catch(() => {})
        return { ok: true, reverted: result.reverted }
      } catch (reason) {
        const message = reason instanceof Error ? reason.message : String(reason)
        set({
          pendingCancelAiGitInit: {
            ...pending,
            rollingBack: false,
            error: message
          }
        })
        return { ok: false, reverted: [], error: message }
      }
    }
  }
}
