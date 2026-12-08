import React from 'react'
import { ArrowUpRight, Forward, GitBranch, X } from 'lucide-react'
import type {
  TaskConsoleMessage,
  TaskConsoleTask
} from '../../../../shared/task-console/task-console-types'

import { TaskConsoleAgentAvatar } from './TaskConsoleAgentAvatar'
import { useTaskConsoleStore } from './task-console-store'

/**
 * Right-side sliding preview drawer inside the Master Console.
 * Lets users read a task's full plan, review findings, or final conclusion
 * without leaving the Master Console composer.
 */
export function TaskConsolePreviewDrawer({
  task,
  messages,
  onClose,
  onJumpToTab,
  onReferenceInComposer
}: {
  task: TaskConsoleTask | null
  messages: readonly TaskConsoleMessage[]
  onClose: () => void
  onJumpToTab: (task: TaskConsoleTask) => void
  onReferenceInComposer: (alias: string) => void
}): React.JSX.Element | null {
  const profile = useTaskConsoleStore((s) => s.profiles.find((p) => p.id === task?.profileId))
  if (!task) {
    return null
  }

  const relatedMessages = messages.filter(
    (m) => m.taskId === task.id || m.senderAlias === task.alias || m.targetAlias === task.alias
  )

  return (
    <aside
      data-testid={`task-console-preview-drawer-${task.alias}`}
      className="flex h-full w-96 shrink-0 flex-col border-l border-border bg-card shadow-xl"
    >
      <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-2.5">
        <div className="flex items-center gap-2 truncate">
          <TaskConsoleAgentAvatar avatar={profile?.avatar} />
          <span className="font-mono text-xs font-semibold text-primary">@{task.alias}</span>
          <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
            {task.taskKind === 'reference' ? '只读核验/评审' : '独立 Worktree'}
          </span>
        </div>
        <button
          data-testid="task-console-preview-close"
          type="button"
          onClick={onClose}
          className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          <X className="size-4" />
        </button>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-4 text-xs">
        <div className="space-y-1 rounded-lg border border-border bg-muted/30 p-2.5">
          <div className="font-medium text-foreground">原始任务</div>
          <p className="whitespace-pre-wrap text-muted-foreground">{task.prompt || task.title}</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[10px] text-muted-foreground">
            <span>模型：{task.model || task.agent}</span>
            {task.branchName ? (
              <span className="inline-flex items-center gap-0.5 font-mono">
                <GitBranch className="size-3" />
                {task.branchName}
              </span>
            ) : (
              <span>未创建独立分支（不参与合并）</span>
            )}
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="font-medium text-foreground">最新结论 / 评审详情</div>
          <div className="rounded-lg border border-border bg-background p-3 whitespace-pre-wrap text-foreground">
            {task.errorMessage
              ? `错误：${task.errorMessage}`
              : task.lastSummary || '暂无汇总结论，可点击下方「跳转 Tab」查看实时输出流。'}
          </div>
        </div>

        {relatedMessages.length > 0 ? (
          <div className="space-y-1.5">
            <div className="font-medium text-foreground">
              相关群聊记录 ({relatedMessages.length})
            </div>
            <div className="space-y-2">
              {relatedMessages.map((msg) => (
                <div
                  key={msg.id}
                  className="rounded-md border border-border/70 bg-muted/20 p-2 text-[11px]"
                >
                  <div className="mb-0.5 text-[10px] text-muted-foreground">
                    {msg.senderAlias} → {msg.targetAlias ?? 'all'}
                  </div>
                  <div className="whitespace-pre-wrap text-foreground">{msg.content}</div>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-border px-4 py-2.5 text-xs">
        <button
          data-testid={`task-console-preview-ref-${task.alias}`}
          type="button"
          onClick={() => onReferenceInComposer(task.alias)}
          className="flex flex-1 items-center justify-center gap-1 rounded-md border border-border bg-background px-2.5 py-1.5 font-medium text-foreground hover:bg-accent"
        >
          <Forward className="size-3.5" />
          <span>引用给其他 Agent</span>
        </button>
        <button
          data-testid={`task-console-preview-jump-${task.alias}`}
          type="button"
          onClick={() => onJumpToTab(task)}
          className="flex items-center gap-1 rounded-md bg-primary px-3 py-1.5 font-medium text-primary-foreground hover:opacity-90"
        >
          <span>跳转 Tab</span>
          <ArrowUpRight className="size-3.5" />
        </button>
      </div>
    </aside>
  )
}
