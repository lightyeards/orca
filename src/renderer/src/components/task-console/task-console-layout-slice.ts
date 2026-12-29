import type { StateCreator } from 'zustand'
import {
  clampTaskConsolePanelWidth,
  readStoredPanelWidth,
  TASK_CONSOLE_SIDEBAR_BOUNDS,
  TASK_CONSOLE_TASK_LIST_BOUNDS,
  writeStoredPanelWidth
} from './TaskConsoleResizeHandle'

const SIDEBAR_COLLAPSED_KEY = 'orca.taskConsole.sidebarCollapsed'
const TASK_LIST_COLLAPSED_KEY = 'orca.taskConsole.taskListCollapsed'
const SIDEBAR_WIDTH_KEY = 'orca.taskConsole.sidebarWidth'
const TASK_LIST_WIDTH_KEY = 'orca.taskConsole.taskListWidth'

function readStoredBoolean(key: string): boolean {
  try {
    return window.localStorage.getItem(key) === '1'
  } catch {
    return false
  }
}

function writeStoredBoolean(key: string, value: boolean): void {
  try {
    window.localStorage.setItem(key, value ? '1' : '0')
  } catch {
    // ignore storage errors in restricted contexts
  }
}

export type TaskConsoleLayoutSlice = {
  sidebarCollapsed: boolean
  taskListCollapsed: boolean
  sidebarWidth: number
  taskListWidth: number
  overviewPromptDockOpen: boolean
  focusedPromptAlias: string | null
  setSidebarCollapsed: (collapsed: boolean) => void
  toggleSidebarCollapsed: () => void
  setTaskListCollapsed: (collapsed: boolean) => void
  toggleTaskListCollapsed: () => void
  setSidebarWidth: (width: number) => void
  resetSidebarWidth: () => void
  setTaskListWidth: (width: number) => void
  resetTaskListWidth: () => void
  openOverviewPromptDock: (alias?: string | null) => void
  closeOverviewPromptDock: () => void
}

export function createTaskConsoleLayoutSlice<T extends TaskConsoleLayoutSlice>(
  set: Parameters<StateCreator<T>>[0],
  get: Parameters<StateCreator<T>>[1]
): TaskConsoleLayoutSlice {
  return {
    sidebarCollapsed: readStoredBoolean(SIDEBAR_COLLAPSED_KEY),
    taskListCollapsed: readStoredBoolean(TASK_LIST_COLLAPSED_KEY),
    sidebarWidth: readStoredPanelWidth(
      SIDEBAR_WIDTH_KEY,
      TASK_CONSOLE_SIDEBAR_BOUNDS.defaultWidth,
      TASK_CONSOLE_SIDEBAR_BOUNDS.minWidth,
      TASK_CONSOLE_SIDEBAR_BOUNDS.maxWidth
    ),
    taskListWidth: readStoredPanelWidth(
      TASK_LIST_WIDTH_KEY,
      TASK_CONSOLE_TASK_LIST_BOUNDS.defaultWidth,
      TASK_CONSOLE_TASK_LIST_BOUNDS.minWidth,
      TASK_CONSOLE_TASK_LIST_BOUNDS.maxWidth
    ),
    overviewPromptDockOpen: false,
    focusedPromptAlias: null,
    openOverviewPromptDock: (alias) =>
      set({ overviewPromptDockOpen: true, focusedPromptAlias: alias ?? null } as Partial<T>),
    closeOverviewPromptDock: () =>
      set({ overviewPromptDockOpen: false, focusedPromptAlias: null } as Partial<T>),
    setSidebarCollapsed: (collapsed) => {
      writeStoredBoolean(SIDEBAR_COLLAPSED_KEY, collapsed)
      set({ sidebarCollapsed: collapsed } as Partial<T>)
    },
    toggleSidebarCollapsed: () => {
      const next = !get().sidebarCollapsed
      writeStoredBoolean(SIDEBAR_COLLAPSED_KEY, next)
      set({ sidebarCollapsed: next } as Partial<T>)
    },
    setTaskListCollapsed: (collapsed) => {
      writeStoredBoolean(TASK_LIST_COLLAPSED_KEY, collapsed)
      set({ taskListCollapsed: collapsed } as Partial<T>)
    },
    toggleTaskListCollapsed: () => {
      const next = !get().taskListCollapsed
      writeStoredBoolean(TASK_LIST_COLLAPSED_KEY, next)
      set({ taskListCollapsed: next } as Partial<T>)
    },
    setSidebarWidth: (width) => {
      const clamped = clampTaskConsolePanelWidth(
        width,
        TASK_CONSOLE_SIDEBAR_BOUNDS.minWidth,
        TASK_CONSOLE_SIDEBAR_BOUNDS.maxWidth
      )
      writeStoredPanelWidth(SIDEBAR_WIDTH_KEY, clamped)
      set({ sidebarWidth: clamped } as Partial<T>)
    },
    resetSidebarWidth: () => {
      writeStoredPanelWidth(SIDEBAR_WIDTH_KEY, TASK_CONSOLE_SIDEBAR_BOUNDS.defaultWidth)
      set({ sidebarWidth: TASK_CONSOLE_SIDEBAR_BOUNDS.defaultWidth } as Partial<T>)
    },
    setTaskListWidth: (width) => {
      const clamped = clampTaskConsolePanelWidth(
        width,
        TASK_CONSOLE_TASK_LIST_BOUNDS.minWidth,
        TASK_CONSOLE_TASK_LIST_BOUNDS.maxWidth
      )
      writeStoredPanelWidth(TASK_LIST_WIDTH_KEY, clamped)
      set({ taskListWidth: clamped } as Partial<T>)
    },
    resetTaskListWidth: () => {
      writeStoredPanelWidth(TASK_LIST_WIDTH_KEY, TASK_CONSOLE_TASK_LIST_BOUNDS.defaultWidth)
      set({ taskListWidth: TASK_CONSOLE_TASK_LIST_BOUNDS.defaultWidth } as Partial<T>)
    }
  }
}
