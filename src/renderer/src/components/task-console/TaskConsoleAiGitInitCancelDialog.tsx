import { AlertTriangle, Info, Loader2, Undo2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { useTranslate } from '@/i18n/use-translate'
import type { TaskConsoleAiGitInitRollbackChange } from '../../../../shared/task-console/task-console-types'
import { useTaskConsoleStore } from './task-console-store'

function describeChangeAction(
  change: TaskConsoleAiGitInitRollbackChange,
  t: ReturnType<typeof useTranslate>
): string {
  if (change.path === '.git/') {
    return t('settings.taskConsole.env.aiCancelRevertDeleteDir', 'Rollback deletes this directory')
  }
  if (change.kind === 'created') {
    return t('settings.taskConsole.env.aiCancelRevertDeleteFile', 'Rollback deletes this file')
  }
  return t('settings.taskConsole.env.aiCancelRevertRestoreFile', 'Rollback restores original file')
}

export function TaskConsoleAiGitInitCancelDialog(): React.JSX.Element | null {
  const t = useTranslate()
  const pending = useTaskConsoleStore((state) => state.pendingCancelAiGitInit)
  const dismissCancelAiGitInit = useTaskConsoleStore((state) => state.dismissCancelAiGitInit)
  const confirmCloseAiGitInit = useTaskConsoleStore((state) => state.confirmCloseAiGitInit)

  if (!pending) {
    return null
  }

  const handleConfirm = async (mode: 'keep' | 'rollback'): Promise<void> => {
    const result = await confirmCloseAiGitInit(mode)
    if (!result.ok || mode !== 'rollback') {
      return
    }
    if (result.reverted.length > 0) {
      const items = result.reverted.map((item) => item.path).join(' · ')
      toast.success(
        t(
          'settings.taskConsole.env.aiCancelRolledBackToast',
          'Ended AI Git setup and rolled back {{items}}',
          { items }
        )
      )
    } else {
      toast.success(t('settings.taskConsole.env.aiCancelEndedToast', 'Ended AI Git setup'))
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) {
          dismissCancelAiGitInit()
        }
      }}
    >
      <DialogContent
        data-testid="task-console-ai-git-cancel-dialog"
        size="confirm"
        busy={pending.rollingBack}
        initialFocus="cancel"
      >
        <DialogHeader>
          <DialogTitle>
            <span className="inline-flex items-center gap-2">
              <AlertTriangle className="size-4 shrink-0 text-status-warning" />
              <span>{t('settings.taskConsole.env.aiCancelTitle', 'Stop AI Git setup?')}</span>
            </span>
          </DialogTitle>
          <DialogDescription>
            {t(
              'settings.taskConsole.env.aiCancelDescription',
              'Detected the following changes made in {{name}} during this setup:',
              { name: pending.repoName }
            )}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2 rounded-lg border border-border bg-muted/40 px-3 py-2.5">
          {pending.changes.map((change) => (
            <div
              key={change.path}
              data-testid={`task-console-ai-git-cancel-change-${change.path}`}
              className="flex items-center gap-2 text-xs"
            >
              <span
                className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                  change.kind === 'created'
                    ? 'border-status-success/30 bg-status-success/10 text-status-success'
                    : 'border-status-warning/40 bg-status-warning/10 text-status-warning'
                }`}
              >
                {change.kind === 'created'
                  ? t('settings.taskConsole.env.aiCancelBadgeCreated', 'Created')
                  : t('settings.taskConsole.env.aiCancelBadgeModified', 'Modified')}
              </span>
              <code className="font-mono font-semibold text-foreground">{change.path}</code>
              <span className="ml-auto text-[11px] text-muted-foreground">
                {describeChangeAction(change, t)}
              </span>
            </div>
          ))}
        </div>

        <div className="flex items-start gap-1.5 text-xs leading-relaxed text-muted-foreground">
          <Info className="mt-0.5 size-3.5 shrink-0" />
          <span>
            {t(
              'settings.taskConsole.env.aiCancelSafetyNote',
              'Stop & roll back first ends the Agent session, then reverts only the items above. Pre-existing .git directories and other project files are not removed.'
            )}
          </span>
        </div>

        {pending.error ? (
          <p role="alert" className="break-words text-xs text-destructive">
            {pending.error}
          </p>
        ) : null}

        <DialogFooter
          start={
            <Button
              type="button"
              variant="ghost"
              data-dialog-cancel
              data-testid="task-console-ai-git-cancel-continue-btn"
              disabled={pending.rollingBack}
              onClick={dismissCancelAiGitInit}
            >
              {t('settings.taskConsole.env.aiCancelContinue', 'Continue setup')}
            </Button>
          }
        >
          <Button
            type="button"
            variant="outline"
            data-testid="task-console-ai-git-cancel-keep-btn"
            disabled={pending.rollingBack}
            onClick={() => void handleConfirm('keep')}
          >
            {t('settings.taskConsole.env.aiCancelKeepFiles', 'End session only')}
          </Button>
          <Button
            type="button"
            variant="destructive"
            data-testid="task-console-ai-git-cancel-rollback-btn"
            disabled={pending.rollingBack}
            onClick={() => void handleConfirm('rollback')}
          >
            {pending.rollingBack ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Undo2 className="size-3.5" />
            )}
            {pending.rollingBack
              ? t('settings.taskConsole.env.aiCancelRollingBack', 'Rolling back…')
              : t('settings.taskConsole.env.aiCancelRollback', 'Stop & roll back')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
