import { AlertCircle, ArrowUpRight, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import type { TaskConsoleTask } from '../../../../shared/task-console/task-console-types'
import type { SwarmEvent, SwarmHexCell } from './task-console-swarm-graph'

export function TaskConsoleSwarmNodePopover({
  cell,
  recentEvents,
  dockSide = 'right',
  actionableAliases,
  onClose,
  onOpenTask,
  onOpenMaster,
  onHandleConfirm
}: {
  cell: SwarmHexCell
  recentEvents: readonly SwarmEvent[]
  dockSide?: 'left' | 'right'
  actionableAliases?: ReadonlySet<string>
  onClose: () => void
  onOpenTask: (task: TaskConsoleTask) => void
  onOpenMaster: () => void
  onHandleConfirm?: (alias: string) => void
}): React.JSX.Element {
  const t = useTranslate()

  return (
    <div
      data-testid="swarm-node-popover"
      data-swarm-interactive="true"
      className={`absolute top-3 z-30 flex w-72 max-w-[calc(100%-1.5rem)] flex-col gap-2.5 rounded-xl border border-border bg-card p-3.5 shadow-lg ${
        dockSide === 'left' ? 'left-3' : 'right-3'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h4 className="truncate text-xs font-semibold text-foreground">
            {cell.kind === 'coordinator'
              ? t('settings.taskConsole.swarm.coordinator', 'Coordinator')
              : cell.title}
          </h4>
          <p className="font-mono text-[11px] text-muted-foreground">
            {cell.members
              .map((m) => (m.alias === 'verifier' ? 'verifier' : `@${m.alias}`))
              .join(' · ')}
          </p>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label={t('common.close', 'Close')}
          onClick={onClose}
        >
          <X className="size-3.5" />
        </Button>
      </div>

      {cell.members.map((member) => (
        <div
          key={member.id}
          className="space-y-1.5 rounded-lg border border-border/70 bg-muted/25 p-2.5 text-xs"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="truncate font-mono font-medium text-foreground">
              {member.alias === 'verifier' ? 'verifier' : `@${member.alias}`}
              {member.rowId ? ` (${member.rowId})` : ''}
            </span>
            {member.commit ? (
              <span className="rounded bg-status-success-background px-1.5 py-0.5 font-mono text-[10px] text-status-success">
                {member.commit}
              </span>
            ) : null}
          </div>
          <p className="line-clamp-2 text-[11px] text-muted-foreground">
            {member.task?.errorMessage || member.task?.lastSummary || member.title}
          </p>
          <div className="flex flex-wrap items-center gap-1.5">
            {(member.status === 'waiting' || member.status === 'error') &&
            onHandleConfirm &&
            actionableAliases?.has(member.alias.toLowerCase()) ? (
              <Button
                type="button"
                size="xs"
                data-testid="swarm-popover-confirm-btn"
                onClick={() => {
                  onClose()
                  onHandleConfirm(member.alias)
                }}
              >
                <AlertCircle className="size-3" />
                {t('settings.taskConsole.swarm.handleConfirm', 'Handle confirmation')}
              </Button>
            ) : null}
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
            ) : cell.kind === 'coordinator' ? (
              <Button type="button" size="xs" variant="outline" onClick={onOpenMaster}>
                {t('settings.taskConsole.swarm.openMaster', 'Open master console')}
                <ArrowUpRight className="size-3" />
              </Button>
            ) : null}
          </div>
        </div>
      ))}

      {recentEvents.length > 0 ? (
        <div className="space-y-1 border-t border-border/70 pt-2">
          <div className="text-[11px] font-medium text-muted-foreground">
            {t('settings.taskConsole.swarm.recentEvents', 'Recent interactions')}
          </div>
          {recentEvents.map((ev) => (
            <p key={ev.id} className="truncate text-[11px] text-foreground/90">
              • {ev.fromLabel} → {ev.toLabel}：{ev.topic}
            </p>
          ))}
        </div>
      ) : null}
    </div>
  )
}
