import React, { useEffect, useMemo, useRef, useState, type SetStateAction } from 'react'
import { ClipboardList } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import type {
  TaskConsoleAttachment,
  TaskConsoleGroupDetail
} from '../../../../shared/task-console/task-console-types'
import { TaskConsoleComposer } from './TaskConsoleComposer'
import { TaskConsoleFlagshipPanel } from './TaskConsoleFlagshipPanel'
import { TaskConsoleMasterModelPicker } from './TaskConsoleMasterModelPicker'
import { TaskConsolePlanDialog } from './TaskConsolePlanDialog'
import { discussTaskConsoleSuggestion } from './task-console-suggestions'
import { updateTaskConsolePlans } from './task-console-plan-persistence'
import { useTaskConsolePlans } from './use-task-console-plans'
import {
  isTaskConsoleSuggestionRecord,
  taskConsoleSuggestionCards
} from './task-console-suggestion-records'
import { generateTaskConsolePlan } from './task-console-plan-model'
import { TaskConsoleMasterFeed } from './TaskConsoleMasterFeed'
import { TaskConsoleMergeDialog } from './TaskConsoleMergeDialog'
import { TaskConsolePreviewDrawer } from './TaskConsolePreviewDrawer'
import { TaskConsolePromptOverlay } from './TaskConsolePromptOverlay'
import { TaskConsoleSessionObserver } from './TaskConsoleSessionObserver'
import { TaskConsoleTaskList } from './TaskConsoleTaskList'
import type { TaskConsoleMasterActivity } from './task-console-master-replies'
import { useTaskConsoleStore } from './task-console-store'
import { useTaskConsoleTokenUsage } from './use-task-console-token-usage'
import {
  appendDiscussionTaskDraft,
  type DiscussionTaskDraft,
  type DiscussionTaskReference
} from './task-console-discussion-handoff'

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ''))
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read image file'))
    reader.readAsDataURL(file)
  })
}

type SuggestionDraft = { input: string; attachments: TaskConsoleAttachment[] }
const EMPTY_SUGGESTION_DRAFT: SuggestionDraft = { input: '', attachments: [] }

