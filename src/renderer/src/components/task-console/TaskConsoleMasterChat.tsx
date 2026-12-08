import React, { useMemo, useRef, useState } from 'react'
import {
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Eye,
  Forward,
  GitMerge,
  ImagePlus,
  Send,
  X
} from 'lucide-react'
import { buildTaskConsoleAutocomplete } from '../../../../shared/task-console/task-console-mention-parser'
import type {
  TaskConsoleAttachment,
  TaskConsoleGroupDetail,
  TaskConsoleTask,
  TaskConsoleTaskStatus
} from '../../../../shared/task-console/task-console-types'
import {
  DEFAULT_CONSOLE_AGENTS,
  dispatchTaskConsoleMessage,
  triggerGroupWorktreeMerge
} from './task-console-dispatcher'
import { TaskConsoleAgentAvatar } from './TaskConsoleAgentAvatar'
import { TaskConsolePreviewDrawer } from './TaskConsolePreviewDrawer'
import { TaskConsolePromptOverlay } from './TaskConsolePromptOverlay'
import { useTaskConsoleStore } from './task-console-store'

const STATUS_BADGE: Record<TaskConsoleTaskStatus, { label: string; className: string }> = {
  pending: { label: '排队中', className: 'bg-muted text-muted-foreground' },
  running: {
    label: '执行中',
    className: 'bg-blue-500/15 text-blue-600 dark:text-blue-400'
  },
  waiting_input: {
    label: '待确认',
    className: 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
  },
  completed: {
    label: '已完成',
    className: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
  },
  error: { label: '错误', className: 'bg-rose-500/15 text-rose-600 dark:text-rose-400' }
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ''))
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read image file'))
    reader.readAsDataURL(file)
  })
}

