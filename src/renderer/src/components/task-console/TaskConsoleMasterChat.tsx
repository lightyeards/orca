import React, { useMemo, useRef, useState } from 'react'
import { GitMerge } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import type {
  TaskConsoleAttachment,
  TaskConsoleGroupDetail
} from '../../../../shared/task-console/task-console-types'
import { triggerGroupWorktreeMerge } from './task-console-dispatcher'
import { TaskConsoleComposer } from './TaskConsoleComposer'
import { TaskConsoleMasterFeed } from './TaskConsoleMasterFeed'
import { TaskConsolePreviewDrawer } from './TaskConsolePreviewDrawer'
import { TaskConsolePromptOverlay } from './TaskConsolePromptOverlay'
import { TaskConsoleSessionObserver } from './TaskConsoleSessionObserver'
import { TaskConsoleTaskList } from './TaskConsoleTaskList'
import type { TaskConsoleMasterActivity } from './task-console-master-replies'
import { useTaskConsoleStore } from './task-console-store'

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ''))
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read image file'))
    reader.readAsDataURL(file)
  })
}

export function TaskConsoleMasterChat({
  detail,
  visible
}: {
  detail: TaskConsoleGroupDetail
  visible: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const openAndFocusTaskTab = useTaskConsoleStore((s) => s.openAndFocusTaskTab)
  const profiles = useTaskConsoleStore((s) => s.profiles)
  const previewTaskId = useTaskConsoleStore((s) => s.previewTaskId)
  const openTaskPreview = useTaskConsoleStore((s) => s.openTaskPreview)
  const closeTaskPreview = useTaskConsoleStore((s) => s.closeTaskPreview)
  const [input, setInput] = useState('')
  const [attachments, setAttachments] = useState<TaskConsoleAttachment[]>([])
  const [merging, setMerging] = useState(false)
  const [useIntegrationBranch, setUseIntegrationBranch] = useState(true)
  const [masterActivity, setMasterActivity] = useState<TaskConsoleMasterActivity | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)

  const { group, tasks, messages } = detail
  const activity = masterActivity?.sessionId === group.masterSessionId ? masterActivity : null
  const timeline = useMemo(() => {
    const saved = new Set(messages.map(({ id }) => id))
    const pending = activity?.replies.filter(({ id }) => !saved.has(id)) ?? []
    return [...messages, ...pending].sort((left, right) => left.createdAt - right.createdAt)
  }, [activity, messages])
  const working = activity?.working === true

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

  const handleDrop = (e: React.DragEvent<HTMLDivElement>): void => {
    if (e.dataTransfer.files?.length) {
      e.preventDefault()
      void persistImageFiles(e.dataTransfer.files)
    }
  }

  const handleMerge = async (): Promise<void> => {
    if (merging) {
      return
    }
    setMerging(true)
    await triggerGroupWorktreeMerge({ groupId: group.id, useIntegrationBranch }).finally(() =>
      setMerging(false)
    )
  }

  const completedCount = tasks.filter(
    (t) => t.taskKind !== 'reference' && t.status === 'completed'
  ).length
  const mergeableCount = tasks.filter((t) => t.taskKind !== 'reference').length
  const previewTask = previewTaskId ? (tasks.find((t) => t.id === previewTaskId) ?? null) : null

  const insertReferenceInComposer = (alias: string): void => {
    setInput((prev) => (prev.trim() ? `${prev} @${alias} ` : `@ 参考 @${alias}：`))
    textareaRef.current?.focus()
  }

  return (
    <div
      data-testid="task-console-master-panel"
      onDragOver={(e) => e.preventDefault()}
      onDrop={handleDrop}
      className="flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-background"
    >
      {/* Header bar with group metadata & one-click worktree merge */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2.5">
        <div>
          <h2 className="text-sm font-semibold text-foreground">{group.title}</h2>
          <p className="text-[11px] text-muted-foreground">
            {t('settings.taskConsole.groupForm.boundProject', 'Project {{path}}', {
              path: group.repoPath
            })}
            {group.baseBranch
              ? ` · ${t('settings.taskConsole.groupForm.base', 'Base {{ref}}', {
                  ref: group.baseBranch
                })}`
              : ''}
            {' · '}
            {t('settings.taskConsole.groupForm.master', 'Master {{agent}}', {
              agent: group.masterAgent
            })}
          </p>
        </div>
        {group.baseBranch ? (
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
        ) : null}
      </div>

      {/* Left dispatched task cards + right master conversation + optional preview drawer */}
      <div className="flex min-h-0 flex-1 flex-row overflow-hidden">
        <TaskConsoleTaskList
          key={group.id}
          tasks={tasks}
          profiles={profiles}
          onPreview={openTaskPreview}
          onReference={insertReferenceInComposer}
          onJump={openAndFocusTaskTab}
        />

        <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col">
          {/* Group Chat Message Feed */}
          {group.masterSessionId ? (
            <TaskConsoleSessionObserver
              key={group.masterSessionId}
              groupId={group.id}
              sessionId={group.masterSessionId}
              alias="master"
              showMasterReplyText={visible}
              onMasterActivity={setMasterActivity}
            />
          ) : null}
          <TaskConsoleMasterFeed
            group={group}
            tasks={tasks}
            profiles={profiles}
            messages={timeline}
            visible={visible}
            working={working}
            onPreview={openTaskPreview}
            onJump={openAndFocusTaskTab}
          />
          {/* Mirrored Native Question Card Overlay */}
          <div className="px-4">
            <TaskConsolePromptOverlay groupId={group.id} />
          </div>

          <TaskConsoleComposer
            group={group}
            tasks={tasks}
            input={input}
            setInput={setInput}
            attachments={attachments}
            setAttachments={setAttachments}
            persistImageFiles={persistImageFiles}
            textareaRef={textareaRef}
          />
        </div>

        <TaskConsolePreviewDrawer
          key={previewTask?.id}
          task={previewTask}
          messages={messages}
          onClose={closeTaskPreview}
          onJumpToTab={openAndFocusTaskTab}
          onReferenceInComposer={insertReferenceInComposer}
        />
      </div>
    </div>
  )
}