export function TaskConsoleMasterChat({
  detail,
  visible,
  incomingDiscussionDraft,
  onDiscussionDraftConsumed,
  onReferenceToDiscussion,
  legacyFlagshipEnabled = true
}: {
  detail: TaskConsoleGroupDetail
  visible: boolean
  incomingDiscussionDraft?: DiscussionTaskDraft | null
  onDiscussionDraftConsumed?: (id: string) => void
  onReferenceToDiscussion?: (reference: DiscussionTaskReference) => void
  legacyFlagshipEnabled?: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const openAndFocusTaskTab = useTaskConsoleStore((s) => s.openAndFocusTaskTab)
  const profiles = useTaskConsoleStore((s) => s.profiles)
  const previewTaskId = useTaskConsoleStore((s) => s.previewTaskId)
  const openTaskPreview = useTaskConsoleStore((s) => s.openTaskPreview)
  const closeTaskPreview = useTaskConsoleStore((s) => s.closeTaskPreview)
  const flagshipProfileId = useTaskConsoleStore((s) => s.routingConfig.flagshipProfileId)
  const [input, setInput] = useState('')
  const [suggestionDrafts, setSuggestionDrafts] = useState<Record<string, SuggestionDraft>>({})
  const [selectedSuggestionId, setSelectedSuggestionId] = useState<string | null>(null)
  const [legacyOpen, setFlagshipOpen] = useState(false)
  const flagshipOpen = legacyFlagshipEnabled && legacyOpen
  const [planOpen, setPlanOpen] = useState(false)
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null)
  const [attachments, setAttachments] = useState<TaskConsoleAttachment[]>([])
  const [masterActivity, setMasterActivity] = useState<TaskConsoleMasterActivity | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)

  const { group, tasks, messages } = detail
  const [consumedDiscussionDraftId, setConsumedDiscussionDraftId] = useState('')
  if (
    visible &&
    incomingDiscussionDraft &&
    incomingDiscussionDraft.groupId === group.id &&
    consumedDiscussionDraftId !== incomingDiscussionDraft.id
  ) {
    setConsumedDiscussionDraftId(incomingDiscussionDraft.id)
    setSelectedSuggestionId(null)
    setFlagshipOpen(false)
    setInput((draft) => appendDiscussionTaskDraft(draft, incomingDiscussionDraft))
  }
  useEffect(() => {
    if (incomingDiscussionDraft && incomingDiscussionDraft.id === consumedDiscussionDraftId) {
      onDiscussionDraftConsumed?.(consumedDiscussionDraftId)
    }
  }, [consumedDiscussionDraftId, incomingDiscussionDraft, onDiscussionDraftConsumed])
  const { plans, updatePlans } = useTaskConsolePlans(group, tasks)
  const onPlan = async (prompt: string, files: TaskConsoleAttachment[]): Promise<void> => {
    const plan = await generateTaskConsolePlan(
      detail,
      prompt || '根据随附图片提出任务清单。',
      files
    )
    updatePlans(await updateTaskConsolePlans(group.id, (current) => [...current, plan]))
    setSelectedPlanId(plan.id)
    setPlanOpen(true)
  }
  useTaskConsoleTokenUsage(group.id, tasks, visible)
  const activity = masterActivity?.sessionId === group.masterSessionId ? masterActivity : null
  const timeline = useMemo(() => {
    const saved = new Set(messages.map(({ id }) => id))
    const pending = activity?.replies.filter(({ id }) => !saved.has(id)) ?? []
    return [...messages, ...pending].sort((left, right) => left.createdAt - right.createdAt)
  }, [activity, messages])
  const selectedSuggestion = useMemo(
    () =>
      selectedSuggestionId
        ? taskConsoleSuggestionCards(messages).get(selectedSuggestionId)
        : undefined,
    [messages, selectedSuggestionId]
  )
  const working = activity?.working === true
  const activeSuggestionId = flagshipOpen ? undefined : selectedSuggestion?.anchorMessageId
  const activeSuggestionDraft = activeSuggestionId
    ? (suggestionDrafts[activeSuggestionId] ?? EMPTY_SUGGESTION_DRAFT)
    : undefined
  const updateSuggestionDraft = (
    id: string,
    update: (draft: SuggestionDraft) => SuggestionDraft
  ): void => {
    setSuggestionDrafts((drafts) => {
      const next = update(drafts[id] ?? EMPTY_SUGGESTION_DRAFT)
      if (next.input || next.attachments.length > 0) {
        return { ...drafts, [id]: next }
      }
      if (!Object.hasOwn(drafts, id)) {
        return drafts
      }
      const kept = { ...drafts }
      delete kept[id]
      return kept
    })
  }
  const setComposerInput = (value: SetStateAction<string>): void => {
    if (activeSuggestionId) {
      updateSuggestionDraft(activeSuggestionId, (draft) => ({
        ...draft,
        input: typeof value === 'function' ? value(draft.input) : value
      }))
    } else {
      setInput(value)
    }
  }
  const setComposerAttachments = (value: SetStateAction<TaskConsoleAttachment[]>): void => {
    if (activeSuggestionId) {
      updateSuggestionDraft(activeSuggestionId, (draft) => ({
        ...draft,
        attachments: typeof value === 'function' ? value(draft.attachments) : value
      }))
    } else {
      setAttachments(value)
    }
  }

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
    setComposerAttachments((prev) => [...prev, ...saved])
  }

  const handleDrop = (e: React.DragEvent<HTMLDivElement>): void => {
    if (e.dataTransfer.files?.length) {
      e.preventDefault()
      void persistImageFiles(e.dataTransfer.files)
    }
  }

  const previewTask = previewTaskId ? (tasks.find((t) => t.id === previewTaskId) ?? null) : null

  const insertReferenceInComposer = (alias: string): void => {
    setComposerInput((prev) => (prev.trim() ? `${prev} @${alias} ` : `参考 @${alias}：`))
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
        <div className="flex flex-wrap items-center gap-2">
          <TaskConsoleMasterModelPicker group={group} />
          <Button variant="outline" size="sm" onClick={() => setPlanOpen(true)}>
            <ClipboardList className="size-4" />
            {plans.length
              ? t('settings.taskConsole.workflowPlanListWithCount', 'Plans ({{total}})', {
                  total: plans.length
                })
              : t('settings.taskConsole.workflowPlanList', 'Plans')}
          </Button>
          {group.baseBranch ? (
            <TaskConsoleMergeDialog
              groupId={group.id}
              disabled={!tasks.some((task) => task.taskKind === 'work')}
            />
          ) : null}
        </div>
      </div>

      {/* Left dispatched task cards + right master conversation + optional preview drawer */}
      <div className="flex min-h-0 flex-1 flex-row overflow-hidden">
        <TaskConsoleTaskList
          key={group.id}
          tasks={tasks}
          visible={visible}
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
          {flagshipOpen ? (
            <TaskConsoleFlagshipPanel
              group={group}
              profiles={profiles}
              messages={timeline.filter((message) => !isTaskConsoleSuggestionRecord(message))}
              attachments={attachments}
              initialQuestion={input}
              flagshipProfileId={flagshipProfileId}
              onClose={() => setFlagshipOpen(false)}
              onUseConclusion={(conclusion, mode) => {
                setSelectedSuggestionId(null)
                setInput((draft) =>
                  mode === 'plan'
                    ? [
                        `@plan 请根据以下经用户选定的旗舰结论规划任务：\n${conclusion}`,
                        draft.trim()
                          ? `主控草稿（仅作补充材料）：\n${draft.replaceAll('@', '＠')}`
                          : ''
                      ]
                        .filter(Boolean)
                        .join('\n\n')
                    : [`旗舰讨论参考结论（仅供讨论）：\n${conclusion}`, draft]
                        .filter(Boolean)
                        .join('\n\n')
                )
                setFlagshipOpen(false)
              }}
            />
          ) : (
            <>
              <TaskConsoleMasterFeed
                group={group}
                tasks={tasks}
                profiles={profiles}
                messages={timeline}
                visible={visible}
                working={working}
                onPreview={openTaskPreview}
                onJump={openAndFocusTaskTab}
                onDiscussSuggestion={(card) => {
                  setSelectedSuggestionId(card.anchorMessageId)
                  requestAnimationFrame(() => textareaRef.current?.focus())
                }}
              />
              {/* Mirrored Native Question Card Overlay */}
              <div className="px-4">
                <TaskConsolePromptOverlay groupId={group.id} />
              </div>

              <TaskConsoleComposer
                group={group}
                tasks={tasks}
                key={selectedSuggestion?.id ?? 'master'}
                input={activeSuggestionDraft?.input ?? input}
                setInput={setComposerInput}
                attachments={activeSuggestionDraft?.attachments ?? attachments}
                setAttachments={setComposerAttachments}
                persistImageFiles={persistImageFiles}
                textareaRef={textareaRef}
                onOpenFlagship={legacyFlagshipEnabled ? () => setFlagshipOpen(true) : undefined}
                onPlan={onPlan}
                discussion={
                  selectedSuggestion
                    ? {
                        mode: 'suggestion',
                        title: selectedSuggestion.title,
                        onExit: () => setSelectedSuggestionId(null),
                        onSend: (prompt, files) =>
                          discussTaskConsoleSuggestion({
                            groupId: group.id,
                            cardId: selectedSuggestion.id,
                            prompt,
                            attachments: files
                          })
                      }
                    : undefined
                }
              />
            </>
          )}
        </div>

        <TaskConsolePreviewDrawer
          key={previewTask?.id}
          task={previewTask}
          messages={messages}
          onClose={closeTaskPreview}
          onJumpToTab={openAndFocusTaskTab}
          onReferenceInComposer={insertReferenceInComposer}
          onReferenceToDiscussion={onReferenceToDiscussion}
        />
      </div>
      <TaskConsolePlanDialog
        group={group}
        plans={plans}
        profiles={profiles}
        tasks={tasks}
        open={planOpen}
        selectedId={selectedPlanId}
        onOpenChange={setPlanOpen}
        onSelect={setSelectedPlanId}
        onChange={updatePlans}
        onOpenTask={openAndFocusTaskTab}
      />
    </div>
  )
}
