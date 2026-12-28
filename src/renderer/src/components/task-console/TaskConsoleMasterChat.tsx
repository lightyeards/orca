import React, { useEffect, useMemo, useRef, useState, type SetStateAction } from 'react'
import { BookOpen, ClipboardList } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '@/store'
import type {
  TaskConsoleAttachment,
  TaskConsoleGroupDetail,
  TaskConsoleProjectEnvStatus
} from '../../../../shared/task-console/task-console-types'
import { TaskConsoleComposer } from './TaskConsoleComposer'
import { TaskConsoleContractsDrawer } from './TaskConsoleContractsDrawer'
import { TaskConsolePlanDialog } from './TaskConsolePlanDialog'
import { readTaskConsoleMailbox } from './task-console-mailbox-service'
import { discussTaskConsoleSuggestion } from './task-console-suggestions'
import { updateTaskConsolePlans } from './task-console-plan-persistence'
import { useTaskConsolePlans } from './use-task-console-plans'
import { taskConsoleSuggestionCards } from './task-console-suggestion-records'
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

function buildFailedEnvStatus(
  repoId: string,
  repoPath: string,
  baseBranch: string,
  reason: unknown
): TaskConsoleProjectEnvStatus {
  return {
    repoId,
    repoPath,
    gitAvailable: true,
    isGitRepo: false,
    hasInitialCommit: false,
    branch: baseBranch || '',
    repoKind: baseBranch ? 'git' : 'folder',
    worktreeReady: false,
    issues: ['check-failed'],
    detail: reason instanceof Error ? reason.message : String(reason)
  }
}

