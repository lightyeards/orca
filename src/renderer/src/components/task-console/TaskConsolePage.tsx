import { useTranslate } from '@/i18n/use-translate'
import React, { useEffect, useState } from 'react'
import { TaskConsoleDiscussionWorkspace } from './TaskConsoleDiscussionWorkspace'
import type {
  DiscussionTaskDraft,
  DiscussionTaskReference
} from './task-console-discussion-handoff'
import NativeChatView from '@/components/native-chat/NativeChatView'
import type { AgentType } from '../../../../shared/agent-status/contracts/agent-status-types'
import { LOCAL_RUNTIME_TARGET } from './task-console-session-runtime'
import { TaskConsoleAiGitInitCancelDialog } from './TaskConsoleAiGitInitCancelDialog'
import { TaskConsoleAiGitInitPanel } from './TaskConsoleAiGitInitPanel'
import { TaskConsoleMasterChat } from './TaskConsoleMasterChat'
import { TaskConsoleOverviewBoard } from './TaskConsoleOverviewBoard'
import { TaskConsoleSidebar } from './TaskConsoleSidebar'
import { TaskConsoleSessionObserver } from './TaskConsoleSessionObserver'
import { TaskConsoleTaskModelBar } from './TaskConsoleTaskModelBar'
import { TaskConsoleTopTabs } from './TaskConsoleTopTabs'
import { MASTER_TAB_ID, OVERVIEW_TAB_ID, useTaskConsoleStore } from './task-console-store'

