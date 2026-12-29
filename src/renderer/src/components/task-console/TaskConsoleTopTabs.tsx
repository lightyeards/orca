import { useTranslate } from '@/i18n/use-translate'
import { useRef, useEffect, type Ref } from 'react'
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem
} from '@/components/ui/dropdown-menu'
import {
  Bot,
  ChevronDown,
  ClipboardCheck,
  LayoutDashboard,
  MessagesSquare,
  PanelLeftOpen,
  X
} from 'lucide-react'
import type {
  TaskConsoleTask,
  TaskConsoleTaskStatus
} from '../../../../shared/task-console/task-console-types'
import { TaskConsoleAgentAvatar } from './TaskConsoleAgentAvatar'
import {
  DECISIONS_TAB_ID,
  MASTER_TAB_ID,
  OVERVIEW_TAB_ID,
  useTaskConsoleStore
} from './task-console-store'

function statusDotClass(status: TaskConsoleTaskStatus): string {
  switch (status) {
    case 'running':
      return 'bg-callout-note animate-pulse'
    case 'waiting_input':
      return 'bg-status-warning animate-pulse'
    case 'completed':
      return 'bg-status-success'
    case 'error':
      return 'bg-destructive'
    default:
      return 'bg-muted-foreground/50'
  }
}

const tabBaseClass =
  'flex h-full items-center gap-1.5 border-b-2 px-2.5 text-xs font-medium hover:bg-accent/60 hover:text-foreground'
const tabActiveClass = 'border-primary text-foreground'
const tabInactiveClass = 'border-transparent text-muted-foreground'