export function TaskConsoleMasterChat({
  filterHost,
  detail,
  visible,
  incomingDiscussionDraft,
  onDiscussionDraftConsumed,
  onReferenceToDiscussion
}: {
  detail: TaskConsoleGroupDetail
  filterHost: HTMLDivElement | null
  visible: boolean
  incomingDiscussionDraft?: DiscussionTaskDraft | null
  onDiscussionDraftConsumed?: (id: string) => void
  onReferenceToDiscussion?: (reference: DiscussionTaskReference) => void
}): React.JSX.Element {
  const t = useTranslate()
  const openAndFocusTaskTab = useTaskConsoleStore((s) => s.openAndFocusTaskTab)
  const profiles = useTaskConsoleStore((s) => s.profiles)
  const previewTaskId = useTaskConsoleStore((s) => s.previewTaskId)
  const openTaskPreview = useTaskConsoleStore((s) => s.openTaskPreview)
  const closeTaskPreview = useTaskConsoleStore((s) => s.closeTaskPreview)
  const openAiGitInit = useTaskConsoleStore((s) => s.openAiGitInit)
  const projectEnvRevision = useTaskConsoleStore((s) => s.projectEnvRevision)
  const contractCount = useTaskConsoleStore((s) => s.contractCountsByGroup[detail.group.id] ?? 0)
  const [input, setInput] = useState('')
  const [suggestionDrafts, setSuggestionDrafts] = useState<Record<string, SuggestionDraft>>({})
  const [selectedSuggestionId, setSelectedSuggestionId] = useState<string | null>(null)
  const [planOpen, setPlanOpen] = useState(false)
  const [contractsOpen, setContractsOpen] = useState(false)
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null)
  const [attachments, setAttachments] = useState<TaskConsoleAttachment[]>([])
  const [masterActivity, setMasterActivity] = useState<TaskConsoleMasterActivity | null>(null)
  const [envStatus, setEnvStatus] = useState<TaskConsoleProjectEnvStatus | null>(null)
  const [settingUpEnv, setSettingUpEnv] = useState(false)
  const [envError, setEnvError] = useState<string | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)

  const { group, tasks, messages } = detail

  const inspectGroupEnv = async (): Promise<TaskConsoleProjectEnvStatus | null> => {
    const api = window.api?.taskConsole
    if (!api?.inspectProjectEnv) {
      setEnvStatus(null)
      return null
    }
    setEnvError(null)
    try {
      const status = await api.inspectProjectEnv({
        repoId: group.repoId,
        repoPath: group.repoPath,
        groupId: group.id
      })
      setEnvStatus(status)
      return status
    } catch (reason) {
      const failed = buildFailedEnvStatus(group.repoId, group.repoPath, group.baseBranch, reason)
      setEnvStatus(failed)
      return failed
    }
  }

  useEffect(() => {
    const api = window.api?.taskConsole
    if (!api?.inspectProjectEnv) {
      setEnvStatus(null)
      return
    }
    let active = true
    setEnvError(null)
    void api
      .inspectProjectEnv({ repoId: group.repoId, repoPath: group.repoPath, groupId: group.id })
      .then((status) => {
        if (active) {
          setEnvStatus(status)
        }
      })
      .catch((reason) => {
        if (active) {
          setEnvStatus(buildFailedEnvStatus(group.repoId, group.repoPath, group.baseBranch, reason))
        }
      })
    return () => {
      active = false
    }
  }, [group.baseBranch, group.id, group.repoId, group.repoPath, projectEnvRevision])

  useEffect(() => {
    void readTaskConsoleMailbox(group.id).catch(() => {})
  }, [group.id])

  const setupGroupEnv = async (): Promise<boolean> => {
    const api = window.api?.taskConsole
    if (!api?.setupGitEnv || settingUpEnv) {
      return false
    }
    setSettingUpEnv(true)
    setEnvError(null)
    try {
      const result = await api.setupGitEnv({
        repoId: group.repoId,
        repoPath: group.repoPath,
        groupId: group.id
      })
      setEnvStatus(result.status)
      const syncedGroups = result.updatedGroups?.length
        ? result.updatedGroups
        : result.group
          ? [result.group]
          : []
      for (const updated of syncedGroups) {
        useTaskConsoleStore.getState().upsertGroup(updated)
      }
      if (result.error) {
        setEnvError(result.error)
        return false
      }
      const appState = useAppStore.getState()
      await appState.fetchReposForAllHosts()
      await appState.awaitLocalRepoCatalogSettlement()
      await appState.fetchWorktrees(group.repoId, { forceLocalOwner: true })
      return result.status.worktreeReady
    } catch (reason) {
      setEnvError(reason instanceof Error ? reason.message : String(reason))
      return false
    } finally {
      setSettingUpEnv(false)
    }
  }
  const [consumedDiscussionDraftId, setConsumedDiscussionDraftId] = useState('')
  if (
    visible &&
    incomingDiscussionDraft &&
    incomingDiscussionDraft.groupId === group.id &&
    consumedDiscussionDraftId !== incomingDiscussionDraft.id
  ) {
    setConsumedDiscussionDraftId(incomingDiscussionDraft.id)
    setSelectedSuggestionId(null)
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
  const activeSuggestionId = selectedSuggestion?.anchorMessageId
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
      {/* Left dispatched task cards + right master conversation + optional preview drawer */}
      <div className="@container/master relative flex min-h-0 flex-1 flex-row overflow-hidden">
        <TaskConsoleTaskList
          actions={
            <>
              <Button
                variant="outline"
                size="sm"
                title={t('settings.taskConsole.workflowPlanList', 'Plans')}
                onClick={() => setPlanOpen(true)}
              >
                <ClipboardList className="size-4" />
                <span className="@max-[8rem]/actions:sr-only">
                  {plans.length
                    ? t('settings.taskConsole.workflowPlanListWithCount', 'Plans ({{total}})', {
                        total: plans.length
                      })
                    : t('settings.taskConsole.workflowPlanList', 'Plans')}
                </span>
              </Button>
              <Button
                variant={contractsOpen ? 'secondary' : 'outline'}
                size="sm"
                data-testid="task-console-contracts-btn"
                title={t('settings.taskConsole.contracts.button', 'Shared contracts')}
                onClick={() => {
                  if (!contractsOpen) {
                    closeTaskPreview()
                  }
                  setContractsOpen((prev) => !prev)
                }}
              >
                <BookOpen className="size-4" />
                <span className="@max-[8rem]/actions:sr-only">
                  {contractCount > 0
                    ? t('settings.taskConsole.contracts.buttonWithCount', 'Contracts ({{total}})', {
                        total: contractCount
                      })
                    : t('settings.taskConsole.contracts.button', 'Shared contracts')}
                </span>
              </Button>
              {group.baseBranch ? (
                <TaskConsoleMergeDialog
                  groupId={group.id}
                  disabled={!tasks.some((task) => task.taskKind === 'work')}
                />
              ) : null}
            </>
          }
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
          <TaskConsoleMasterFeed
            filterHost={filterHost}
            group={group}
            tasks={tasks}
            profiles={profiles}
            messages={timeline}
            visible={visible}
            working={working}
            thinking={activity?.thinking ?? null}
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
            onPlan={onPlan}
            envStatus={envStatus}
            settingUpEnv={settingUpEnv}
            envError={envError}
            onInspectEnv={inspectGroupEnv}
            onSetupEnv={setupGroupEnv}
            onAiSetupEnv={() => {
              setEnvError(null)
              const repoName =
                group.repoPath
                  .replace(/[\\/]+$/, '')
                  .split(/[\\/]/)
                  .at(-1) || group.title
              openAiGitInit({
                repoId: group.repoId,
                repoPath: group.repoPath,
                repoName,
                worktreeId: group.workspaceId,
                groupId: group.id,
                isGitRepo: Boolean(envStatus?.isGitRepo),
                fallbackAgent: group.masterAgent,
                fallbackModel: group.masterModel ?? null
              })
            }}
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
        {!previewTask ? (
          <TaskConsoleContractsDrawer
            groupId={group.id}
            open={contractsOpen}
            onClose={() => setContractsOpen(false)}
          />
        ) : null}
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
