import React, { useMemo, useState } from 'react'
import { Bot, FolderGit2, Plus, Search, Trash2 } from 'lucide-react'
import { useAppStore } from '@/store/index'
import { DEFAULT_CONSOLE_AGENTS } from './task-console-dispatcher'
import { TaskConsoleProfileModal } from './TaskConsoleProfileModal'
import { useTaskConsoleStore } from './task-console-store'

type WorkspaceOption = {
  workspaceId: string
  repoId: string
  repoPath: string
  baseBranch: string
  label: string
}

export function TaskConsoleSidebar(): React.JSX.Element {
  const profiles = useTaskConsoleStore((s) => s.profiles)
  const groups = useTaskConsoleStore((s) => s.groups)
  const searchQuery = useTaskConsoleStore((s) => s.searchQuery)
  const activeGroupId = useTaskConsoleStore((s) => s.activeGroupId)
  const setSearchQuery = useTaskConsoleStore((s) => s.setSearchQuery)
  const selectGroup = useTaskConsoleStore((s) => s.selectGroup)
  const loadGroups = useTaskConsoleStore((s) => s.loadGroups)

  const repos = useAppStore((s) => s.repos)
  const [creating, setCreating] = useState(false)
  const [profileModalOpen, setProfileModalOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [selectedRepoId, setSelectedRepoId] = useState('')
  const [masterAgent, setMasterAgent] = useState<string>('claude')

  const workspaceOptions = useMemo<WorkspaceOption[]>(() => {
    const list = Array.isArray(repos) ? repos : []
    return list.map((repo) => ({
      workspaceId: `${repo.id}::${repo.path}`,
      repoId: repo.id,
      repoPath: repo.path,
      baseBranch: 'main',
      label: repo.displayName || repo.path.split(/[\\/]/).pop() || repo.path
    }))
  }, [repos])

  const handleCreateGroup = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    const api = window.api?.taskConsole
    if (!api) {
      return
    }
    const picked =
      workspaceOptions.find((w) => w.repoId === selectedRepoId) ?? workspaceOptions[0] ?? null
    const group = await api.createGroup({
      title: title.trim() || `集合任务 ${groups.length + 1}`,
      workspaceId: picked?.workspaceId ?? 'local-default',
      repoId: picked?.repoId ?? 'local-default',
      repoPath: picked?.repoPath ?? '',
      baseBranch: picked?.baseBranch ?? 'main',
      masterAgent
    })
    setTitle('')
    setCreating(false)
    await loadGroups()
    await selectGroup(group.id)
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
            placeholder="搜索任务集合或编号..."
            className="w-full rounded-md border border-border bg-background py-1.5 pr-2.5 pl-8 text-xs text-foreground outline-none focus:border-primary"
          />
        </div>
        <button
          data-testid="task-console-create-group-btn"
          type="button"
          title="新建任务集合体"
          onClick={() => setCreating((v) => !v)}
          className="flex size-7 items-center justify-center rounded-md border border-border bg-background text-foreground hover:bg-accent"
        >
          <Plus className="size-4" />
        </button>
      </div>

      {/* Bot-style Custom Agent Profiles bar */}
      <div className="flex items-center justify-between border-b border-border px-3 py-2 text-xs">
        <span className="text-[11px] font-medium text-muted-foreground">
          自定义智能体 ({profiles.length})
        </span>
        <button
          data-testid="task-console-open-profiles-btn"
          type="button"
          onClick={() => setProfileModalOpen(true)}
          className="flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1 text-[11px] font-medium text-foreground hover:bg-accent"
        >
          <Bot className="size-3.5 text-primary" />
          <span>新建 / 管理</span>
        </button>
      </div>

      {creating ? (
        <form
          data-testid="task-console-create-group-form"
          onSubmit={(e) => void handleCreateGroup(e)}
          className="space-y-2 border-b border-border bg-muted/40 p-3 text-xs"
        >
          <input
            data-testid="task-console-group-title-input"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="集合任务名称（如：第一次集合任务）"
            className="w-full rounded border border-border bg-background px-2 py-1 text-xs outline-none focus:border-primary"
            autoFocus
          />
          <select
            data-testid="task-console-workspace-select"
            value={selectedRepoId || workspaceOptions[0]?.repoId || ''}
            onChange={(e) => setSelectedRepoId(e.target.value)}
            className="w-full rounded border border-border bg-background px-2 py-1 text-xs outline-none"
          >
            {workspaceOptions.length === 0 ? (
              <option value="">当前默认工作区</option>
            ) : (
              workspaceOptions.map((opt) => (
                <option key={opt.repoId} value={opt.repoId}>
                  工作区：{opt.label}
                </option>
              ))
            )}
          </select>
          <select
            data-testid="task-console-master-agent-select"
            value={masterAgent}
            onChange={(e) => setMasterAgent(e.target.value)}
            className="w-full rounded border border-border bg-background px-2 py-1 text-xs outline-none"
          >
            {profiles.map((p) => (
              <option key={p.id} value={p.handle}>
                主控预设：{p.avatar} @{p.handle} ({p.defaultModel})
              </option>
            ))}
            {DEFAULT_CONSOLE_AGENTS.map((agent) => (
              <option key={agent} value={agent}>
                主控模型：{agent}
              </option>
            ))}
          </select>
          <div className="flex justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setCreating(false)}
              className="rounded px-2 py-1 text-muted-foreground hover:bg-accent"
            >
              取消
            </button>
            <button
              data-testid="task-console-create-group-submit"
              type="submit"
              className="rounded bg-primary px-2.5 py-1 text-primary-foreground hover:opacity-90"
            >
              创建
            </button>
          </div>
        </form>
      ) : null}

      <div className="flex-1 overflow-y-auto p-2">
        {groups.length === 0 ? (
          <div className="px-2 py-6 text-center text-xs text-muted-foreground">
            暂无任务集合体，点击右上角「+」新建
          </div>
        ) : (
          <ul className="space-y-1">
            {groups.map((group) => {
              const active = group.id === activeGroupId
              const repoLabel = group.repoPath
                ? group.repoPath.split(/[\\/]/).pop()
                : '默认工作区'
              return (
                <li key={group.id}>
                  <button
                    data-testid={`task-console-group-item-${group.id}`}
                    type="button"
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
                        title="删除集合体"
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
                        主控:{group.masterAgent}
                      </span>
                    </div>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      <TaskConsoleProfileModal
        open={profileModalOpen}
        onClose={() => setProfileModalOpen(false)}
      />
    </aside>
  )
}
