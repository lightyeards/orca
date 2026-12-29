import { useTranslate } from '@/i18n/use-translate'
import React, { useState } from 'react'
import { Bot, FolderGit2, PanelLeftClose, Plus, Search, Sparkles, Trash2, X } from 'lucide-react'
import { openAgentSettingsAction } from '@/components/settings/navigation/open-agent-settings'
import { TASK_CONSOLE_SIDEBAR_BOUNDS, TaskConsoleResizeHandle } from './TaskConsoleResizeHandle'
import { useTaskConsoleStore } from './task-console-store'
import { TaskConsoleGroupForm } from './TaskConsoleGroupForm'

export function TaskConsoleSidebar(): React.JSX.Element | null {
  const t = useTranslate()
  const sidebarCollapsed = useTaskConsoleStore((s) => s.sidebarCollapsed)
  const toggleSidebarCollapsed = useTaskConsoleStore((s) => s.toggleSidebarCollapsed)
  const sidebarWidth = useTaskConsoleStore((s) => s.sidebarWidth)
  const setSidebarWidth = useTaskConsoleStore((s) => s.setSidebarWidth)
  const resetSidebarWidth = useTaskConsoleStore((s) => s.resetSidebarWidth)
  const profiles = useTaskConsoleStore((s) => s.profiles)
  const groups = useTaskConsoleStore((s) => s.groups)
  const searchQuery = useTaskConsoleStore((s) => s.searchQuery)
  const activeGroupId = useTaskConsoleStore((s) => s.activeGroupId)
  const aiGitInitSessions = useTaskConsoleStore((s) => s.aiGitInitSessions)
  const activeAiGitInitKey = useTaskConsoleStore((s) => s.activeAiGitInitKey)
  const focusAiGitInit = useTaskConsoleStore((s) => s.focusAiGitInit)
  const requestCloseAiGitInit = useTaskConsoleStore((s) => s.requestCloseAiGitInit)
  const setSearchQuery = useTaskConsoleStore((s) => s.setSearchQuery)
  const selectGroup = useTaskConsoleStore((s) => s.selectGroup)
  const loadGroups = useTaskConsoleStore((s) => s.loadGroups)
  const profileSettings = openAgentSettingsAction({ kind: 'local' })
  const [creating, setCreating] = useState(false)
  const aiGitInitList = Object.values(aiGitInitSessions)

  if (sidebarCollapsed) {
    return null
  }

  const handleDeleteGroup = async (e: React.MouseEvent, groupId: string): Promise<void> => {
    e.stopPropagation()
    const api = window.api?.taskConsole
    if (!api) {
      return
    }
    await api.deleteGroup({ groupId })
    await loadGroups()
  }

  return (
    <aside
      data-testid="task-console-sidebar"
      style={{ width: sidebarWidth }}
      className="relative flex h-full shrink-0 flex-col border-r border-border bg-sidebar"
    >
      <div className="flex items-center gap-1.5 border-b border-border px-2.5 py-2">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            data-testid="task-console-search-input"
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('settings.taskConsole.workspaceSearch', 'Search collections or IDs…')}
            className="w-full rounded-md border border-border bg-background py-1.5 pr-2 pl-8 text-xs text-foreground outline-none focus:border-primary"
          />
        </div>
        <button
          data-testid="task-console-create-group-btn"
          type="button"
          title={t('settings.taskConsole.workspaceNewCollection', 'Create a task collection')}
          onClick={() => setCreating((v) => !v)}
          className="flex size-7 shrink-0 items-center justify-center rounded-md border border-border bg-background text-foreground hover:bg-accent"
        >
          <Plus className="size-4" />
        </button>
        <button
          data-testid="task-console-sidebar-collapse-btn"
          type="button"
          aria-label={t('settings.taskConsole.layout.collapseCollections', 'Collapse collections')}
          title={t('settings.taskConsole.layout.collapseCollections', 'Collapse collections')}
          onClick={toggleSidebarCollapsed}
          className="flex size-7 shrink-0 items-center justify-center rounded-md border border-border bg-background text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          <PanelLeftClose className="size-3.5" />
        </button>
      </div>

      {/* Bot-style Custom Agent Profiles bar */}
      <div className="flex items-center justify-between border-b border-border px-3 py-2 text-xs">
        <span className="text-[11px] font-medium text-muted-foreground">
          {t('settings.taskConsole.workspaceCustomAgents', 'Custom agents ({{count}})', {
            count: profiles.length
          })}
        </span>
        <button
          data-testid="task-console-open-profiles-btn"
          type="button"
          onClick={profileSettings.onClick}
          className="flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1 text-[11px] font-medium text-foreground hover:bg-accent"
        >
          <Bot className="size-3.5 text-primary" />
          <span>{profileSettings.label}</span>
        </button>
      </div>

      {creating ? <TaskConsoleGroupForm onClose={() => setCreating(false)} /> : null}

      {aiGitInitList.length > 0 ? (
        <div
          data-testid="task-console-ai-git-sidebar-list"
          className="space-y-1 border-b border-border bg-muted/20 p-2"
        >
          <div className="px-1 text-[10px] font-medium text-muted-foreground">
            {t('settings.taskConsole.env.aiActiveSessions', 'AI Git setup ({{count}})', {
              count: aiGitInitList.length
            })}
          </div>
          {aiGitInitList.map((aiSession) => {
            const active = aiSession.key === activeAiGitInitKey
            const hasError = Boolean(aiSession.startError || aiSession.setupError)
            return (
              <div
                key={aiSession.key}
                className={`group flex items-center gap-1 rounded-md transition-colors ${
                  active ? 'bg-accent text-accent-foreground' : 'text-foreground hover:bg-accent/50'
                }`}
              >
                <button
                  type="button"
                  data-testid={`task-console-ai-git-sidebar-item-${aiSession.repoName}`}
                  title={aiSession.repoPath}
                  onClick={() => focusAiGitInit(aiSession.key)}
                  className="flex min-w-0 flex-1 items-center gap-1.5 px-2 py-1.5 text-left text-xs"
                >
                  <Sparkles className="size-3.5 shrink-0 text-primary" />
                  <span className="min-w-0 flex-1 truncate font-medium">{aiSession.repoName}</span>
                  <span
                    className={`size-1.5 shrink-0 rounded-full ${
                      hasError
                        ? 'bg-destructive'
                        : aiSession.worktreeReady
                          ? 'bg-status-success'
                          : aiSession.starting || aiSession.syncingEnv
                            ? 'bg-callout-note animate-pulse'
                            : 'bg-primary/70'
                    }`}
                  />
                </button>
                <button
                  type="button"
                  data-testid={`task-console-ai-git-sidebar-close-${aiSession.repoName}`}
                  disabled={aiSession.syncingEnv}
                  title={t('settings.taskConsole.env.aiCloseSession', 'End setup')}
                  onClick={() => void requestCloseAiGitInit(aiSession.key)}
                  className="mr-1 shrink-0 rounded p-1 text-muted-foreground opacity-70 hover:bg-accent hover:text-foreground hover:opacity-100 disabled:pointer-events-none disabled:opacity-30"
                >
                  <X className="size-3" />
                </button>
              </div>
            )
          })}
        </div>
      ) : null}

      <div className="scrollbar-sleek flex-1 overflow-y-auto p-2">
        {groups.length === 0 ? (
          <div className="px-2 py-6 text-center text-xs text-muted-foreground">
            {t(
              'settings.taskConsole.workspaceEmptySidebar',
              'No task collections. Select + to create one.'
            )}
          </div>
        ) : (
          <ul className="space-y-1">
            {groups.map((group) => {
              const active = !activeAiGitInitKey && group.id === activeGroupId
              const repoLabel = group.repoPath
                ? group.repoPath.split(/[\\/]/).pop()
                : t('settings.taskConsole.workspaceDefaultWorkspace', 'Default workspace')
              return (
                <li key={group.id}>
                  <button
                    data-testid={`task-console-group-item-${group.id}`}
                    type="button"
                    title={[
                      group.title,
                      t('settings.taskConsole.groupForm.boundProject', 'Project {{path}}', {
                        path: group.repoPath
                      }),
                      group.baseBranch &&
                        t('settings.taskConsole.groupForm.base', 'Base {{ref}}', {
                          ref: group.baseBranch
                        }),
                      t('settings.taskConsole.groupForm.master', 'Master {{agent}}', {
                        agent: group.masterAgent
                      })
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                    onClick={() => void selectGroup(group.id)}
                    className={`group flex w-full flex-col gap-1 rounded-md px-2.5 py-2 text-left transition-colors ${
                      active
                        ? 'bg-accent text-accent-foreground'
                        : 'text-foreground hover:bg-accent/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="truncate text-xs font-medium">{group.title}</span>
                      <span
                        role="button"
                        tabIndex={0}
                        title={t(
                          'settings.taskConsole.workspaceDeleteCollection',
                          'Delete collection'
                        )}
                        onClick={(e) => void handleDeleteGroup(e, group.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            void handleDeleteGroup(e as unknown as React.MouseEvent, group.id)
                          }
                        }}
                        className="opacity-0 transition-opacity hover:text-destructive group-hover:opacity-100"
                      >
                        <Trash2 className="size-3.5" />
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                      <FolderGit2 className="size-3 shrink-0" />
                      <span className="truncate">{repoLabel}</span>
                      <span className="ml-auto rounded bg-muted px-1 py-0.5 text-[10px]">
                        {t('settings.taskConsole.workspaceMasterAgent', 'Master: {{agent}}', {
                          agent: group.masterAgent
                        })}
                      </span>
                    </div>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </div>
      <TaskConsoleResizeHandle
        width={sidebarWidth}
        minWidth={TASK_CONSOLE_SIDEBAR_BOUNDS.minWidth}
        maxWidth={TASK_CONSOLE_SIDEBAR_BOUNDS.maxWidth}
        minSiblingWidth={540}
        ariaLabel={t('settings.taskConsole.layout.resizeCollections', 'Resize collections sidebar')}
        title={t(
          'settings.taskConsole.layout.resizeHint',
          'Drag to resize (double-click to reset)'
        )}
        dataTestId="task-console-sidebar-resize-handle"
        onChange={setSidebarWidth}
        onReset={resetSidebarWidth}
      />
    </aside>
  )
}