export function TaskConsolePage(): React.JSX.Element {
  const t = useTranslate()
  const loadProfiles = useTaskConsoleStore((s) => s.loadProfiles)
  const loadRoutingConfig = useTaskConsoleStore((s) => s.loadRoutingConfig)
  const loadGroups = useTaskConsoleStore((s) => s.loadGroups)
  const detail = useTaskConsoleStore((s) => s.detail)
  const activeGroupId = useTaskConsoleStore((s) => s.activeGroupId)
  const activeConsoleTabId = useTaskConsoleStore((s) => s.activeConsoleTabId)
  const openTabIdsByGroup = useTaskConsoleStore((s) => s.openTabIdsByGroup)
  const aiGitInitSessions = useTaskConsoleStore((s) => s.aiGitInitSessions)
  const activeAiGitInitKey = useTaskConsoleStore((s) => s.activeAiGitInitKey)
  const modelSwitchTaskIds = useTaskConsoleStore((s) => s.modelSwitchTaskIds)
  const error = useTaskConsoleStore((s) => s.error)
  const setActiveConsoleTabId = useTaskConsoleStore((s) => s.setActiveConsoleTabId)
  const [filterHost, setFilterHost] = useState<HTMLDivElement | null>(null)
  const [discussionGroupId, setDiscussionGroupId] = useState<string | null>(null)
  const [discussionDraft, setDiscussionDraft] = useState<DiscussionTaskDraft>()
  const [discussionReference, setDiscussionReference] = useState<DiscussionTaskReference>()
  const discussionVisible = detail?.group.id === discussionGroupId

  useEffect(() => {
    void loadProfiles()
    void loadRoutingConfig()
    void loadGroups()
  }, [loadProfiles, loadRoutingConfig, loadGroups])

  const openTabIds = activeGroupId ? (openTabIdsByGroup[activeGroupId] ?? []) : []
  const openTasks = detail
    ? openTabIds
        .map((id) => detail.tasks.find((t) => t.tabId === id))
        .filter((t): t is NonNullable<typeof t> => Boolean(t))
    : []
  const aiGitInitList = Object.values(aiGitInitSessions)
  const aiGitInitActive = Boolean(activeAiGitInitKey && aiGitInitSessions[activeAiGitInitKey])

  return (
    <div
      data-testid="task-console-page"
      className="flex h-full min-h-0 w-full flex-1 overflow-hidden bg-background"
    >
      <TaskConsoleAiGitInitCancelDialog />
      <TaskConsoleSidebar />

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {error ? (
          <div className="border-b border-destructive/30 bg-destructive/10 px-4 py-1.5 text-xs text-destructive">
            {error}
          </div>
        ) : null}

        {aiGitInitList.map((aiSession) => {
          const isActive = activeAiGitInitKey === aiSession.key
          return (
            <div
              key={aiSession.key}
              className={isActive ? 'flex h-full min-h-0 flex-1 flex-col' : 'hidden'}
            >
              <TaskConsoleAiGitInitPanel session={aiSession} visible={isActive} />
            </div>
          )
        })}

        <div className={aiGitInitActive ? 'hidden' : 'flex min-h-0 min-w-0 flex-1 flex-col'}>
          {!detail ? (
            <div className="flex flex-1 items-center justify-center p-8 text-sm text-muted-foreground">
              {t(
                'settings.taskConsole.workspaceEmptyPage',
                'Select a task collection on the left, or select + to create one.'
              )}
            </div>
          ) : (
            <>
              {detail.tasks.map((task) =>
                task.sessionId ? (
                  <TaskConsoleSessionObserver
                    key={task.sessionId}
                    groupId={task.groupId}
                    taskId={task.id}
                    sessionId={task.sessionId}
                    alias={task.alias}
                  />
                ) : null
              )}
              <TaskConsoleTopTabs
                tasks={openTasks}
                discussionVisible={discussionVisible}
                onDiscussion={() => setDiscussionGroupId(detail.group.id)}
                onSelect={(id) => {
                  setDiscussionGroupId(null)
                  setActiveConsoleTabId(id)
                }}
                filterHostRef={setFilterHost}
              />
              <div className={discussionVisible ? 'flex min-h-0 flex-1' : 'hidden'}>
                <TaskConsoleDiscussionWorkspace
                  key={detail.group.id}
                  group={detail.group}
                  visible={!aiGitInitActive && discussionVisible}
                  incomingReference={discussionReference}
                  onReferenceHandled={() => setDiscussionReference(undefined)}
                  onTransfer={(draft) => {
                    setDiscussionDraft(draft)
                    setActiveConsoleTabId(MASTER_TAB_ID)
                    setDiscussionGroupId(null)
                  }}
                />
              </div>

              <div
                className={discussionVisible ? 'hidden' : 'relative flex min-h-0 flex-1 flex-col'}
              >
                {/* Pinned Tab 1: Master Console */}
                <div
                  className={
                    activeConsoleTabId === MASTER_TAB_ID
                      ? 'flex h-full min-h-0 flex-1 flex-col'
                      : 'hidden'
                  }
                >
                  <TaskConsoleMasterChat
                    filterHost={filterHost}
                    key={detail.group.id}
                    detail={detail}
                    visible={
                      !aiGitInitActive && !discussionVisible && activeConsoleTabId === MASTER_TAB_ID
                    }
                    incomingDiscussionDraft={discussionDraft}
                    onDiscussionDraftConsumed={(id) =>
                      setDiscussionDraft((draft) => (draft?.id === id ? undefined : draft))
                    }
                    onReferenceToDiscussion={(reference) => {
                      setDiscussionReference(reference)
                      setDiscussionGroupId(detail.group.id)
                    }}
                  />
                </div>

                {/* Pinned Tab 2: Per-collection Overview Board */}
                <div
                  className={
                    activeConsoleTabId === OVERVIEW_TAB_ID
                      ? 'flex h-full min-h-0 flex-1 flex-col'
                      : 'hidden'
                  }
                >
                  <TaskConsoleOverviewBoard
                    key={detail.group.id}
                    detail={detail}
                    visible={
                      !aiGitInitActive &&
                      !discussionVisible &&
                      activeConsoleTabId === OVERVIEW_TAB_ID
                    }
                  />
                </div>

                {/* Dispatched Agent Task Tabs (each includes model switcher bar) */}
                {openTasks.map((task) => {
                  const isVisible =
                    !aiGitInitActive && !discussionVisible && activeConsoleTabId === task.tabId
                  return (
                    <div
                      key={task.tabId}
                      data-testid={`task-console-pane-${task.alias}`}
                      className={isVisible ? 'flex h-full min-h-0 flex-1 flex-col' : 'hidden'}
                    >
                      <TaskConsoleTaskModelBar task={task} visible={isVisible} />

                      {task.sessionId && task.surface === 'native-chat' ? (
                        <div
                          className="min-h-0 flex-1"
                          inert={modelSwitchTaskIds.includes(task.id)}
                        >
                          <NativeChatView
                            key={task.sessionId}
                            mode="structured"
                            tabId={task.tabId}
                            groupId={detail.group.id}
                            sessionId={task.sessionId}
                            target={LOCAL_RUNTIME_TARGET}
                            agent={task.agent as AgentType}
                            isVisible={isVisible}
                            isFocusedGroup={isVisible}
                          />
                        </div>
                      ) : (
                        <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-xs text-muted-foreground">
                          <p className="font-medium text-foreground">
                            @{task.alias}（{task.agent} ·{' '}
                            {task.model ||
                              t('settings.taskConsole.workspaceDefaultModel', 'Default model')}
                            ）
                          </p>
                          <p>
                            {t(
                              'settings.taskConsole.workspaceWorktreePath',
                              'Worktree path: {{path}}',
                              {
                                path:
                                  task.worktreePath ||
                                  t('settings.taskConsole.workspaceUnassigned', 'Unassigned')
                              }
                            )}
                          </p>
                          <p>
                            {t('settings.taskConsole.workspaceBranch', 'Branch: {{name}}', {
                              name:
                                task.branchName ||
                                t('settings.taskConsole.workspaceUnassigned', 'Unassigned')
                            })}
                          </p>
                          <p className="max-w-md text-center">
                            {task.errorMessage ??
                              t(
                                'settings.taskConsole.workspaceStartingSession',
                                'Starting session…'
                              )}
                          </p>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
