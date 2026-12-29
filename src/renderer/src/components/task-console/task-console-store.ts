import { create } from 'zustand'
import {
  createTaskConsoleAiGitInitActions,
  type AiGitInitModelConfig,
  type OpenAiGitInitInput,
  type PendingCancelAiGitInit,
  type TaskConsoleAiGitInitSession
} from './task-console-ai-git-init'
import {
  createLoadTaskConsoleGroups,
  DECISIONS_TAB_ID,
  MASTER_TAB_ID,
  OVERVIEW_TAB_ID
} from './task-console-load-groups'
import type {
  TaskConsoleChatHandoff,
  TaskConsoleEscalationItem
} from './task-console-escalation-types'
import type {
  TaskConsoleAgentProfile,
  TaskConsoleAiGitInitRollbackChange,
  TaskConsoleAttachment,
  TaskConsoleCCSwitchEndpointGroup,
  TaskConsoleRoutingConfig,
  TaskConsoleRoutingMode,
  TaskConsoleGroup,
  TaskConsoleGroupDetail,
  TaskConsoleMessage,
  TaskConsolePendingPrompt,
  TaskConsoleTask
} from '../../../../shared/task-console/task-console-types'

import {
  createTaskConsoleLayoutSlice,
  type TaskConsoleLayoutSlice
} from './task-console-layout-slice'

export { DECISIONS_TAB_ID, MASTER_TAB_ID, OVERVIEW_TAB_ID }

export type PendingRouteContext = {
  groupId: string
  prompt: string
  attachments: TaskConsoleAttachment[]
}

