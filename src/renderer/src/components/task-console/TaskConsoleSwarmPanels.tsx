import { useMemo, useState } from 'react'
import { ArrowUpRight, BookOpen, MessageSquare, ShieldCheck, Users } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import type {
  TaskConsoleContractCategory,
  TaskConsoleSharedContract
} from '../../../../shared/task-console/task-console-mailbox'
import type { TaskConsoleTask } from '../../../../shared/task-console/task-console-types'
import type { SwarmEvent, SwarmMember, SwarmMemberStatus } from './task-console-swarm-graph'
import { TaskConsoleSwarmNodeBadge } from './TaskConsoleSwarmNodeBadge'

type BoardFilter = 'all' | 'mailbox' | 'verifier' | 'waiting'

function formatTime(ts: number): string {
  const date = new Date(ts)
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}:${String(date.getSeconds()).padStart(2, '0')}`
}

function memberStatusLabel(
  status: SwarmMemberStatus,
  t: ReturnType<typeof useTranslate>
): { label: string; className: string } {
  switch (status) {
    case 'coord':
      return {
        label: t('settings.taskConsole.swarm.coordinator', 'Coordinator'),
        className: 'bg-status-warning-background text-status-warning-text'
      }
    case 'running':
      return {
        label: t('settings.taskConsole.workspaceStatusRunning', 'Running'),
        className: 'bg-callout-note/10 text-callout-note'
      }
    case 'completed':
      return {
        label: t('settings.taskConsole.workspaceStatusCompleted', 'Completed'),
        className: 'bg-status-success-background text-status-success'
      }
    case 'waiting':
      return {
        label: t('settings.taskConsole.workspaceStatusWaiting', 'Waiting for input'),
        className: 'bg-status-warning-background text-status-warning-text'
      }
    case 'error':
      return {
        label: t('settings.taskConsole.workspaceStatusError', 'Error'),
        className: 'bg-destructive/10 text-destructive'
      }
    case 'verifier':
      return {
        label: t('settings.taskConsole.swarm.verifierRole', 'Verifier'),
        className: 'bg-status-success-background text-status-success'
      }
    default:
      return {
        label: t('settings.taskConsole.workspaceStatusPending', 'Queued'),
        className: 'bg-muted text-muted-foreground'
      }
  }
}

function eventCategoryLabel(
  event: SwarmEvent,
  t: ReturnType<typeof useTranslate>
): { text: string; toneClass: string } {
  if (event.kind === 'verifier-pass' || event.kind === 'verifier-fix') {
    return {
      text: 'Verifier',
      toneClass:
        event.kind === 'verifier-pass'
          ? 'bg-status-success-background text-status-success'
          : 'bg-callout-note/10 text-callout-note'
    }
  }
  if (event.kind === 'escalation' || event.kind === 'mailbox-pending') {
    return {
      text:
        event.kind === 'escalation'
          ? t('settings.taskConsole.swarm.filterWaiting', 'Needs decision')
          : t('settings.taskConsole.swarm.deferredMail', 'Queued mail'),
      toneClass: 'bg-status-warning-background text-status-warning-text'
    }
  }
  if (event.kind === 'handoff') {
    return {
      text: t('settings.taskConsole.swarm.handoffTag', 'Handoff'),
      toneClass:
        event.tone === 'done'
          ? 'bg-status-success-background text-status-success'
          : 'bg-muted text-muted-foreground'
    }
  }
  return {
    text: event.roundLabel
      ? `${t('settings.taskConsole.swarm.mailboxTag', 'Mailbox')} ${event.roundLabel}`
      : t('settings.taskConsole.swarm.mailboxTag', 'Mailbox'),
    toneClass: 'bg-callout-note/10 text-callout-note'
  }
}

function contractCategoryLabel(
  category: TaskConsoleContractCategory,
  t: ReturnType<typeof useTranslate>
): string {
  switch (category) {
    case 'api':
      return t('settings.taskConsole.contracts.catApi', 'API')
    case 'constraint':
      return t('settings.taskConsole.contracts.catConstraint', 'Constraint')
    case 'schema':
      return t('settings.taskConsole.contracts.catSchema', 'Schema')
    case 'decision':
      return t('settings.taskConsole.contracts.catDecision', 'Decision')
  }
}

export function TaskConsoleSwarmBoardPanel({
  events,
  tasks,
  onOpenTask,
  onOpenMaster
}: {
  events: readonly SwarmEvent[]
  tasks: readonly TaskConsoleTask[]
  onOpenTask: (task: TaskConsoleTask) => void
  onOpenMaster: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const [filter, setFilter] = useState<BoardFilter>('all')

  const filteredEvents = useMemo(() => {
    const ordered = events.toReversed()
    if (filter === 'all') {
      return ordered
    }
    if (filter === 'mailbox') {
      return ordered.filter(
        (ev) =>
          ev.kind === 'mailbox-ask' ||
          ev.kind === 'mailbox-reply' ||
          ev.kind === 'mailbox-pending' ||
          ev.kind === 'mailbox-notify'
      )
    }
    if (filter === 'verifier') {
      return ordered.filter((ev) => ev.kind === 'verifier-pass' || ev.kind === 'verifier-fix')
    }
    return ordered.filter((ev) => ev.kind === 'escalation' || ev.tone === 'waiting')
  }, [events, filter])

  return (
    <div
      data-testid="swarm-board-panel"
      className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto px-6 py-4"
    >
      <div className="mx-auto max-w-3xl space-y-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all' as const, label: t('settings.taskConsole.swarm.filterAll', 'All') },
              {
                id: 'mailbox' as const,
                label: t('settings.taskConsole.swarm.filterMailbox', 'Agent calls')
              },
              { id: 'verifier' as const, label: 'Verifier' },
              {
                id: 'waiting' as const,
                label: t('settings.taskConsole.swarm.filterWaiting', 'Needs decision')
              }
            ] as const
          ).map((pill) => (
            <button
              key={pill.id}
              type="button"
              onClick={() => setFilter(pill.id)}
              className={cn(
                'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                filter === pill.id
                  ? 'border-foreground bg-foreground text-background'
                  : 'border-border bg-background text-muted-foreground hover:bg-accent hover:text-foreground'
              )}
            >
              {pill.label}
            </button>
          ))}
        </div>

        {filteredEvents.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border py-12 text-center text-xs text-muted-foreground">
            <MessageSquare className="size-5 opacity-60" />
            <span>
              {t(
                'settings.taskConsole.swarm.emptyBoard',
                'No cross-agent interaction logs in this filter yet.'
              )}
            </span>
          </div>
        ) : (
          filteredEvents.map((ev) => {
            const badge = eventCategoryLabel(ev, t)
            const linkedTask = ev.taskId ? tasks.find((task) => task.id === ev.taskId) : undefined
            return (
              <article
                key={ev.id}
                data-testid="swarm-board-card"
                className="space-y-2 rounded-xl border border-border bg-card p-3.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <span
                      className={cn(
                        'rounded-full px-2 py-0.5 text-[10.5px] font-medium',
                        badge.toneClass
                      )}
                    >
                      {badge.text}
                    </span>
                    <span className="truncate font-mono font-medium text-foreground">
                      {ev.fromLabel} → {ev.toLabel}
                    </span>
                  </div>
                  <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                    {formatTime(ev.timestamp)}
                  </span>
                </div>

                <div className="font-medium text-foreground">{ev.topic}</div>
                <p className="leading-relaxed whitespace-pre-wrap text-muted-foreground">
                  {ev.body}
                </p>

                {ev.replyBody ? (
                  <div className="rounded-lg border border-border/70 bg-muted/30 px-3 py-2 text-foreground/90">
                    <span className="mr-1.5 font-medium text-status-success">
                      {t('settings.taskConsole.swarm.replyPrefix', 'Reply:')}
                    </span>
                    <span className="whitespace-pre-wrap">{ev.replyBody}</span>
                  </div>
                ) : null}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                  {ev.contractTitle ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-status-success-background px-2 py-0.5 text-[10.5px] font-medium text-status-success">
                      <ShieldCheck className="size-3" />
                      {t('settings.taskConsole.swarm.contractBadge', 'Contract: {{title}}', {
                        title: ev.contractTitle
                      })}
                    </span>
                  ) : (
                    <span />
                  )}
                  {linkedTask ? (
                    <Button
                      type="button"
                      size="xs"
                      variant="ghost"
                      onClick={() => onOpenTask(linkedTask)}
                    >
                      {t('settings.taskConsole.swarm.jumpSession', 'Open session')}
                      <ArrowUpRight className="size-3" />
                    </Button>
                  ) : ev.kind === 'escalation' ? (
                    <Button type="button" size="xs" variant="outline" onClick={onOpenMaster}>
                      {t('settings.taskConsole.swarm.openMaster', 'Open master console')}
                      <ArrowUpRight className="size-3" />
                    </Button>
                  ) : null}
                </div>
              </article>
            )
          })
        )}
      </div>
    </div>
  )
}

export function TaskConsoleSwarmMembersPanel({
  members,
  onOpenTask,
  onOpenMaster
}: {
  members: readonly SwarmMember[]
  onOpenTask: (task: TaskConsoleTask) => void
  onOpenMaster: () => void
}): React.JSX.Element {
  const t = useTranslate()

  return (
    <div
      data-testid="swarm-members-panel"
      className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto px-6 py-4"
    >
      <div className="mx-auto grid max-w-4xl gap-3 sm:grid-cols-2">
        {members.length === 0 ? (
          <div className="col-span-full flex flex-col items-center gap-2 rounded-xl border border-dashed border-border py-12 text-xs text-muted-foreground">
            <Users className="size-5 opacity-60" />
            <span>{t('settings.taskConsole.swarm.emptyMembers', 'No active members yet.')}</span>
          </div>
        ) : (
          members.map((member) => {
            const st = memberStatusLabel(member.status, t)
            return (
              <div
                key={member.id}
                className="flex items-start gap-3 rounded-xl border border-border bg-card p-3.5 text-xs"
              >
                <TaskConsoleSwarmNodeBadge
                  avatar={member.avatar}
                  status={member.status}
                  size="md"
                />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-mono font-semibold text-foreground">
                      {member.alias === 'verifier' ? 'verifier' : `@${member.alias}`}
                      {member.rowId ? ` (${member.rowId})` : ''}
                    </span>
                    <span
                      className={cn(
                        'shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-medium',
                        st.className
                      )}
                    >
                      {st.label}
                    </span>
                  </div>
                  <p className="line-clamp-2 text-muted-foreground">{member.title}</p>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-[11px] text-muted-foreground">
                    <span className="truncate font-mono">
                      {member.modelLabel}
                      {member.commit ? ` · ${member.commit}` : ''}
                    </span>
                    {member.task ? (
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        onClick={() => {
                          if (member.task) {
                            onOpenTask(member.task)
                          }
                        }}
                      >
                        {t('settings.taskConsole.swarm.jumpSession', 'Open session')}
                        <ArrowUpRight className="size-3" />
                      </Button>
                    ) : member.id === 'coordinator' ? (
                      <Button type="button" size="xs" variant="outline" onClick={onOpenMaster}>
                        {t('settings.taskConsole.swarm.openMaster', 'Open master console')}
                        <ArrowUpRight className="size-3" />
                      </Button>
                    ) : null}
                  </div>
                </div>
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}

export function TaskConsoleSwarmContractsPanel({
  contracts
}: {
  contracts: readonly TaskConsoleSharedContract[]
}): React.JSX.Element {
  const t = useTranslate()

  return (
    <div
      data-testid="swarm-contracts-panel"
      className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto px-6 py-4"
    >
      <div className="mx-auto max-w-3xl space-y-3">
        {contracts.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border py-12 text-center text-xs text-muted-foreground">
            <BookOpen className="size-5 opacity-60" />
            <span>
              {t(
                'settings.taskConsole.contracts.empty',
                'No shared contracts yet. Subtasks can publish contracts via mailbox replies or you can add them here.'
              )}
            </span>
          </div>
        ) : (
          contracts.map((contract) => (
            <article
              key={contract.id}
              className="space-y-2 rounded-xl border border-border bg-card p-3.5 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="rounded bg-muted px-1.5 py-0.5 text-[10.5px] font-medium text-foreground">
                    {contractCategoryLabel(contract.category, t)}
                  </span>
                  <h4 className="font-semibold text-foreground">{contract.title}</h4>
                </div>
                <span className="font-mono text-[11px] text-muted-foreground">
                  @{contract.sourceAlias}
                </span>
              </div>
              <p className="rounded-lg bg-muted/40 px-3 py-2 font-mono text-[11px] whitespace-pre-wrap wrap-anywhere text-foreground">
                {contract.value}
              </p>
            </article>
          ))
        )}
      </div>
    </div>
  )
}