export function TaskConsoleTopTabs({
  tasks,
  discussionVisible,
  onDiscussion,
  onSelect,
  filterHostRef
}: {
  tasks: TaskConsoleTask[]
  discussionVisible: boolean
  onDiscussion: () => void
  onSelect: (id: string) => void
  filterHostRef: Ref<HTMLDivElement>
}): React.JSX.Element {
  const t = useTranslate()
  const profiles = useTaskConsoleStore((s) => s.profiles)
  const activeGroupId = useTaskConsoleStore((s) => s.activeGroupId)
  const activeGroupTitle = useTaskConsoleStore((s) => s.detail?.group.title ?? '')
  const sidebarCollapsed = useTaskConsoleStore((s) => s.sidebarCollapsed)
  const toggleSidebarCollapsed = useTaskConsoleStore((s) => s.toggleSidebarCollapsed)
  const decisionCountsByGroup = useTaskConsoleStore((s) => s.decisionCountsByGroup)
  const pendingPrompts = useTaskConsoleStore((s) => s.pendingPrompts)
  const escalations = useTaskConsoleStore((s) => s.escalations)
  const selected = useTaskConsoleStore((s) => s.activeConsoleTabId)
  const helpOpen = useTaskConsoleStore((s) => s.helpOpen)
  const closeTaskTab = useTaskConsoleStore((s) => s.closeTaskTab)
  const active = discussionVisible || helpOpen ? null : selected
  const decisionCount = activeGroupId ? (decisionCountsByGroup[activeGroupId] ?? 0) : 0
  const hasMasterAttention = Boolean(
    activeGroupId &&
    (pendingPrompts.some((p) => p.groupId === activeGroupId) ||
      escalations.some((e) => e.groupId === activeGroupId))
  )
  const tabs = useRef<HTMLDivElement>(null)
  useEffect(() => {
    tabs.current
      ?.querySelector('[aria-pressed=true]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [active, tasks.length])
  const pinned = [
    {
      id: 'discussion',
      label: t('settings.taskConsole.discussionWorkspace', 'Chat discussion'),
      Icon: MessagesSquare,
      pressed: discussionVisible,
      badge: 0,
      attention: false,
      choose: onDiscussion
    },
    {
      id: 'master',
      label: t('settings.taskConsole.workspaceMasterTab', 'Master console'),
      Icon: Bot,
      pressed: active === MASTER_TAB_ID,
      badge: 0,
      attention: hasMasterAttention,
      choose: () => onSelect(MASTER_TAB_ID)
    },
    {
      id: 'overview',
      label: t('settings.taskConsole.overview.tab', 'Overview'),
      Icon: LayoutDashboard,
      pressed: active === OVERVIEW_TAB_ID,
      badge: 0,
      attention: false,
      choose: () => onSelect(OVERVIEW_TAB_ID)
    },
    {
      id: 'decisions',
      label: t('settings.taskConsole.decisions.tab', 'Confirmations'),
      Icon: ClipboardCheck,
      pressed: active === DECISIONS_TAB_ID,
      badge: decisionCount,
      attention: false,
      choose: () => onSelect(DECISIONS_TAB_ID)
    }
  ]
  return (
    <nav
      data-testid="task-console-top-tabs"
      className="@container/nav flex h-10 min-w-0 shrink-0 items-center overflow-x-auto border-b bg-muted/20 px-2"
      aria-label={t('settings.taskConsole.discussionWorkspaceLabel', 'Project workspaces')}
    >
      {sidebarCollapsed ? (
        <button
          type="button"
          data-testid="task-console-sidebar-expand-btn"
          onClick={toggleSidebarCollapsed}
          title={t('settings.taskConsole.layout.expandCollections', 'Show collections sidebar')}
          aria-label={t(
            'settings.taskConsole.layout.expandCollections',
            'Show collections sidebar'
          )}
          className="mr-1.5 flex h-7 max-w-44 shrink-0 items-center gap-1.5 rounded-md border border-border bg-background px-2 text-xs font-medium text-foreground hover:bg-accent"
        >
          <PanelLeftOpen className="size-3.5 shrink-0 text-muted-foreground" />
          {activeGroupTitle ? <span className="truncate">{activeGroupTitle}</span> : null}
        </button>
      ) : null}
      {pinned.map(({ id, label, Icon, pressed, badge, attention, choose }) => (
        <button
          key={id}
          type="button"
          data-testid={`task-console-tab-${id}`}
          className={`${tabBaseClass} ${pressed ? tabActiveClass : tabInactiveClass} shrink-0`}
          aria-pressed={pressed}
          title={label}
          onClick={choose}
        >
          <Icon className="size-4" />
          <span className="@max-2xl/nav:sr-only">{label}</span>
          {badge > 0 ? (
            <span className="rounded-full bg-muted px-1.5 py-0.25 font-mono text-[10px] text-foreground">
              {badge}
            </span>
          ) : null}
          {attention ? (
            <span className="size-2 shrink-0 rounded-full bg-status-warning animate-pulse" />
          ) : null}
        </button>
      ))}
      <div
        ref={tabs}
        className="flex h-full min-w-0 flex-1 items-center overflow-x-auto [scrollbar-width:none]"
        onWheel={(event) => {
          if (!event.ctrlKey && !event.shiftKey && !event.deltaX) {
            event.currentTarget.scrollLeft += event.deltaY
          }
        }}
      >
        {tasks.map((task) => {
          const profile = profiles.find((p) => p.id === task.profileId)
          return (
            <div
              key={task.tabId}
              className="flex h-full max-w-52 shrink-0 items-center first:before:h-4 first:before:border-l"
            >
              <button
                data-testid={`task-console-tab-${task.alias}`}
                type="button"
                title={task.title}
                aria-pressed={active === task.tabId}
                onClick={() => onSelect(task.tabId)}
                className={`${tabBaseClass} ${active === task.tabId ? tabActiveClass : tabInactiveClass} min-w-0`}
              >
                <span className={`size-2 shrink-0 rounded-full ${statusDotClass(task.status)}`} />
                <TaskConsoleAgentAvatar avatar={profile?.avatar} className="size-4 shrink-0" />
                <span className="truncate">{task.title}</span>
              </button>
              <button
                type="button"
                title={t(
                  'settings.taskConsole.workspaceCloseTab',
                  'Close tab. Open the task again from the master console.'
                )}
                onClick={() => closeTaskTab(task.tabId)}
                className="mr-1 shrink-0 rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                <X className="size-3" />
              </button>
            </div>
          )
        })}
      </div>
      {tasks.length > 0 && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="shrink-0 rounded p-1.5 text-muted-foreground hover:bg-accent"
              aria-label={t('settings.taskConsole.openTabs', 'Open task tabs')}
            >
              <ChevronDown className="size-4" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="max-w-80">
            {tasks.map((task) => (
              <DropdownMenuItem key={task.tabId} onSelect={() => onSelect(task.tabId)}>
                <span className={`size-2 shrink-0 rounded-full ${statusDotClass(task.status)}`} />
                <span className="truncate">{task.title}</span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      <div ref={filterHostRef} className="ml-1 shrink-0 empty:hidden" />
    </nav>
  )
}
