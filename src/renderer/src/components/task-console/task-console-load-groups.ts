import type { StoreApi } from 'zustand'
import type { TaskConsoleState } from './task-console-store'

export const MASTER_TAB_ID = 'master' as const
export const OVERVIEW_TAB_ID = 'overview' as const
export const DECISIONS_TAB_ID = 'decisions' as const

export function createLoadTaskConsoleGroups(
  set: StoreApi<TaskConsoleState>['setState'],
  get: StoreApi<TaskConsoleState>['getState']
): TaskConsoleState['loadGroups'] {
  let loadGeneration = 0
  return async (query) => {
    const api = window.api?.taskConsole
    if (!api) {
      return
    }
    const generation = ++loadGeneration
    const requestedQuery = query ?? get().searchQuery
    set({ loading: true, error: null })
    try {
      const groups = await api.listGroups({ query: requestedQuery })
      if (generation !== loadGeneration || requestedQuery !== get().searchQuery) {
        return
      }
      const currentActive = get().activeGroupId
      const nextActive =
        currentActive && groups.some((g) => g.id === currentActive)
          ? currentActive
          : (groups[0]?.id ?? null)
      set({ groups, loading: false })
      if (nextActive && nextActive !== get().detail?.group.id) {
        await get().selectGroup(nextActive, { keepAiGitInit: true })
      } else if (!nextActive) {
        set({ activeGroupId: null, detail: null, activeConsoleTabId: MASTER_TAB_ID })
      }
    } catch (err) {
      if (generation !== loadGeneration || requestedQuery !== get().searchQuery) {
        return
      }
      set({
        loading: false,
        error: err instanceof Error ? err.message : String(err)
      })
    }
  }
}
