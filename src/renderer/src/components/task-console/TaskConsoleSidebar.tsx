import { useTranslate } from '@/i18n/use-translate'
import React, { useState } from 'react'
import { Bot, FolderGit2, Plus, Search, Trash2 } from 'lucide-react'
import { openAgentSettingsAction } from '@/components/settings/navigation/open-agent-settings'
import { useTaskConsoleStore } from './task-console-store'
import { TaskConsoleGroupForm } from './TaskConsoleGroupForm'

export function TaskConsoleSidebar(): React.JSX.Element {
  const t = useTranslate()
  const profiles = useTaskConsoleStore((s) => s.profiles)
  const groups = useTaskConsoleStore((s) => s.groups)
  const searchQuery = useTaskConsoleStore((s) => s.searchQuery)
  const activeGroupId = useTaskConsoleStore((s) => s.activeGroupId)
  const setSearchQuery = useTaskConsoleStore((s) => s.setSearchQuery)
  const selectGroup = useTaskConsoleStore((s) => s.selectGroup)
  const loadGroups = useTaskConsoleStore((s) => s.loadGroups)
  const profileSettings = openAgentSettingsAction({ kind: 'local' })
  const [creating, setCreating] = useState(false)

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
      className="flex h-full w-64 shrink-0 flex-col border-r border-border bg-sidebar"
    >
      <div className="flex items-center gap-2 border-b border-border px-3 py-2.5">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            data-testid="task-console-search-input"
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('settings.taskConsole.workspaceSearch', 'Search collections or IDs…')}
            className="w-full rounded-md border border-border bg-background py-1.5 pr-2.5 pl-8 text-xs text-foreground outline-none focus:border-primary"
          />
        </div>
        <button
          data-testid="task-console-create-group-btn"
          type="button"
          title={t('settings.taskConsole.workspaceNewCollection', 'Create a task collection')}
          onClick={() => setCreating((v) => !v)}
          className="flex size-7 items-center justify-center rounded-md border border-border bg-background text-foreground hover:bg-accent"
        >
          <Plus className="size-4" />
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
              const active = group.id === activeGroupId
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
    </aside>
  )
}
