import { create } from 'zustand'
import type {
  TaskConsoleAgentProfile,
  TaskConsoleAttachment,
  TaskConsoleRoutingConfig,
  TaskConsoleRoutingMode,
  TaskConsoleGroup,
  TaskConsoleGroupDetail,
  TaskConsoleMessage,
  TaskConsolePendingPrompt,
  TaskConsoleTask
} from '../../../../shared/task-console/task-console-types'

export const MASTER_TAB_ID = 'master' as const

export type PendingRouteContext = {
  groupId: string
  prompt: string
  attachments: TaskConsoleAttachment[]
}

type TaskConsoleState = {
  profiles: TaskConsoleAgentProfile[]
  groups: TaskConsoleGroup[]
  searchQuery: string
  activeGroupId: string | null
  detail: TaskConsoleGroupDetail | null
  /** Task tabIds currently open in the top tab bar (Master tab is always pinned first). */
  openTabIdsByGroup: Record<string, string[]>
  activeConsoleTabId: string
  previewTaskId: string | null
  routingMode: TaskConsoleRoutingMode
  routingConfig: TaskConsoleRoutingConfig
  pendingPrompts: TaskConsolePendingPrompt[]
  pendingRouteContexts: Record<string, PendingRouteContext>
  modelSwitchTaskIds: string[]
  setTaskModelSwitching: (taskId: string, switching: boolean) => void
  loading: boolean
  error: string | null

  setSearchQuery: (query: string) => void
  setRoutingMode: (mode: TaskConsoleRoutingMode) => void
  registerPendingRouteContext: (promptId: string, ctx: PendingRouteContext) => void
  consumePendingRouteContext: (promptId: string) => PendingRouteContext | null
  loadProfiles: () => Promise<void>
  loadRoutingConfig: () => Promise<void>
  saveRoutingConfig: (patch: Partial<TaskConsoleRoutingConfig>) => Promise<void>
  loadGroups: (query?: string) => Promise<void>
  upsertGroup: (group: TaskConsoleGroup) => void
  selectGroup: (groupId: string) => Promise<void>
  setActiveConsoleTabId: (tabId: string) => void
  openTaskPreview: (taskId: string) => void
  closeTaskPreview: () => void
  openAndFocusTaskTab: (task: TaskConsoleTask) => void
  closeTaskTab: (tabId: string) => void
  upsertTask: (task: TaskConsoleTask) => void
  appendMessageLocal: (message: TaskConsoleMessage) => void
  pushPendingPrompt: (prompt: TaskConsolePendingPrompt) => void
  replaceSessionPrompts: (sessionId: string, prompts: TaskConsolePendingPrompt[]) => void
  removePendingPrompt: (promptId: string) => void
  setError: (error: string | null) => void
}

