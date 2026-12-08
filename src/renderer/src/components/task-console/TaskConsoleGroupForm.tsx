import { useState } from 'react'
import { FolderGit2, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { DEFAULT_CONSOLE_AGENTS } from './task-console-dispatcher'
import { useTaskConsoleStore } from './task-console-store'
import { useTaskConsoleWorkspaces } from './use-task-console-workspaces'

export function TaskConsoleGroupForm({ onClose }: { onClose: () => void }): React.JSX.Element {
  const profiles = useTaskConsoleStore((state) => state.profiles)
  const { options, activeWorktreeId, refreshState, refresh, openComposer } =
    useTaskConsoleWorkspaces(true)
  const [title, setTitle] = useState('')
  const [selectedWorkspaceId, setSelectedWorkspaceId] = useState('')
  const [masterAgent, setMasterAgent] = useState<string>('claude')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const picked = selectedWorkspaceId
    ? options.find((workspace) => workspace.workspaceId === selectedWorkspaceId)
    : (options.find((workspace) => workspace.workspaceId === activeWorktreeId) ?? options[0])

  const create = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault()
    if (!picked || submitting) {
      return
    }
    const api = window.api?.taskConsole
    if (!api) {
      setError('当前窗口无法访问任务总控存储。请在 Orca 桌面端创建集合体。')
      return
    }
    setError(null)
    setSubmitting(true)
    try {
      const state = useTaskConsoleStore.getState()
      const group = await api.createGroup({
        title: title.trim() || `集合任务 ${state.groups.length + 1}`,
        workspaceId: picked.workspaceId,
        repoId: picked.repoId,
        repoPath: picked.repoPath,
        baseBranch: picked.baseBranch,
        masterAgent
      })
      onClose()
      await state.showCreatedGroup(group)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form
      data-testid="task-console-create-group-form"
      onSubmit={(event) => void create(event)}
      className="space-y-2 border-b border-border bg-muted/40 p-3 text-xs"
    >
      <Input
        data-testid="task-console-group-title-input"
        type="text"
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        aria-label="集合任务名称"
        placeholder="集合任务名称"
        className="h-8 text-xs"
        disabled={submitting}
        autoFocus
      />
      <Select
        value={picked?.workspaceId ?? ''}
        onValueChange={setSelectedWorkspaceId}
        disabled={options.length === 0 || submitting}
      >
        <SelectTrigger
          size="sm"
          density="compact"
          data-testid="task-console-workspace-select"
          aria-label="工作区"
          className="w-full min-w-0"
        >
          <SelectValue
            placeholder={
              refreshState === 'checking'
                ? '正在同步工作区…'
                : selectedWorkspaceId && !picked
                  ? '已选工作区不可用'
                  : '没有可选的本地 Git 工作区'
            }
          >
            {picked ? (
              <span className="flex min-w-0 items-center gap-2" title={picked.label}>
                <FolderGit2 className="size-4 shrink-0" />
                <span className="min-w-0 truncate">{picked.label}</span>
              </span>
            ) : undefined}
          </SelectValue>
        </SelectTrigger>
        <SelectContent position="popper" align="start" className="max-w-96">
          <SelectGroup>
            <SelectLabel>本地 Git 工作区</SelectLabel>
            {options.map((option) => (
              <SelectItem key={option.workspaceId} value={option.workspaceId} title={option.label}>
                <FolderGit2 className="size-4" />
                <span className="min-w-0 truncate">{option.label}</span>
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
      <div className="flex flex-wrap items-center justify-between gap-1">
        <Button
          size="xs"
          variant="ghost"
          type="button"
          disabled={submitting}
          onClick={() => openComposer(picked)}
        >
          <Plus className="size-4" />
          新建工作区
        </Button>
        <Button
          size="xs"
          variant="ghost"
          type="button"
          disabled={submitting || refreshState === 'checking'}
          onClick={refresh}
        >
          {refreshState === 'checking' ? '同步中…' : '刷新工作区'}
        </Button>
      </div>
      {refreshState === 'failed' ? (
        <p role="status" className="text-muted-foreground">
          部分工作区未能同步，请刷新后重试。
        </p>
      ) : !options.length && refreshState !== 'checking' ? (
        <p className="text-muted-foreground">
          任务需要有本地分支的 Git 工作区。普通目录、远端和分离 HEAD 暂不支持。
        </p>
      ) : null}
      <Select value={masterAgent} onValueChange={setMasterAgent} disabled={submitting}>
        <SelectTrigger
          size="sm"
          density="compact"
          data-testid="task-console-master-agent-select"
          aria-label="主控模型或预设"
          className="w-full min-w-0"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent position="popper" align="start" className="max-w-96">
          {profiles.length > 0 ? (
            <SelectGroup>
              <SelectLabel>主控预设</SelectLabel>
              {profiles.map((profile) => (
                <SelectItem key={profile.id} value={profile.handle}>
                  @{profile.handle} {profile.defaultModel ? `· ${profile.defaultModel}` : ''}
                </SelectItem>
              ))}
            </SelectGroup>
          ) : null}
          <SelectGroup>
            <SelectLabel>主控 Agent</SelectLabel>
            {DEFAULT_CONSOLE_AGENTS.map((agent) => (
              <SelectItem key={agent} value={agent}>
                {agent}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
      {error ? (
        <p role="alert" className="break-words text-destructive">
          {error}
        </p>
      ) : null}
      <div className="flex justify-end gap-1.5">
        <Button type="button" size="sm" variant="ghost" onClick={onClose} disabled={submitting}>
          取消
        </Button>
        <Button
          data-testid="task-console-create-group-submit"
          type="submit"
          size="sm"
          disabled={!picked || submitting}
        >
          {submitting ? '创建中…' : '创建集合体'}
        </Button>
      </div>
    </form>
  )
}
