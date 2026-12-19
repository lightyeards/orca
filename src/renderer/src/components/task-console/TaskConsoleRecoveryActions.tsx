import { RotateCcw, ScanSearch } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import type { TaskConsoleTask } from '../../../../shared/task-console/task-console-types'
import { isReadOnlyCheckIntent } from '../../../../shared/task-console/task-console-mention-parser'
import { canRetryAsCheck, recoverFailedTask } from './task-console-recovery'
import { useTaskConsoleStore } from './task-console-store'
import { useState } from 'react'

export function TaskConsoleRecoveryActions({
  task
}: {
  task: TaskConsoleTask
}): React.JSX.Element | null {
  const t = useTranslate()
  const [busy, setBusy] = useState(false)
  const switching = useTaskConsoleStore((s) => s.modelSwitchTaskIds.includes(task.id))
  if (task.status !== 'error' || task.taskKind === 'integration') {
    return null
  }
  const retry = async (check: boolean) => {
    setBusy(true)
    const store = useTaskConsoleStore.getState()
    store.setError(null)
    try {
      await recoverFailedTask(task, undefined, check)
    } catch (error) {
      store.setError(error instanceof Error ? error.message : String(error))
    }
    setBusy(false)
  }
  const offerCheck = canRetryAsCheck(task)
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {(!offerCheck || !isReadOnlyCheckIntent(task.prompt)) && (
        <Button
          size="xs"
          variant="outline"
          disabled={busy || switching}
          title={t(
            'settings.taskConsole.taskRecovery.hint',
            'Starts a new session with the original instructions, attachments and follow-ups. Keeps the existing workspace.'
          )}
          onClick={() => void retry(false)}
        >
          <RotateCcw />
          {t('settings.taskConsole.taskRecovery.retry', 'Resume task')}
        </Button>
      )}
      {offerCheck && (
        <Button
          size="xs"
          variant="outline"
          disabled={busy || switching}
          title={t(
            'settings.taskConsole.taskRecovery.checkHint',
            'Inspect the project without creating a worktree or editing files.'
          )}
          onClick={() => void retry(true)}
        >
          <ScanSearch />
          {t('settings.taskConsole.taskRecovery.readonly', 'Retry read-only')}
        </Button>
      )}
      {task.errorMessage && (
        <details className="min-w-0 text-[11px] text-destructive">
          <summary className="cursor-pointer">
            {t('settings.taskConsole.taskRecovery.failure', 'Last error')}
          </summary>
          <p className="whitespace-pre-wrap wrap-anywhere">{task.errorMessage}</p>
        </details>
      )}
    </div>
  )
}
