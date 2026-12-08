import React, { useEffect } from 'react'
import NativeChatView from '@/components/native-chat/NativeChatView'
import type { AgentType } from '../../../../shared/agent-status/contracts/agent-status-types'
import { LOCAL_RUNTIME_TARGET } from './task-console-session-runtime'
import { TaskConsoleMasterChat } from './TaskConsoleMasterChat'
import { TaskConsoleSidebar } from './TaskConsoleSidebar'
import { TaskConsoleSessionObserver } from './TaskConsoleSessionObserver'
import { TaskConsoleTaskModelBar } from './TaskConsoleTaskModelBar'
import { TaskConsoleTopTabs } from './TaskConsoleTopTabs'
import { MASTER_TAB_ID, useTaskConsoleStore } from './task-console-store'

export function TaskConsolePage(): React.JSX.Element {
  const loadProfiles = useTaskConsoleStore((s) => s.loadProfiles)
  const loadRoutingConfig = useTaskConsoleStore((s) => s.loadRoutingConfig)
  const loadGroups = useTaskConsoleStore((s) => s.loadGroups)
  const detail = useTaskConsoleStore((s) => s.detail)
  const activeGroupId = useTaskConsoleStore((s) => s.activeGroupId)
  const activeConsoleTabId = useTaskConsoleStore((s) => s.activeConsoleTabId)
  const openTabIdsByGroup = useTaskConsoleStore((s) => s.openTabIdsByGroup)
  const modelSwitchTaskIds = useTaskConsoleStore((s) => s.modelSwitchTaskIds)
  const error = useTaskConsoleStore((s) => s.error)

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

  return (
    <div
      data-testid="task-console-page"
      className="flex h-full min-h-0 w-full flex-1 overflow-hidden bg-background"
    >
      <TaskConsoleSidebar />

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {error ? (
          <div className="border-b border-destructive/30 bg-destructive/10 px-4 py-1.5 text-xs text-destructive">
            {error}
          </div>
        ) : null}

        {!detail ? (
          <div className="flex flex-1 items-center justify-center p-8 text-sm text-muted-foreground">
            在左侧选择或点击「+」创建一个任务集合体开始使用任务总控台
          </div>
        ) : (
          <>
            {detail.group.masterSessionId ? (
              <TaskConsoleSessionObserver
                key={detail.group.masterSessionId}
                groupId={detail.group.id}
                sessionId={detail.group.masterSessionId}
                alias="master"
              />
            ) : null}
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
            <TaskConsoleTopTabs tasks={detail.tasks} openTabIds={openTabIds} />

            <div className="relative flex min-h-0 flex-1 flex-col">
              {/* Pinned Tab 1: Master Console */}
              <div
                className={
                  activeConsoleTabId === MASTER_TAB_ID
                    ? 'flex h-full min-h-0 flex-1 flex-col'
                    : 'hidden'
                }
              >
                <TaskConsoleMasterChat detail={detail} />
              </div>

              {/* Dispatched Agent Task Tabs (each includes model switcher bar) */}
              {openTasks.map((task) => {
                const isVisible = activeConsoleTabId === task.tabId
                return (
                  <div
                    key={task.tabId}
                    data-testid={`task-console-pane-${task.alias}`}
                    className={isVisible ? 'flex h-full min-h-0 flex-1 flex-col' : 'hidden'}
                  >
                    <TaskConsoleTaskModelBar task={task} visible={isVisible} />

                    {task.sessionId && task.surface === 'native-chat' ? (
                      <div className="min-h-0 flex-1" inert={modelSwitchTaskIds.includes(task.id)}>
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
                          @{task.alias}（{task.agent} · {task.model || '默认模型'}）
                        </p>
                        <p>Worktree 路径：{task.worktreePath || '未分配'}</p>
                        <p>分支：{task.branchName || '未分配'}</p>
                        <p className="max-w-md text-center">
                          {task.errorMessage ?? '正在初始化会话…'}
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
  )
}