export type TaskConsoleState = TaskConsoleLayoutSlice & {
  profiles: TaskConsoleAgentProfile[]
  groups: TaskConsoleGroup[]
  searchQuery: string
  activeGroupId: string | null
  detail: TaskConsoleGroupDetail | null
  /** Task tabIds currently open in the top tab bar (Master tab is always pinned first). */
  openTabIdsByGroup: Record<string, string[]>
  activeConsoleTabId: string
  previewTaskId: string | null
  aiGitInitSessions: Record<string, TaskConsoleAiGitInitSession>
  activeAiGitInitKey: string | null
  pendingCancelAiGitInit: PendingCancelAiGitInit | null
  projectEnvRevision: number
  routingMode: TaskConsoleRoutingMode
  routingConfig: TaskConsoleRoutingConfig
  ccSwitchEndpointGroups: TaskConsoleCCSwitchEndpointGroup[]
  pendingPrompts: TaskConsolePendingPrompt[]
  escalations: TaskConsoleEscalationItem[]
  dismissedErrorVersions: Record<string, number>
  promptDockCollapsed: boolean
  chatHandoff: TaskConsoleChatHandoff | null
  decisionCountsByGroup: Record<string, number>
  contractCountsByGroup: Record<string, number>
  decisionsRevision: number
  mailboxRevision: number
  helpOpen: boolean
  helpChapterId: string
  helpComposerDraft: { id: string; text: string } | null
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
  loadCCSwitchEndpointGroups: () => Promise<void>
  saveRoutingConfig: (patch: Partial<TaskConsoleRoutingConfig>) => Promise<void>
  pushEscalation: (item: TaskConsoleEscalationItem) => void
  resolveEscalation: (id: string) => void
  dismissTaskErrorPrompt: (taskId: string, updatedAt: number) => void
  setPromptDockCollapsed: (collapsed: boolean) => void
  setChatHandoff: (handoff: TaskConsoleChatHandoff | null) => void
  setGroupDecisionCount: (groupId: string, count: number) => void
  setGroupContractCount: (groupId: string, count: number) => void
  bumpDecisionsRevision: () => void
  bumpMailboxRevision: () => void
  openHelp: (chapterId?: string) => void
  closeHelp: () => void
  setHelpChapterId: (chapterId: string) => void
  applyHelpPrompt: (text: string) => void
  clearHelpComposerDraft: (id: string) => void
  loadGroups: (query?: string) => Promise<void>
  showCreatedGroup: (group: TaskConsoleGroup) => Promise<void>
  upsertGroup: (group: TaskConsoleGroup) => void
  selectGroup: (groupId: string, options?: { keepAiGitInit?: boolean }) => Promise<void>
  setActiveConsoleTabId: (tabId: string) => void
  openAiGitInit: (input: OpenAiGitInitInput) => void
  focusAiGitInit: (key: string) => void
  minimizeAiGitInit: () => void
  restartAiGitInit: (key: string, config: AiGitInitModelConfig) => void
  closeAiGitInit: (key: string) => void
  requestCloseAiGitInit: (key: string) => Promise<void>
  dismissCancelAiGitInit: () => void
  confirmCloseAiGitInit: (mode: 'keep' | 'rollback') => Promise<{
    ok: boolean
    reverted: TaskConsoleAiGitInitRollbackChange[]
    error?: string
  }>
  syncAiGitInitEnv: (key: string) => Promise<boolean>
  openTaskPreview: (taskId: string) => void
  closeTaskPreview: () => void
  openAndFocusTaskTab: (task: TaskConsoleTask) => void
  closeTaskTab: (tabId: string, groupId?: string) => void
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
  aiGitInitSessions: {},
  activeAiGitInitKey: null,
  pendingCancelAiGitInit: null,
  projectEnvRevision: 0,
  routingMode: 'master',
  routingConfig: {
    suggestAgent: 'master',
    suggestModel: '',
    autoAgent: 'local-rules',
    autoModel: ''
  },
  ccSwitchEndpointGroups: [],
  pendingPrompts: [],
  escalations: [],
  dismissedErrorVersions: {},
  promptDockCollapsed: false,
  chatHandoff: null,
  decisionCountsByGroup: {},
  contractCountsByGroup: {},
  decisionsRevision: 0,
  mailboxRevision: 0,
  helpOpen: false,
  helpChapterId: 'getting-started',
  helpComposerDraft: null,
  ...createTaskConsoleLayoutSlice(set, get),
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

  loadCCSwitchEndpointGroups: async () => {
    const api = window.api?.taskConsole
    if (!api?.listCCSwitchEndpointGroups) {
      return
    }
    try {
      const groups = await api.listCCSwitchEndpointGroups()
      set({ ccSwitchEndpointGroups: groups })
    } catch {
      set({ ccSwitchEndpointGroups: [] })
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

  pushEscalation: (item) =>
    set((state) => ({
      escalations: [...state.escalations.filter((existing) => existing.id !== item.id), item],
      promptDockCollapsed: false
    })),

  resolveEscalation: (id) =>
    set((state) => ({
      escalations: state.escalations.filter((item) => item.id !== id)
    })),

  dismissTaskErrorPrompt: (taskId, updatedAt) =>
    set((state) => ({
      dismissedErrorVersions: {
        ...state.dismissedErrorVersions,
        [taskId]: updatedAt
      }
    })),

  setPromptDockCollapsed: (collapsed) => set({ promptDockCollapsed: collapsed }),

  setChatHandoff: (handoff) => set({ chatHandoff: handoff }),

  setGroupDecisionCount: (groupId, count) =>
    set((state) =>
      state.decisionCountsByGroup[groupId] === count
        ? state
        : { decisionCountsByGroup: { ...state.decisionCountsByGroup, [groupId]: count } }
    ),

  setGroupContractCount: (groupId, count) =>
    set((state) =>
      state.contractCountsByGroup[groupId] === count
        ? state
        : { contractCountsByGroup: { ...state.contractCountsByGroup, [groupId]: count } }
    ),

  bumpDecisionsRevision: () => set((state) => ({ decisionsRevision: state.decisionsRevision + 1 })),

  bumpMailboxRevision: () => set((state) => ({ mailboxRevision: state.mailboxRevision + 1 })),

  openHelp: (chapterId) =>
    set((state) => ({
      helpOpen: true,
      helpChapterId: chapterId ?? state.helpChapterId
    })),

  closeHelp: () => set({ helpOpen: false }),

  setHelpChapterId: (chapterId) => set({ helpChapterId: chapterId }),

  applyHelpPrompt: (text) =>
    set({
      helpOpen: false,
      activeConsoleTabId: MASTER_TAB_ID,
      helpComposerDraft: { id: `help_${Date.now()}`, text }
    }),

  clearHelpComposerDraft: (id) =>
    set((state) => (state.helpComposerDraft?.id === id ? { helpComposerDraft: null } : state)),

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

  loadGroups: createLoadTaskConsoleGroups(set, get),

  ...createTaskConsoleAiGitInitActions(set, get),

  selectGroup: async (groupId, options) => {
    const api = window.api?.taskConsole
    if (!api) {
      return
    }
    set((state) => ({
      activeGroupId: groupId,
      activeConsoleTabId: MASTER_TAB_ID,
      helpOpen: false,
      activeAiGitInitKey: options?.keepAiGitInit ? state.activeAiGitInitKey : null,
      error: null
    }))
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
        const openTabs = existingOpen ?? detail.tasks.filter((t) => !t.archived).map((t) => t.tabId)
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

  showCreatedGroup: async (group) => {
    set((state) => ({
      groups: [group, ...state.groups.filter((existing) => existing.id !== group.id)],
      searchQuery: '',
      loading: false
    }))
    const selection = get().selectGroup(group.id)
    await Promise.all([selection, get().loadGroups('')])
  },

  upsertGroup: (group) =>
    set((state) => ({
      groups: state.groups.map((existing) => (existing.id === group.id ? group : existing)),
      detail: state.detail?.group.id === group.id ? { ...state.detail, group } : state.detail
    })),

  setActiveConsoleTabId: (tabId) => set({ activeConsoleTabId: tabId, helpOpen: false }),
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
        activeConsoleTabId: task.tabId,
        helpOpen: false
      }
    }),

  closeTaskTab: (tabId, targetGroupId) =>
    set((state) => {
      const groupId = targetGroupId ?? state.activeGroupId
      if (
        !groupId ||
        tabId === MASTER_TAB_ID ||
        tabId === OVERVIEW_TAB_ID ||
        tabId === DECISIONS_TAB_ID
      ) {
        return state
      }
      const currentOpen = state.openTabIdsByGroup[groupId]
      if (!currentOpen) {
        return state
      }
      const nextOpen = currentOpen.filter((id) => id !== tabId)
      const nextActive =
        state.activeGroupId === groupId && state.activeConsoleTabId === tabId
          ? MASTER_TAB_ID
          : state.activeConsoleTabId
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
        ? state.detail.tasks.map((t) => (t.id === task.id ? { ...task, archived: t.archived } : t))
        : [...state.detail.tasks, task]
      const currentOpen = state.openTabIdsByGroup[task.groupId] ?? []
      const nextOpen =
        !exists && !task.archived && !currentOpen.includes(task.tabId)
          ? [...currentOpen, task.tabId]
          : currentOpen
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
