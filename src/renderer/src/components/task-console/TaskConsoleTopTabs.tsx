import { useTranslate } from '@/i18n/use-translate'
import React from 'react'
import { Bot, LayoutDashboard, Loader, X } from 'lucide-react'
import type {
  TaskConsoleTask,
  TaskConsoleTaskStatus
} from '../../../../shared/task-console/task-console-types'
import { TaskConsoleAgentAvatar } from './TaskConsoleAgentAvatar'
import { MASTER_TAB_ID, OVERVIEW_TAB_ID, useTaskConsoleStore } from './task-console-store'

function statusDotClass(status: TaskConsoleTaskStatus): string {
  switch (status) {
    case 'running':
      return 'bg-callout-note animate-pulse'
    case 'waiting_input':
      return 'bg-status-warning animate-pulse'
    case 'completed':
      return 'bg-status-success'
    case 'error':
      return 'bg-destructive'
    default:
      return 'bg-muted-foreground/50'
  }
}

export function TaskConsoleTopTabs({
  tasks,
  openTabIds
}: {
  tasks: TaskConsoleTask[]
  openTabIds: string[]
}): React.JSX.Element {
  const t = useTranslate()
  const profiles = useTaskConsoleStore((s) => s.profiles)
  const activeConsoleTabId = useTaskConsoleStore((s) => s.activeConsoleTabId)
  const setActiveConsoleTabId = useTaskConsoleStore((s) => s.setActiveConsoleTabId)
  const closeTaskTab = useTaskConsoleStore((s) => s.closeTaskTab)

  const openTasks = openTabIds
    .map((tabId) => tasks.find((t) => t.tabId === tabId))
    .filter((t): t is TaskConsoleTask => Boolean(t))

  return (
    <div
      data-testid="task-console-top-tabs"
      className="flex h-10 shrink-0 items-center gap-1 overflow-x-auto border-b border-border bg-muted/30 px-2"
    >
      {/* Tab 1 is permanently pinned as the Master Console */}
      <button
        data-testid="task-console-tab-master"
        type="button"
        onClick={() => setActiveConsoleTabId(MASTER_TAB_ID)}
        className={`flex h-7 shrink-0 items-center gap-1.5 rounded-md px-3 text-xs font-medium transition-colors ${
          activeConsoleTabId === MASTER_TAB_ID
            ? 'bg-background text-foreground shadow-xs ring-1 ring-border'
            : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground'
        }`}
      >
        <Bot className="size-3.5 text-primary" />
        <span>{t('settings.taskConsole.workspaceMasterTab', 'Master console')}</span>
      </button>

      {/* Tab 2 is permanently pinned as the per-collection Overview Board */}
      <button
        data-testid="task-console-tab-overview"
        type="button"
        onClick={() => setActiveConsoleTabId(OVERVIEW_TAB_ID)}
        className={`flex h-7 shrink-0 items-center gap-1.5 rounded-md px-3 text-xs font-medium transition-colors ${
          activeConsoleTabId === OVERVIEW_TAB_ID
            ? 'bg-background text-foreground shadow-xs ring-1 ring-border'
            : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground'
        }`}
      >
        <LayoutDashboard className="size-3.5 text-primary" />
        <span>{t('settings.taskConsole.overview.tab', '全局看板')}</span>
      </button>

      {/* Dispatched agent task tabs */}
      {openTasks.map((task) => {
        const profile = profiles.find((p) => p.id === task.profileId)
        const isActive = activeConsoleTabId === task.tabId
        return (
          <div
            key={task.tabId}
            data-testid={`task-console-tab-${task.alias}`}
            onClick={() => setActiveConsoleTabId(task.tabId)}
            role="tab"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                setActiveConsoleTabId(task.tabId)
              }
            }}
            className={`group flex h-7 max-w-52 shrink-0 cursor-pointer items-center gap-1.5 rounded-md px-2.5 text-xs transition-colors ${
              isActive
                ? 'bg-background text-foreground shadow-xs ring-1 ring-border'
                : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground'
            }`}
          >
            {task.status === 'running' ? (
              <Loader
                aria-hidden="true"
                className="size-3 shrink-0 animate-spin text-callout-note [animation-duration:1.4s] motion-reduce:animate-none"
              />
            ) : (
              <span className={`size-2 shrink-0 rounded-full ${statusDotClass(task.status)}`} />
            )}
            <TaskConsoleAgentAvatar avatar={profile?.avatar} className="size-4" />
            <span className="truncate font-medium">{task.title}</span>
            <button
              type="button"
              title={t(
                'settings.taskConsole.workspaceCloseTab',
                'Close tab. Open the task again from the master console.'
              )}
              onClick={(e) => {
                e.stopPropagation()
                closeTaskTab(task.tabId)
              }}
              className="ml-0.5 rounded p-0.5 opacity-60 hover:bg-accent hover:opacity-100"
            >
              <X className="size-3" />
            </button>
          </div>
        )
      })}
    </div>
  )
}
