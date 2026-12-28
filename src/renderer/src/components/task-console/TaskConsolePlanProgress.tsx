import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import { useRef, useState } from 'react'
import { ShieldCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import {
  readyTaskConsolePlanRows,
  reconfirmTaskConsolePlanRow,
  taskConsolePlanProfileSnapshots,
  transitionTaskConsolePlan,
  type TaskConsoleConfirmedPlanRow,
  type TaskConsolePlan,
  type TaskConsolePlanArtifact,
  type TaskConsolePlanRecord
} from '../../../../shared/task-console/task-console-plan'
import type {
  TaskConsoleAgentProfile,
  TaskConsoleGroup,
  TaskConsoleTask
} from '../../../../shared/task-console/task-console-types'
import { TaskConsolePlanProfileSelect } from './TaskConsolePlanProfileSelect'
import {
  pumpTaskConsolePlans,
  reconcileTaskConsolePlanLaunch,
  updateTaskConsolePlan
} from './task-console-plan-board'
import { findTaskConsolePlanTask } from './task-console-plan-observation'
import { runTaskConsolePlanVerifier } from './task-console-plan-verifier'

function planRecordLabel(
  t: ReturnType<typeof useTranslate>,
  state: TaskConsolePlanRecord['state']
): string {
  switch (state) {
    case 'starting':
      return t('settings.taskConsole.planStateStarting', 'Creating / resuming')
    case 'running':
      return t('settings.taskConsole.planStateRunning', 'Dispatched')
    case 'awaiting-acceptance':
      return t('settings.taskConsole.planStateAwaitingAcceptance', 'Awaiting manual acceptance')
    case 'accepted':
      return t('settings.taskConsole.planStateAccepted', 'Accepted')
    case 'failed':
      return t('settings.taskConsole.planStateFailed', 'Needs attention')
    case 'retry-ready':
      return t('settings.taskConsole.planStateRetryReady', 'Waiting to retry')
  }
}

function ProgressRow({
  group,
  plan,
  row,
  task,
  blocked,
  profiles,
  onChange,
  onOpenTask
}: {
  group: TaskConsoleGroup
  plan: TaskConsolePlan
  row: TaskConsoleConfirmedPlanRow
  task?: TaskConsoleTask
  blocked?: string
  profiles: readonly TaskConsoleAgentProfile[]
  onChange: (plans: TaskConsolePlan[]) => void
  onOpenTask: (task: TaskConsoleTask) => void
}): React.JSX.Element {
  const t = useTranslate()
  const locale = useIntlLocale()
  const record = plan.records[row.id]
  const [selected, setSelected] = useState(row.profileId)
  const [artifact, setArtifact] = useState<TaskConsolePlanArtifact | null>(null)
  const [evidence, setEvidence] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  const isStale =
    (!record ||
      (!record.taskId && (record.state === 'failed' || record.state === 'retry-ready'))) &&
    !taskConsolePlanProfileSnapshots(profiles).some(
      (item) =>
        item.id === row.profileId &&
        item.updatedAt === row.preset.updatedAt &&
        item.planRouteRevision === row.preset.planRouteRevision &&
        item.baseAgent === row.preset.baseAgent &&
        item.defaultModel === row.preset.defaultModel &&
        item.handle === row.preset.handle &&
        item.permissionMode === row.preset.permissionMode &&
        item.effort === row.preset.effort
    )
  const act = async (operation: () => Promise<void>): Promise<void> => {
    if (lock.current) {
      return
    }
    lock.current = true
    setBusy(true)
    setError('')
    try {
      await operation()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    }
    lock.current = false
    setBusy(false)
  }
  const readArtifact = async (): Promise<TaskConsolePlanArtifact> => {
    if (!task) {
      throw new Error(
        t(
          'settings.taskConsole.planArtifactTaskMissing',
          'This task is unavailable; its artifact cannot be verified.'
        )
      )
    }
    return window.api.taskConsole.readPlanArtifact({ groupId: group.id, taskId: task.id })
  }
  const shownArtifact = record?.state === 'accepted' ? record.artifact : artifact
  return (
    <section className="space-y-2 rounded-md border border-border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>
          {row.id} · @{row.preset.handle} · {row.preset.baseAgent} ·{' '}
          {row.preset.defaultModel ||
            t('settings.taskConsole.planProviderDefault', 'Provider default')}
        </span>
        <span>
          {blocked ??
            (record
              ? planRecordLabel(t, record.state)
              : t('settings.taskConsole.planWaitingToDispatch', 'Waiting to dispatch'))}
        </span>
      </div>
      <p className="whitespace-pre-wrap text-sm">{row.description}</p>
      <p className="whitespace-pre-wrap text-xs text-muted-foreground">
        {t('settings.taskConsole.planAcceptanceCriteria', 'Acceptance criteria: {{criteria}}', {
          criteria: row.acceptance
        })}
      </p>
      {row.dependsOn.length ? (
        <p className="text-xs text-muted-foreground">
          {t('settings.taskConsole.planPrerequisites', 'Prerequisites: {{tasks}}', {
            tasks: new Intl.ListFormat(locale, { type: 'conjunction', style: 'narrow' }).format(
              row.dependsOn
            )
          })}
        </p>
      ) : null}
      {record?.error ? <p className="text-xs text-destructive">{record.error}</p> : null}
      {record?.verifier ? (
        <div className="rounded-md border border-border bg-muted/30 px-2.5 py-1.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1 font-medium text-foreground">
              <ShieldCheck className="size-3.5 text-primary" aria-hidden="true" />
              {record.verifier.status === 'verifying'
                ? t('settings.taskConsole.verifier.verifying', 'Independent Verifier checking…')
                : record.verifier.status === 'passed'
                  ? t('settings.taskConsole.verifier.passed', 'Independent Verifier passed')
                  : record.verifier.status === 'rejected'
                    ? t('settings.taskConsole.verifier.rejected', 'Returned to worker for fixes')
                    : t(
                        'settings.taskConsole.verifier.escalated',
                        'Escalated to bottom confirmation card'
                      )}
            </span>
            <span className="text-[11px] text-muted-foreground">
              {t('settings.taskConsole.verifier.rounds', 'Round {{round}}/{{max}}', {
                round: record.verifier.rounds,
                max: record.verifier.maxRounds
              })}
              {record.verifier.verifierLabel ? ` · ${record.verifier.verifierLabel}` : ''}
            </span>
          </div>
          {record.verifier.verdict ? (
            <p className="mt-1 whitespace-pre-wrap text-muted-foreground">
              {record.verifier.verdict}
            </p>
          ) : null}
        </div>
      ) : null}
      {task ? (
        <Button size="sm" variant="ghost" onClick={() => onOpenTask(task)}>
          {t('settings.taskConsole.planOpenTask', 'Open @{{alias}}', { alias: task.alias })}
        </Button>
      ) : null}
      {record?.state === 'starting' ? (
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() =>
            void act(async () =>
              onChange(await reconcileTaskConsolePlanLaunch(group.id, plan, row.id))
            )
          }
        >
          {t('settings.taskConsole.planReconcile', 'Check for the existing task and session')}
        </Button>
      ) : null}
      {record?.state === 'failed' && !isStale ? (
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() =>
            void act(async () =>
              onChange(
                await updateTaskConsolePlan(group.id, plan.id, (current) =>
                  transitionTaskConsolePlan(current, row.id, { type: 'retry' })
                )
              )
            )
          }
        >
          {t('settings.taskConsole.planRetryTask', 'Retry this task')}
        </Button>
      ) : null}
      {isStale ? (
        <div className="flex gap-2">
          <TaskConsolePlanProfileSelect
            value={selected}
            profiles={profiles}
            onChange={setSelected}
            disabled={busy}
          />
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() =>
              void act(async () => {
                const expected = taskConsolePlanProfileSnapshots(profiles).find(
                  ({ id }) => id === selected
                )
                if (!expected) {
                  throw new Error(
                    t(
                      'settings.taskConsole.planAvailablePresetRequired',
                      'Select an available Agent preset first.'
                    )
                  )
                }
                if (await findTaskConsolePlanTask(group.id, plan.id, row.id)) {
                  throw new Error(
                    t(
                      'settings.taskConsole.planCannotChangeDispatched',
                      'This task already exists; the dispatched Agent cannot be changed.'
                    )
                  )
                }
                const fresh = await window.api.taskConsole.listPlanProfiles()
                onChange(
                  await updateTaskConsolePlan(group.id, plan.id, (current) =>
                    reconfirmTaskConsolePlanRow(
                      current,
                      plan.revision,
                      row.id,
                      selected,
                      fresh,
                      expected
                    )
                  )
                )
              })
            }
          >
            {t('settings.taskConsole.planReconfirmTask', 'Reconfirm this item')}
          </Button>
        </div>
      ) : null}
      {record?.state === 'awaiting-acceptance' && task ? (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={busy || record.verifier?.status === 'verifying'}
              onClick={() =>
                void act(() =>
                  runTaskConsolePlanVerifier({
                    group,
                    plan,
                    row,
                    task,
                    onPlansUpdated: onChange,
                    onPumpAfterAccept: () => {
                      void pumpTaskConsolePlans(group, true, onChange)
                    }
                  })
                )
              }
            >
              <ShieldCheck className="size-3.5" aria-hidden="true" />
              {t('settings.taskConsole.verifier.runNow', 'Run Verifier check')}
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => void act(async () => setArtifact(await readArtifact()))}
            >
              {t('settings.taskConsole.planCheckArtifact', 'Verify current artifact')}
            </Button>
          </div>
          {artifact ? (
            <Textarea
              value={evidence}
              maxLength={4000}
              rows={2}
              aria-label={t('settings.taskConsole.planEvidenceLabel', 'Acceptance evidence')}
              placeholder={t(
                'settings.taskConsole.planEvidencePlaceholder',
                'Record how the criteria were met, such as tests run and their results.'
              )}
              onChange={(event) => setEvidence(event.target.value)}
            />
          ) : null}
        </div>
      ) : null}
      {shownArtifact ? (
        <div className="break-all text-xs text-muted-foreground">
          {t('settings.taskConsole.planArtifactWorktree', 'Worktree: {{worktree}}', {
            worktree: task?.worktreePath || shownArtifact.worktreeId
          })}
          {shownArtifact.commit ? (
            <div>
              {t('settings.taskConsole.planArtifactCommit', 'Commit:')}{' '}
              <code>{shownArtifact.commit}</code>
            </div>
          ) : null}
          {record?.acceptanceEvidence ? (
            <p className="whitespace-pre-wrap">
              {t('settings.taskConsole.planRecordedEvidence', 'Acceptance evidence: {{evidence}}', {
                evidence: record.acceptanceEvidence
              })}
            </p>
          ) : null}
        </div>
      ) : null}
      {record?.state === 'awaiting-acceptance' && task && artifact ? (
        <Button
          size="sm"
          disabled={busy || !evidence.trim()}
          onClick={() =>
            void act(async () => {
              const currentArtifact = await readArtifact()
              if (
                currentArtifact.worktreeId !== artifact.worktreeId ||
                currentArtifact.commit !== artifact.commit ||
                currentArtifact.outputRef !== artifact.outputRef
              ) {
                setArtifact(null)
                throw new Error(
                  t(
                    'settings.taskConsole.planArtifactChanged',
                    'The artifact changed. Verify it again before accepting.'
                  )
                )
              }
              onChange(
                await updateTaskConsolePlan(group.id, plan.id, (current) =>
                  transitionTaskConsolePlan(current, row.id, {
                    type: 'accept',
                    taskId: task.id,
                    artifact: currentArtifact,
                    evidence
                  })
                )
              )
            })
          }
        >
          {t('settings.taskConsole.planAcceptTask', 'Confirm task acceptance')}
        </Button>
      ) : null}
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </section>
  )
}