export function TaskConsoleMasterChat({
  detail
}: {
  detail: TaskConsoleGroupDetail
}): React.JSX.Element {
  const openAndFocusTaskTab = useTaskConsoleStore((s) => s.openAndFocusTaskTab)
  const profiles = useTaskConsoleStore((s) => s.profiles)
  const routingMode = useTaskConsoleStore((s) => s.routingMode)
  const setRoutingMode = useTaskConsoleStore((s) => s.setRoutingMode)
  const previewTaskId = useTaskConsoleStore((s) => s.previewTaskId)
  const openTaskPreview = useTaskConsoleStore((s) => s.openTaskPreview)
  const closeTaskPreview = useTaskConsoleStore((s) => s.closeTaskPreview)
  const [input, setInput] = useState('')
  const [attachments, setAttachments] = useState<TaskConsoleAttachment[]>([])
  const [sending, setSending] = useState(false)
  const [merging, setMerging] = useState(false)
  const [useIntegrationBranch, setUseIntegrationBranch] = useState(true)
  const [expandedTaskIds, setExpandedTaskIds] = useState<Record<string, boolean>>({})
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)

  const { group, tasks, messages } = detail

  const mentionMatch = /(?:^|\s)@([a-zA-Z0-9_\-\u4e00-\u9fa5]*)$/.exec(input)
  const autocompleteItems = useMemo(() => {
    if (!mentionMatch) {
      return []
    }
    return buildTaskConsoleAutocomplete(mentionMatch[1], DEFAULT_CONSOLE_AGENTS, tasks, profiles)
  }, [mentionMatch, tasks, profiles])

  const persistImageFiles = async (files: FileList | File[]): Promise<void> => {
    const api = window.api?.taskConsole
    const list = Array.from(files).filter((f) => f.type.startsWith('image/'))
    if (list.length === 0) {
      return
    }
    const saved: TaskConsoleAttachment[] = []
    for (const file of list) {
      const dataUrl = await readFileAsDataUrl(file)
      if (api) {
        const record = await api.saveAttachment({
          groupId: group.id,
          fileName: file.name || `image-${Date.now()}.png`,
          mimeType: file.type || 'image/png',
          base64Data: dataUrl
        })
        saved.push(record)
      } else {
        saved.push({
          id: `att_local_${Date.now()}`,
          fileName: file.name || 'image.png',
          mimeType: file.type || 'image/png',
          localPath: file.name || 'image.png',
          previewDataUrl: dataUrl
        })
      }
    }
    setAttachments((prev) => [...prev, ...saved])
  }

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>): void => {
    const files: File[] = []
    for (const item of Array.from(e.clipboardData.items)) {
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const file = item.getAsFile()
        if (file) {
          files.push(file)
        }
      }
    }
    if (files.length > 0) {
      e.preventDefault()
      void persistImageFiles(files)
    }
  }

  const handleDrop = (e: React.DragEvent<HTMLDivElement>): void => {
    if (e.dataTransfer.files?.length) {
      e.preventDefault()
      void persistImageFiles(e.dataTransfer.files)
    }
  }

  const applyAutocomplete = (mention: string): void => {
    const next = input.replace(/(?:^|\s)@[a-zA-Z0-9_\-\u4e00-\u9fa5]*$/, (whole) =>
      whole.startsWith(' ') ? ` ${mention} ` : `${mention} `
    )
    setInput(next)
    textareaRef.current?.focus()
  }

  const handleSend = async (): Promise<void> => {
    if (sending || (!input.trim() && attachments.length === 0)) {
      return
    }
    setSending(true)
    const textToSend = input
    const filesToSend = attachments
    setInput('')
    setAttachments([])
    try {
      await dispatchTaskConsoleMessage({
        groupId: group.id,
        rawInput: textToSend,
        attachments: filesToSend
      })
    } finally {
      setSending(false)
    }
  }

  const handleMerge = async (): Promise<void> => {
    if (merging) {
      return
    }
    setMerging(true)
    try {
      await triggerGroupWorktreeMerge({
        groupId: group.id,
        useIntegrationBranch
      })
    } finally {
      setMerging(false)
    }
  }

  const toggleExpand = (taskId: string): void => {
    setExpandedTaskIds((prev) => ({ ...prev, [taskId]: !prev[taskId] }))
  }

  const completedCount = tasks.filter((t) => t.taskKind !== 'reference' && t.status === 'completed').length
  const mergeableCount = tasks.filter((t) => t.taskKind !== 'reference').length
  const previewTask = previewTaskId ? tasks.find((t) => t.id === previewTaskId) ?? null : null

  const insertReferenceInComposer = (alias: string): void => {
    setInput((prev) => (prev.trim() ? `${prev} @${alias} ` : `@ 参考 @${alias}：`))
    textareaRef.current?.focus()
  }

  return (
    <div
      data-testid="task-console-master-panel"
      onDragOver={(e) => e.preventDefault()}
      onDrop={handleDrop}
      className="flex h-full min-h-0 flex-1 flex-row overflow-hidden bg-background"
    >
      <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col">
      {/* Header bar with group metadata & one-click worktree merge */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2.5">
        <div>
          <h2 className="text-sm font-semibold text-foreground">{group.title}</h2>
          <p className="text-[11px] text-muted-foreground">
            绑定工作区：{group.repoPath || '默认工作区'} · 基准分支：{group.baseBranch} · 主控模型：
            {group.masterAgent}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <input
              type="checkbox"
              checked={useIntegrationBranch}
              onChange={(e) => setUseIntegrationBranch(e.target.checked)}
              className="rounded border-border"
            />
            <span>新建集成分支合并</span>
          </label>
          <button
            data-testid="task-console-merge-btn"
            type="button"
            disabled={merging || tasks.length === 0}
            onClick={() => void handleMerge()}
            className="flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:opacity-90 disabled:opacity-40"
          >
            <GitMerge className="size-3.5" />
            <span>
              {merging
                ? '正在发起合并...'
                : `合并本组 Worktree (${completedCount}/${mergeableCount})`}
            </span>
          </button>
        </div>
      </div>

      {/* Active Tasks Summary Strip */}
      {tasks.length > 0 ? (
        <div className="border-b border-border bg-muted/20 px-4 py-2">
          <div className="flex flex-wrap gap-2">
            {tasks.map((task: TaskConsoleTask) => {
              const profile = profiles.find((p) => p.id === task.profileId)
              const badge = STATUS_BADGE[task.status]
              const expanded = expandedTaskIds[task.id] === true
              return (
                <div
                  key={task.id}
                  data-testid={`task-console-task-card-${task.alias}`}
                  className="flex min-w-56 flex-1 flex-col gap-1 rounded-lg border border-border bg-background p-2.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 truncate">
                      {profile ? (
                        <TaskConsoleAgentAvatar avatar={profile.avatar} className="size-5" />
                      ) : null}
                      <span className="font-mono font-semibold text-primary">@{task.alias}</span>
                      <span className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${badge.className}`}>
                        {badge.label}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        data-testid={`task-console-preview-btn-${task.alias}`}
                        type="button"
                        title="在右侧侧边栏预览完整结论"
                        onClick={() => openTaskPreview(task.id)}
                        className="flex items-center gap-0.5 rounded border border-border px-1.5 py-0.5 text-[11px] text-foreground hover:bg-accent"
                      >
                        <Eye className="size-3" />
                        <span>预览</span>
                      </button>
                      <button
                        data-testid={`task-console-ref-btn-${task.alias}`}
                        type="button"
                        title="引用给其他智能体评审或继续执行"
                        onClick={() => insertReferenceInComposer(task.alias)}
                        className="flex items-center gap-0.5 rounded border border-border px-1.5 py-0.5 text-[11px] text-foreground hover:bg-accent"
                      >
                        <Forward className="size-3" />
                        <span>引用</span>
                      </button>
                      <button
                        data-testid={`task-console-jump-${task.alias}`}
                        type="button"
                        onClick={() => openAndFocusTaskTab(task)}
                        className="flex items-center gap-0.5 rounded border border-border px-1.5 py-0.5 text-[11px] text-foreground hover:bg-accent"
                      >
                        <span>跳转</span>
                        <ArrowUpRight className="size-3" />
                      </button>
                    </div>
                  </div>
                  <p className="truncate text-muted-foreground">{task.prompt || task.title}</p>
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
                        {expanded ? (
                          <ChevronUp className="size-3" />
                        ) : (
                          <ChevronDown className="size-3" />
                        )}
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
          </div>
        </div>
      ) : null}

      {/* Group Chat Message Feed */}
      <div className="flex-1 overflow-y-auto px-4 py-4">
        {messages.length === 0 ? (
          <div className="mx-auto mt-10 max-w-lg rounded-xl border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
            <p className="font-medium text-foreground">群聊式多 Agent 任务总控台已就绪</p>
            <p className="mt-2">
              • 输入 <code className="rounded bg-muted px-1">@claude 任务描述</code> 自动切独立
              worktree 并新建 <code className="rounded bg-muted px-1">claude0001</code> 标签页
            </p>
            <p className="mt-1">
              • 输入 <code className="rounded bg-muted px-1">@claude0001 补充要求</code>{' '}
              向已有任务追加引导（支持直接粘贴/拖拽图片）
            </p>
            <p className="mt-1">• 不带 @ 直接发送内容，将默认发给主控模型（{group.masterAgent}）</p>
          </div>
        ) : (
          <div className="mx-auto flex max-w-3xl flex-col gap-3">
            {messages.map((msg) => {
              const isUser = msg.senderKind === 'user'
              const linkedTask = msg.taskId ? tasks.find((t) => t.id === msg.taskId) : undefined
              const senderProfile =
                msg.senderKind === 'master'
                  ? profiles.find((p) => p.handle === group.masterAgent)
                  : msg.senderKind === 'agent'
                    ? profiles.find((p) => p.id === linkedTask?.profileId)
                    : undefined
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col gap-1 ${isUser ? 'items-end' : 'items-start'}`}
                >
                  <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                    {senderProfile ? (
                      <TaskConsoleAgentAvatar avatar={senderProfile.avatar} className="size-4" />
                    ) : null}
                    <span>
                      {isUser
                        ? msg.targetAlias === 'master'
                          ? `你 → 主控 (${group.masterAgent})`
                          : `你 → @${msg.targetAlias ?? 'master'}`
                        : msg.senderAlias}
                    </span>
                    {linkedTask ? (
                      <button
                        type="button"
                        onClick={() => openAndFocusTaskTab(linkedTask)}
                        className="inline-flex items-center gap-0.5 text-primary hover:underline"
                      >
                        跳转 {linkedTask.alias}
                        <ArrowUpRight className="size-3" />
                      </button>
                    ) : null}
                  </div>
                  <div
                    className={`max-w-[85%] rounded-xl px-3.5 py-2.5 text-xs whitespace-pre-wrap ${
                      isUser
                        ? 'bg-primary text-primary-foreground'
                        : msg.senderKind === 'system'
                          ? 'border border-border bg-muted/60 text-muted-foreground'
                          : 'border border-border bg-card text-foreground'
                    }`}
                  >
                    {msg.content}
                    {msg.attachments.length > 0 ? (
                      <div className="mt-2 flex flex-wrap gap-2">
                        {msg.attachments.map((att) => (
                          <div
                            key={att.id}
                            className="overflow-hidden rounded-md border border-border/50 bg-background/20"
                          >
                            {att.previewDataUrl ? (
                              <img
                                src={att.previewDataUrl}
                                alt={att.fileName}
                                className="max-h-36 max-w-48 object-contain"
                              />
                            ) : (
                              <div className="px-2 py-1 text-[11px]">{att.fileName}</div>
                            )}
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Mirrored Native Question Card Overlay */}
      <div className="px-4">
        <TaskConsolePromptOverlay groupId={group.id} />
      </div>

      {/* Composer with @ autocomplete and multimodal image upload/paste */}
      <div className="relative border-t border-border bg-background px-4 py-3">
        {autocompleteItems.length > 0 ? (
          <div
            data-testid="task-console-autocomplete"
            className="absolute right-4 bottom-full left-4 z-20 mx-auto mb-1 max-w-3xl overflow-hidden rounded-lg border border-border bg-popover shadow-lg"
          >
            {autocompleteItems.map((item) => {
              const existingTask =
                item.kind === 'followup'
                  ? tasks.find((task) => item.mention === `@${task.alias}`)
                  : undefined
              const profile =
                item.kind === 'followup'
                  ? profiles.find((entry) => entry.id === existingTask?.profileId)
                  : item.kind === 'spawn'
                    ? profiles.find((entry) => entry.handle === item.agent)
                    : undefined
              return (
                <button
                  key={item.mention}
                  type="button"
                  onClick={() => applyAutocomplete(item.mention)}
                  className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs hover:bg-accent"
                >
                  <span className="flex min-w-0 items-center gap-1.5 font-mono font-semibold text-primary">
                    {item.kind !== 'route' ? (
                      <TaskConsoleAgentAvatar avatar={profile?.avatar} className="size-5" />
                    ) : null}
                    <span className="truncate">{item.label}</span>
                  </span>
                  <span className="truncate text-muted-foreground">{item.description}</span>
                </button>
              )
            })}
          </div>
        ) : null}

        <div className="mx-auto max-w-3xl rounded-xl border border-border bg-card p-2 shadow-xs">
          {attachments.length > 0 ? (
            <div className="mb-2 flex flex-wrap gap-2 px-1">
              {attachments.map((att) => (
                <div
                  key={att.id}
                  className="relative overflow-hidden rounded-md border border-border bg-muted"
                >
                  {att.previewDataUrl ? (
                    <img
                      src={att.previewDataUrl}
                      alt={att.fileName}
                      className="h-14 w-14 object-cover"
                    />
                  ) : (
                    <span className="px-2 py-1 text-[10px]">{att.fileName}</span>
                  )}
                  <button
                    type="button"
                    onClick={() => setAttachments((prev) => prev.filter((a) => a.id !== att.id))}
                    className="absolute top-0.5 right-0.5 rounded-full bg-background/80 p-0.5 text-foreground hover:bg-destructive hover:text-destructive-foreground"
                  >
                    <X className="size-3" />
                  </button>
                </div>
              ))}
            </div>
          ) : null}

          <textarea
            ref={textareaRef}
            data-testid="task-console-composer-input"
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onPaste={handlePaste}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                void handleSend()
              }
            }}
            placeholder="@claude 新建任务 / @claude0001 追加引导 / 不带@发给主控模型（支持粘贴或拖拽图片）"
            className="w-full resize-none bg-transparent px-2 py-1 text-xs text-foreground outline-none placeholder:text-muted-foreground"
          />

          <div className="mt-1 flex items-center justify-between px-1">
            <div className="flex items-center gap-1">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => {
                  if (e.target.files) {
                    void persistImageFiles(e.target.files)
                    e.target.value = ''
                  }
                }}
              />
              <button
                data-testid="task-console-upload-image-btn"
                type="button"
                title="添加图片（也支持 Ctrl+V 粘贴或拖拽）"
                onClick={() => fileInputRef.current?.click()}
                className="flex items-center gap-1 rounded-md px-2 py-1 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                <ImagePlus className="size-4" />
                <span>图片</span>
              </button>

              {/* 3-state mutually exclusive default routing mode switch */}
              <div
                data-testid="task-console-routing-mode-switch"
                className="ml-2 inline-flex items-center rounded-md border border-border bg-muted/40 p-0.5 text-[11px]"
              >
                {(
                  [
                    { id: 'master', label: '主控聊天' },
                    { id: 'suggest', label: '智能建议' },
                    { id: 'auto', label: '全自动路由' }
                  ] as const
                ).map((mode) => (
                  <button
                    key={mode.id}
                    data-testid={`routing-mode-${mode.id}`}
                    type="button"
                    onClick={() => setRoutingMode(mode.id)}
                    className={`rounded px-2 py-0.5 transition-colors ${
                      routingMode === mode.id
                        ? 'bg-background font-medium text-foreground shadow-xs'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            </div>

            <button
              data-testid="task-console-send-btn"
              type="button"
              disabled={sending || (!input.trim() && attachments.length === 0)}
              onClick={() => void handleSend()}
              className="flex items-center gap-1 rounded-md bg-primary px-3 py-1 text-xs font-medium text-primary-foreground hover:opacity-90 disabled:opacity-40"
            >
              <Send className="size-3.5" />
              <span>{sending ? '派发中...' : '发送'}</span>
            </button>
          </div>
        </div>
      </div>
      </div>

      <TaskConsolePreviewDrawer
        task={previewTask}
        messages={messages}
        onClose={closeTaskPreview}
        onJumpToTab={openAndFocusTaskTab}
        onReferenceInComposer={insertReferenceInComposer}
      />
    </div>
  )
}