export const useTaskConsoleStore = create<TaskConsoleState>((set, get) => ({
  profiles: [],
  groups: [],
  searchQuery: '',
  activeGroupId: null,
  detail: null,
  openTabIdsByGroup: {},
  activeConsoleTabId: MASTER_TAB_ID,
  previewTaskId: null,
  routingMode: 'master',
  routingConfig: {
    suggestAgent: 'master',
    suggestModel: '',
    autoAgent: 'local-rules',
    autoModel: ''
  },
  pendingPrompts: [],
  pendingRouteContexts: {},
  modelSwitchTaskIds: [],
  setTaskModelSwitching: (taskId, switching) =>
    set((state) => ({
      modelSwitchTaskIds: switching
        ? [...new Set([...state.modelSwitchTaskIds, taskId])]
        : state.modelSwitchTaskIds.filter((id) => id !== taskId)
    })),
  loading: false,
  error: null,

  setRoutingMode: (mode) => set({ routingMode: mode }),

  registerPendingRouteContext: (promptId, ctx) =>
    set((state) => ({
      pendingRouteContexts: { ...state.pendingRouteContexts, [promptId]: ctx }
    })),

  consumePendingRouteContext: (promptId) => {
    const existing = get().pendingRouteContexts[promptId] ?? null
    if (existing) {
      set((state) => {
        const next = { ...state.pendingRouteContexts }
        delete next[promptId]
        return { pendingRouteContexts: next }
      })
    }
    return existing
  },

  setSearchQuery: (query) => {
    set({ searchQuery: query })
    void get().loadGroups(query)
  },

  loadRoutingConfig: async () => {
    const api = window.api?.taskConsole
    if (!api) {
      return
    }
    try {
      const cfg = await api.getRoutingConfig()
      set({ routingConfig: cfg })
    } catch {
      // keep defaults
    }
  },

  saveRoutingConfig: async (patch) => {
    const api = window.api?.taskConsole
    if (!api) {
      return
    }
    const saved = await api.saveRoutingConfig(patch)
    set({ routingConfig: saved })
  },

  loadProfiles: async () => {
    const api = window.api?.taskConsole
    if (!api) {
      return
    }
    try {
      const profiles = await api.listProfiles()
      set({ profiles })
    } catch {
      // Ignore profile load error when offline
    }
  },

  loadGroups: async (query) => {
    const api = window.api?.taskConsole
    if (!api) {
      return
    }
    set({ loading: true, error: null })
    try {
      const groups = await api.listGroups({ query: query ?? get().searchQuery })
      const currentActive = get().activeGroupId
      const nextActive =
        currentActive && groups.some((g) => g.id === currentActive)
          ? currentActive
          : (groups[0]?.id ?? null)
      set({ groups, loading: false })
      if (nextActive && nextActive !== get().detail?.group.id) {
        await get().selectGroup(nextActive)
      } else if (!nextActive) {
        set({ activeGroupId: null, detail: null, activeConsoleTabId: MASTER_TAB_ID })
      }
    } catch (err) {
      set({
        loading: false,
        error: err instanceof Error ? err.message : String(err)
      })
    }
  },

  selectGroup: async (groupId) => {
    const api = window.api?.taskConsole
    if (!api) {
      return
    }
    set({ activeGroupId: groupId, activeConsoleTabId: MASTER_TAB_ID, error: null })
    try {
      const detail = await api.getGroupDetail({ groupId })
      if (get().activeGroupId !== groupId) {
        return
      }
      if (!detail) {
        set({ detail: null })
        return
      }
      set((state) => {
        const existingOpen = state.openTabIdsByGroup[groupId]
        const openTabs = existingOpen ?? detail.tasks.map((t) => t.tabId)
        return {
          detail,
          openTabIdsByGroup: {
            ...state.openTabIdsByGroup,
            [groupId]: openTabs
          }
        }
      })
    } catch (err) {
      set({ error: err instanceof Error ? err.message : String(err) })
    }
  },

  upsertGroup: (group) =>
    set((state) => ({
      groups: state.groups.map((existing) => (existing.id === group.id ? group : existing)),
      detail: state.detail?.group.id === group.id ? { ...state.detail, group } : state.detail
    })),

  setActiveConsoleTabId: (tabId) => set({ activeConsoleTabId: tabId }),
  openTaskPreview: (taskId) => set({ previewTaskId: taskId }),
  closeTaskPreview: () => set({ previewTaskId: null }),

  openAndFocusTaskTab: (task) =>
    set((state) => {
      const currentOpen = state.openTabIdsByGroup[task.groupId] ?? []
      const nextOpen = currentOpen.includes(task.tabId) ? currentOpen : [...currentOpen, task.tabId]
      return {
        openTabIdsByGroup: {
          ...state.openTabIdsByGroup,
          [task.groupId]: nextOpen
        },
        activeConsoleTabId: task.tabId
      }
    }),

  closeTaskTab: (tabId) =>
    set((state) => {
      const groupId = state.activeGroupId
      if (!groupId || tabId === MASTER_TAB_ID) {
        return state
      }
      const currentOpen = state.openTabIdsByGroup[groupId] ?? []
      const nextOpen = currentOpen.filter((id) => id !== tabId)
      const nextActive =
        state.activeConsoleTabId === tabId ? MASTER_TAB_ID : state.activeConsoleTabId
      return {
        openTabIdsByGroup: {
          ...state.openTabIdsByGroup,
          [groupId]: nextOpen
        },
        activeConsoleTabId: nextActive
      }
    }),

  upsertTask: (task) =>
    set((state) => {
      if (!state.detail || state.detail.group.id !== task.groupId) {
        return state
      }
      const exists = state.detail.tasks.some((t) => t.id === task.id)
      const tasks = exists
        ? state.detail.tasks.map((t) => (t.id === task.id ? task : t))
        : [...state.detail.tasks, task]
      const currentOpen = state.openTabIdsByGroup[task.groupId] ?? []
      const nextOpen =
        !exists && !currentOpen.includes(task.tabId) ? [...currentOpen, task.tabId] : currentOpen
      return {
        detail: { ...state.detail, tasks },
        openTabIdsByGroup: {
          ...state.openTabIdsByGroup,
          [task.groupId]: nextOpen
        }
      }
    }),

  appendMessageLocal: (message) =>
    set((state) => {
      if (!state.detail || state.detail.group.id !== message.groupId) {
        return state
      }
      if (state.detail.messages.some((m) => m.id === message.id)) {
        return state
      }
      return {
        detail: {
          ...state.detail,
          messages: [...state.detail.messages, message]
        }
      }
    }),

  pushPendingPrompt: (prompt) =>
    set((state) => {
      if (state.pendingPrompts.some((p) => p.id === prompt.id)) {
        return state
      }
      return { pendingPrompts: [...state.pendingPrompts, prompt] }
    }),

  replaceSessionPrompts: (sessionId, prompts) =>
    set((state) => {
      const existing = state.pendingPrompts.filter((prompt) => prompt.sessionId === sessionId)
      if (
        existing.length === prompts.length &&
        existing.every(
          (prompt, index) =>
            prompt.id === prompts[index].id && prompt.revision === prompts[index].revision
        )
      ) {
        return state
      }
      return {
        pendingPrompts: [
          ...state.pendingPrompts.filter((prompt) => prompt.sessionId !== sessionId),
          ...prompts
        ]
      }
    }),

  removePendingPrompt: (promptId) =>
    set((state) => ({
      pendingPrompts: state.pendingPrompts.filter((p) => p.id !== promptId)
    })),

  setError: (error) => set({ error })
}))