export function TaskConsolePlanProgress(
  props: Omit<Parameters<typeof ProgressRow>[0], 'row' | 'task' | 'blocked'> & {
    tasks: readonly TaskConsoleTask[]
  }
): React.JSX.Element {
  const t = useTranslate()
  const { plan, profiles, tasks, ...rest } = props
  const { blocked } = readyTaskConsolePlanRows(plan, profiles, 8)
  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">
        {plan.acceptanceMode === 'verifier'
          ? t(
              'settings.taskConsole.planConfirmedRevisionVerifier',
              'Confirmed plan version {{revision}} · Independent Verifier auto-acceptance enabled (merge stays manual).',
              { revision: plan.confirmed?.revision ?? 0 }
            )
          : t(
              'settings.taskConsole.planConfirmedRevision',
              'Confirmed plan version {{revision}}. Review and merge are not automatic.',
              { revision: plan.confirmed?.revision ?? 0 }
            )}
      </p>
      {plan.confirmed?.rows.map((row) => (
        <ProgressRow
          key={`${row.id}:${row.presetRevision ?? ''}`}
          {...rest}
          plan={plan}
          profiles={profiles}
          row={row}
          blocked={blocked[row.id]}
          task={tasks.find(({ id }) => plan.records[row.id]?.taskId === id)}
        />
      ))}
    </div>
  )
}
