import { useState } from 'react'
import { ArrowUpRight, ChevronDown, ChevronUp, Eye, Forward } from 'lucide-react'
import type {
  TaskConsoleAgentProfile,
  TaskConsoleTask,
  TaskConsoleTaskStatus
} from '../../../../shared/task-console/task-console-types'
import { TaskConsoleAgentAvatar } from './TaskConsoleAgentAvatar'

const STATUS_BADGE: Record<TaskConsoleTaskStatus, { label: string; className: string }> = {
  pending: { label: '排队中', className: 'bg-muted text-muted-foreground' },
  running: { label: '执行中', className: 'bg-primary/15 text-primary' },
  waiting_input: { label: '待确认', className: 'bg-chat-warning/15 text-chat-warning' },
  completed: { label: '已完成', className: 'bg-chat-diff-added/15 text-chat-diff-added' },
  error: { label: '错误', className: 'bg-destructive/15 text-destructive' }
}

export function TaskConsoleTaskList({
  tasks,
  profiles,
  onPreview,
  onReference,
  onJump
}: {
  tasks: readonly TaskConsoleTask[]
  profiles: readonly TaskConsoleAgentProfile[]
  onPreview: (taskId: string) => void
  onReference: (alias: string) => void
  onJump: (task: TaskConsoleTask) => void
}): React.JSX.Element | null {
  const [expandedTaskIds, setExpandedTaskIds] = useState<Record<string, boolean>>({})

  if (tasks.length === 0) {
    return null
  }

  const toggleExpand = (taskId: string): void => {
    setExpandedTaskIds((prev) => ({ ...prev, [taskId]: !prev[taskId] }))
  }

  return (
    <aside
      data-testid="task-console-task-list"
      className="scrollbar-sleek flex h-full min-h-0 w-80 shrink-0 flex-col gap-2 overflow-y-auto border-r border-border bg-muted/20 p-2.5"
    >
      {tasks.map((task) => {
        const profile = profiles.find((p) => p.id === task.profileId)
        const badge = STATUS_BADGE[task.status]
        const expanded = expandedTaskIds[task.id] === true
        return (
          <div
            key={task.id}
            data-testid={`task-console-task-card-${task.alias}`}
            className="flex shrink-0 flex-col gap-1 rounded-lg border border-border bg-background p-2.5 text-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <div className="flex min-w-0 items-center gap-1.5">
                {profile ? (
                  <TaskConsoleAgentAvatar avatar={profile.avatar} className="size-5 shrink-0" />
                ) : null}
                <span className="truncate font-mono font-semibold text-primary">@{task.alias}</span>
                <span
                  className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium ${badge.className}`}
                >
                  {badge.label}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  data-testid={`task-console-preview-btn-${task.alias}`}
                  type="button"
                  title="在右侧侧边栏预览完整结论"
                  onClick={() => onPreview(task.id)}
                  className="flex items-center gap-0.5 rounded border border-border px-1.5 py-0.5 text-[11px] text-foreground hover:bg-accent"
                >
                  <Eye className="size-3" />
                  <span>预览</span>
                </button>
                <button
                  data-testid={`task-console-ref-btn-${task.alias}`}
                  type="button"
                  title="引用给其他智能体评审或继续执行"
                  onClick={() => onReference(task.alias)}
                  className="flex items-center gap-0.5 rounded border border-border px-1.5 py-0.5 text-[11px] text-foreground hover:bg-accent"
                >
                  <Forward className="size-3" />
                  <span>引用</span>
                </button>
                <button
                  data-testid={`task-console-jump-${task.alias}`}
                  type="button"
                  onClick={() => onJump(task)}
                  className="flex items-center gap-0.5 rounded border border-border px-1.5 py-0.5 text-[11px] text-foreground hover:bg-accent"
                >
                  <span>跳转</span>
                  <ArrowUpRight className="size-3" />
                </button>
              </div>
            </div>
            <p className="line-clamp-2 text-muted-foreground">{task.prompt || task.title}</p>
            {task.branchName ? (
              <span className="truncate font-mono text-[10px] text-muted-foreground/80">
                分支: {task.branchName}
              </span>
            ) : null}
            {task.lastSummary || task.errorMessage ? (
              <div className="mt-0.5 border-t border-border/60 pt-1">
                <button
                  type="button"
                  onClick={() => toggleExpand(task.id)}
                  className="flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground"
                >
                  {expanded ? <ChevronUp className="size-3" /> : <ChevronDown className="size-3" />}
                  <span>{task.errorMessage ? '查看错误' : '查看回复摘要'}</span>
                </button>
                {expanded ? (
                  <p className="mt-1 whitespace-pre-wrap text-[11px] text-foreground">
                    {task.errorMessage ?? task.lastSummary}
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>
        )
      })}
    </aside>
  )
}
