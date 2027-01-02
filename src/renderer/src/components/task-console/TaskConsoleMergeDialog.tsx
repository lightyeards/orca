import { useRef, useState } from 'react'
import { GitMerge } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger
} from '@/components/ui/dialog'
import { useTranslate } from '@/i18n/use-translate'
import type { PrepareGroupMergeResult } from '../../../../shared/task-console/task-console-types'
import { triggerGroupWorktreeMerge } from './task-console-merge-run'

export function TaskConsoleMergeDialog({
  groupId,
  disabled
}: {
  groupId: string
  disabled: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const [open, setOpen] = useState(false)
  const [isolated, setIsolated] = useState(true)
  const [loading, setLoading] = useState(false)
  const [starting, setStarting] = useState(false)
  const [plan, setPlan] = useState<PrepareGroupMergeResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const request = useRef(0)

  const precheck = async (useIntegrationBranch: boolean): Promise<void> => {
    const id = ++request.current
    setLoading(true)
    setPlan(null)
    setError(null)
    try {
      const result = await window.api.taskConsole.prepareMerge({ groupId, useIntegrationBranch })
      if (request.current === id) {
        setPlan(result)
      }
    } catch (cause) {
      if (request.current === id) {
        setError(cause instanceof Error ? cause.message : String(cause))
      }
    }
    if (request.current === id) {
      setLoading(false)
    }
  }

  const start = async (): Promise<void> => {
    if (!plan || starting) {
      return
    }
    setStarting(true)
    setError(null)
    try {
      await triggerGroupWorktreeMerge(groupId, isolated, plan)
      setOpen(false)
    } catch (cause) {
      setPlan(null)
      setError(cause instanceof Error ? cause.message : String(cause))
    }
    setStarting(false)
  }

  const skipLabels = {
    reference: t('settings.taskConsole.merge.reference', 'Review only'),
    unfinished: t('settings.taskConsole.merge.unfinished', 'Task unfinished'),
    unavailable: t('settings.taskConsole.merge.unavailable', 'Branch or worktree unavailable'),
    'branch-changed': t('settings.taskConsole.merge.branchChanged', 'Checked-out branch changed'),
    dirty: t('settings.taskConsole.merge.dirty', 'Uncommitted changes'),
    conflict: t('settings.taskConsole.merge.conflict', 'Git operation in progress'),
    'already-merged': t('settings.taskConsole.merge.alreadyMerged', 'Already in the target')
  }
  const targetLabels = {
    unavailable: t(
      'settings.taskConsole.merge.targetUnavailable',
      'The target branch could not be read.'
    ),
    dirty: t(
      'settings.taskConsole.merge.targetDirty',
      'The target worktree has uncommitted changes.'
    ),
    conflict: t(
      'settings.taskConsole.merge.targetConflict',
      'Finish or abort the Git operation in the target worktree first.'
    ),
    'integration-active': t(
      'settings.taskConsole.merge.active',
      'This collection already has an integration in progress.'
    )
  }
  const count = plan?.branchesToMerge.length ?? 0

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (starting) {
          return
        }
        setOpen(next)
        if (next) {
          setIsolated(true)
          void precheck(true)
        } else {
          request.current++
        }
      }}
    >
      <DialogTrigger asChild>
        <Button
          type="button"
          size="sm"
          disabled={disabled}
          data-testid="task-console-merge-btn"
          title={t('settings.taskConsole.merge.open', 'Merge worktrees')}
        >
          <GitMerge aria-hidden="true" />
          <span className="@max-[8rem]/actions:sr-only">
            {t('settings.taskConsole.merge.open', 'Merge worktrees')}
          </span>
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('settings.taskConsole.merge.precheck', 'Merge precheck')}</DialogTitle>
          <DialogDescription>
            {t(
              'settings.taskConsole.merge.description',
              'Review the destination and the committed branches before starting.'
            )}
          </DialogDescription>
        </DialogHeader>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={isolated}
            disabled={starting}
            onChange={(event) => {
              const next = event.currentTarget.checked
              setIsolated(next)
              void precheck(next)
            }}
          />
          {t('settings.taskConsole.merge.isolated', 'Use a separate integration worktree')}
        </label>
        {loading ? (
          <p role="status" className="text-sm text-muted-foreground">
            {t('settings.taskConsole.merge.reading', 'Checking branches…')}
          </p>
        ) : null}
        {plan?.targetBranch ? (
          <p className="wrap-anywhere text-sm text-muted-foreground">
            {t('settings.taskConsole.merge.target', 'Target {{branch}}', {
              branch: plan.targetBranch
            })}
          </p>
        ) : null}
        {plan?.targetProblem || error ? (
          <p role="alert" className="text-sm text-destructive">
            {error || (plan?.targetProblem && targetLabels[plan.targetProblem])}
          </p>
        ) : null}
        {plan && !plan.targetProblem ? (
          <div className="scrollbar-sleek max-h-72 overflow-y-auto rounded-md border border-border text-sm">
            {count === 0 ? (
              <p className="px-3 py-2 text-muted-foreground">
                {t('settings.taskConsole.merge.noBranches', 'No branches are ready to merge.')}
              </p>
            ) : null}
            <ul className="divide-y divide-border">
              {plan.branchesToMerge.map(({ alias, branchName, commit }) => (
                <li
                  key={alias}
                  className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 px-3 py-2"
                >
                  <span className="wrap-anywhere">
                    @{alias} <span className="text-muted-foreground">{branchName}</span>
                  </span>
                  <span className="font-mono text-xs text-muted-foreground">
                    {commit?.slice(0, 8)}
                  </span>
                </li>
              ))}
              {plan.skipped?.map(({ alias, reason }) => (
                <li
                  key={alias}
                  className="flex flex-wrap justify-between gap-x-2 gap-y-1 px-3 py-2 text-muted-foreground"
                >
                  <span className="wrap-anywhere">@{alias}</span>
                  <span>{skipLabels[reason]}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={loading || starting}
            onClick={() => void precheck(isolated)}
          >
            {t('settings.taskConsole.merge.refresh', 'Run precheck again')}
          </Button>
          <Button
            type="button"
            disabled={
              loading ||
              starting ||
              count === 0 ||
              Boolean(plan?.targetProblem) ||
              !plan?.targetCommit
            }
            onClick={() => void start()}
          >
            {starting
              ? t('settings.taskConsole.merge.starting', 'Starting…')
              : t('settings.taskConsole.merge.start', 'Merge {{count}} branches', { count })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
