import { useEffect, useMemo, useState } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import type { TaskConsoleMailboxState } from '../../../../shared/task-console/task-console-mailbox'
import type { TaskConsolePlan } from '../../../../shared/task-console/task-console-plan'
import type { TaskConsoleGroupDetail } from '../../../../shared/task-console/task-console-types'
import { readTaskConsoleMailbox } from './task-console-mailbox-storage'
import { readTaskConsolePlans } from './task-console-plan-persistence'
import { MASTER_TAB_ID, useTaskConsoleStore } from './task-console-store'
import { buildTaskConsoleSwarmModel } from './task-console-swarm-graph'
import { TaskConsoleSwarmGraphCanvas } from './TaskConsoleSwarmGraphCanvas'
import {
  TaskConsoleSwarmBoardPanel,
  TaskConsoleSwarmContractsPanel,
  TaskConsoleSwarmMembersPanel
} from './TaskConsoleSwarmPanels'

type SwarmSubTab = 'graph' | 'board' | 'members' | 'contracts'

const EMPTY_MAILBOX: TaskConsoleMailboxState = { messages: [], contracts: [] }

export function TaskConsoleSwarmView({
  detail,
  visible
}: {
  detail: TaskConsoleGroupDetail
  visible: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const profiles = useTaskConsoleStore((s) => s.profiles)
  const escalations = useTaskConsoleStore((s) => s.escalations)
  const pendingPrompts = useTaskConsoleStore((s) => s.pendingPrompts)
  const mailboxRevision = useTaskConsoleStore((s) => s.mailboxRevision)
  const openAndFocusTaskTab = useTaskConsoleStore((s) => s.openAndFocusTaskTab)
  const setActiveConsoleTabId = useTaskConsoleStore((s) => s.setActiveConsoleTabId)
  const openOverviewPromptDock = useTaskConsoleStore((s) => s.openOverviewPromptDock)

  const [subTab, setSubTab] = useState<SwarmSubTab>('graph')
  const [plans, setPlans] = useState<TaskConsolePlan[]>([])
  const [mailbox, setMailbox] = useState<TaskConsoleMailboxState>(EMPTY_MAILBOX)

  const tasksSignature = useMemo(
    () => detail.tasks.map((task) => `${task.id}:${task.status}:${task.updatedAt}`).join('|'),
    [detail.tasks]
  )
  const hasRunning = useMemo(
    () => detail.tasks.some((task) => !task.archived && task.status === 'running'),
    [detail.tasks]
  )

  useEffect(() => {
    let active = true
    const load = async (): Promise<void> => {
      const [planRes, mailboxRes] = await Promise.all([
        readTaskConsolePlans(detail.group.id).catch(() => ({ plans: [], revision: 0 })),
        readTaskConsoleMailbox(detail.group.id).catch(() => ({ state: EMPTY_MAILBOX, revision: 0 }))
      ])
      if (!active) {
        return
      }
      setPlans(planRes.plans)
      setMailbox(mailboxRes.state)
    }
    void load()
    if (!visible || !hasRunning) {
      return () => {
        active = false
      }
    }
    const timer = window.setInterval(() => void load(), 5000)
    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [detail.group.id, hasRunning, mailboxRevision, tasksSignature, visible])

  const model = useMemo(
    () =>
      buildTaskConsoleSwarmModel({
        detail,
        plans,
        mailbox,
        escalations,
        pendingPrompts,
        profiles
      }),
    [detail, escalations, mailbox, pendingPrompts, plans, profiles]
  )

  const actionableAliases = useMemo(() => {
    const set = new Set<string>()
    for (const p of pendingPrompts) {
      if (p.groupId === detail.group.id) {
        set.add(p.sourceAlias.toLowerCase())
      }
    }
    for (const esc of escalations) {
      if (esc.groupId === detail.group.id) {
        set.add(esc.sourceAlias.toLowerCase())
      }
    }
    for (const task of detail.tasks) {
      if (!task.archived && task.status === 'error' && task.taskKind !== 'integration') {
        set.add(task.alias.toLowerCase())
      }
    }
    return set
  }, [detail.group.id, detail.tasks, escalations, pendingPrompts])

  const openMaster = (): void => setActiveConsoleTabId(MASTER_TAB_ID)

  return (
    <div
      data-testid="task-console-swarm-view"
      className="flex min-h-0 flex-1 flex-col bg-background"
    >
      <div className="shrink-0 border-b border-border px-6 pt-3">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <h3 className="truncate text-sm font-semibold text-foreground">{detail.group.title}</h3>
            {model.planModeLabel ? (
              <span className="hidden rounded-full border border-border bg-muted/40 px-2 py-0.5 text-[11px] text-muted-foreground sm:inline-flex">
                {model.planModeLabel}
              </span>
            ) : null}
          </div>

          <div className="flex items-center gap-2 text-xs">
            {model.waitingCount > 0 ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-status-warning-background px-2.5 py-0.5 font-medium text-status-warning-text">
                <span className="size-1.5 rounded-full bg-status-warning" />
                {t('settings.taskConsole.swarm.statusWaiting', 'Needs attention {{count}}', {
                  count: model.waitingCount
                })}
              </span>
            ) : model.runningCount > 0 ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-callout-note/10 px-2.5 py-0.5 font-medium text-callout-note">
                <span className="size-1.5 animate-pulse rounded-full bg-callout-note motion-reduce:animate-none" />
                {t('settings.taskConsole.swarm.statusRunning', 'Running {{count}}', {
                  count: model.runningCount
                })}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-status-success-background px-2.5 py-0.5 font-medium text-status-success">
                <span className="size-1.5 rounded-full bg-status-success" />
                {t('settings.taskConsole.swarm.live', 'Live')}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-5 text-xs">
          {(
            [
              {
                id: 'graph' as const,
                label: t('settings.taskConsole.swarm.tabGraph', 'Graph'),
                count: null
              },
              {
                id: 'board' as const,
                label: t('settings.taskConsole.swarm.tabBoard', 'Activity'),
                count: model.events.length
              },
              {
                id: 'members' as const,
                label: t('settings.taskConsole.swarm.tabMembers', 'Members'),
                count: model.members.length
              },
              {
                id: 'contracts' as const,
                label: t('settings.taskConsole.swarm.tabContracts', 'Contracts'),
                count: model.contractsCount
              }
            ] as const
          ).map((item) => {
            const active = subTab === item.id
            return (
              <button
                key={item.id}
                type="button"
                data-testid={`swarm-subtab-${item.id}`}
                onClick={() => setSubTab(item.id)}
                className={cn(
                  'relative inline-flex items-center gap-1.5 pb-2.5 font-medium transition-colors',
                  active
                    ? 'text-foreground after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:rounded-full after:bg-foreground'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                <span>{item.label}</span>
                {item.count !== null ? (
                  <span className="text-[11px] text-muted-foreground tabular-nums">
                    {item.count}
                  </span>
                ) : null}
              </button>
            )
          })}
        </div>
      </div>

      {subTab === 'graph' ? (
        <TaskConsoleSwarmGraphCanvas
          model={model}
          visible={visible && subTab === 'graph'}
          actionableAliases={actionableAliases}
          onOpenTask={openAndFocusTaskTab}
          onOpenMaster={openMaster}
          onHandleConfirm={(alias) => openOverviewPromptDock(alias)}
        />
      ) : subTab === 'board' ? (
        <TaskConsoleSwarmBoardPanel
          events={model.events}
          tasks={detail.tasks}
          onOpenTask={openAndFocusTaskTab}
          onOpenMaster={openMaster}
        />
      ) : subTab === 'members' ? (
        <TaskConsoleSwarmMembersPanel
          members={model.members}
          onOpenTask={openAndFocusTaskTab}
          onOpenMaster={openMaster}
        />
      ) : (
        <TaskConsoleSwarmContractsPanel contracts={mailbox.contracts} />
      )}
    </div>
  )
}
