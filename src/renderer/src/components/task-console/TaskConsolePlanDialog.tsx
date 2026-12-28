import { useTranslate } from '@/i18n/use-translate'
import { useRef, useState } from 'react'
import { ClipboardList, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { createNonSecureContextUuid } from '../../../../shared/identifiers/non-secure-context-uuid'
import {
  confirmTaskConsolePlan,
  editTaskConsolePlan,
  TaskConsolePlanError,
  taskConsolePlanProfileSnapshots,
  type TaskConsolePlan,
  type TaskConsolePlanRow
} from '../../../../shared/task-console/task-console-plan'
import type {
  TaskConsoleAgentProfile,
  TaskConsoleGroup,
  TaskConsolePlanAcceptanceMode,
  TaskConsoleTask
} from '../../../../shared/task-console/task-console-types'
import {
  TaskConsolePlanProfileSelect,
  useTaskConsolePlanProfiles
} from './TaskConsolePlanProfileSelect'
import { TaskConsolePlanProgress } from './TaskConsolePlanProgress'
import { updateTaskConsolePlan, updateTaskConsolePlans } from './task-console-plan-board'

function DraftPlan({
  groupId,
  plan,
  profiles,
  onChange,
  onDiscard
}: {
  groupId: string
  plan: TaskConsolePlan
  profiles: readonly TaskConsoleAgentProfile[] | null
  onChange: (plans: TaskConsolePlan[]) => void
  onDiscard: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const [rows, setRows] = useState(plan.rows)
  const [acceptanceMode, setAcceptanceMode] = useState<TaskConsolePlanAcceptanceMode>(
    plan.acceptanceMode ?? 'manual'
  )
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<{ message: string; rowId?: string } | null>(null)
  const locked = useRef(false)
  const editRow = (id: string, patch: Partial<Omit<TaskConsolePlanRow, 'id'>>): void => {
    setRows((current) => current.map((row) => (row.id === id ? { ...row, ...patch } : row)))
    setDirty(true)
    setError(null)
  }
  const operate = async (mode: 'save' | 'confirm' | 'discard'): Promise<void> => {
    if (locked.current) {
      return
    }
    locked.current = true
    setBusy(true)
    setError(null)
    try {
      if (mode === 'discard') {
        onChange(
          await updateTaskConsolePlans(groupId, (plans) => {
            const stored = plans.find(({ id }) => id === plan.id)
            if (stored?.revision !== plan.revision || stored.confirmed) {
              throw new Error(
                t(
                  'settings.taskConsole.planDraftDiscardStale',
                  'Cannot discard a changed or confirmed draft.'
                )
              )
            }
            return plans.filter(({ id }) => id !== plan.id)
          })
        )
        onDiscard()
      } else if (mode === 'confirm' && profiles) {
        const fresh = await window.api.taskConsole.listPlanProfiles()
        const expected = taskConsolePlanProfileSnapshots(profiles)
        onChange(
          await updateTaskConsolePlan(groupId, plan.id, (current) =>
            confirmTaskConsolePlan(current, plan.revision, fresh, expected, rows, acceptanceMode)
          )
        )
      } else if (mode === 'save') {
        onChange(
          await updateTaskConsolePlan(groupId, plan.id, (current) =>
            editTaskConsolePlan(current, plan.revision, rows, acceptanceMode)
          )
        )
      }
    } catch (reason) {
      setError({
        message: reason instanceof Error ? reason.message : String(reason),
        rowId: reason instanceof TaskConsolePlanError ? reason.rowId : undefined
      })
    }
    locked.current = false
    setBusy(false)
  }
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          {t(
            'settings.taskConsole.planDraftRevision',
            'Draft version {{revision}}. Confirm to dispatch the edits shown here. Saving a draft does not create tasks.',
            { revision: plan.revision }
          )}
        </p>
        <div className="flex items-center gap-2 text-xs">
          <span className="text-muted-foreground">
            {t('settings.taskConsole.planAcceptanceModeLabel', 'Acceptance mode')}
          </span>
          <Select
            value={acceptanceMode}
            disabled={busy}
            onValueChange={(value) => {
              if (value === 'verifier' || value === 'manual') {
                setAcceptanceMode(value)
                setDirty(true)
              }
            }}
          >
            <SelectTrigger size="xs" data-testid="plan-acceptance-mode-select" className="w-52">
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper">
              <SelectItem value="verifier">
                {t(
                  'settings.taskConsole.collab.modeVerifier',
                  'Independent Verifier auto-acceptance'
                )}
              </SelectItem>
              <SelectItem value="manual">
                {t('settings.taskConsole.collab.modeManual', 'Manual acceptance per task')}
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      {rows.map((row, index) => (
        <section key={row.id} className="space-y-2 rounded-md border border-border p-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-medium">
              {t('settings.taskConsole.planTaskNumber', 'Task {{number}}', { number: index + 1 })}{' '}
              <span className="text-xs text-muted-foreground">· {row.id}</span>
            </h3>
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              aria-label={t('settings.taskConsole.planRemoveTask', 'Remove task {{number}}', {
                number: index + 1
              })}
              disabled={busy || rows.length <= 1}
              onClick={() => {
                setRows((current) =>
                  current
                    .filter(({ id }) => id !== row.id)
                    .map((other) => ({
                      ...other,
                      dependsOn: other.dependsOn.filter((id) => id !== row.id)
                    }))
                )
                setDirty(true)
              }}
            >
              <Trash2 className="size-4" />
            </Button>
          </div>
          <Textarea
            aria-label={t('settings.taskConsole.planDescriptionLabel', 'Task {{number}} details', {
              number: index + 1
            })}
            placeholder={t('settings.taskConsole.planDescriptionPlaceholder', 'Task description')}
            value={row.description}
            disabled={busy}
            maxLength={4000}
            rows={2}
            onChange={(event) => editRow(row.id, { description: event.target.value })}
          />
          <TaskConsolePlanProfileSelect
            value={row.profileId}
            profiles={profiles}
            disabled={busy}
            onChange={(profileId) => editRow(row.id, { profileId })}
          />
          <Textarea
            aria-label={t('settings.taskConsole.planAcceptanceLabel', 'Task {{number}} criteria', {
              number: index + 1
            })}
            placeholder={t(
              'settings.taskConsole.planAcceptancePlaceholder',
              'Verifiable acceptance criteria'
            )}
            value={row.acceptance}
            disabled={busy}
            maxLength={2000}
            rows={2}
            onChange={(event) => editRow(row.id, { acceptance: event.target.value })}
          />
          {rows.length > 1 ? (
            <fieldset className="flex flex-wrap gap-3 text-xs">
              <legend className="mb-1 text-muted-foreground">
                {t(
                  'settings.taskConsole.planDependencyLegend',
                  'Wait for these prerequisite tasks to pass acceptance'
                )}
              </legend>
              {rows
                .filter(({ id }) => id !== row.id)
                .map((dependency) => (
                  <label
                    key={dependency.id}
                    className="flex items-center gap-2"
                    title={dependency.description}
                  >
                    <Checkbox
                      checked={row.dependsOn.includes(dependency.id)}
                      disabled={busy}
                      onCheckedChange={(checked) =>
                        editRow(row.id, {
                          dependsOn:
                            checked === true
                              ? [...row.dependsOn, dependency.id]
                              : row.dependsOn.filter((id) => id !== dependency.id)
                        })
                      }
                    />
                    {dependency.id}
                  </label>
                ))}
            </fieldset>
          ) : null}
          {error?.rowId === row.id ? (
            <p className="text-xs text-destructive">{error.message}</p>
          ) : null}
        </section>
      ))}
      {error && !rows.some(({ id }) => id === error.rowId) ? (
        <p role="alert" className="text-sm text-destructive">
          {error.message}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={busy || !profiles || rows.length >= 24}
          onClick={() => {
            setRows([
              ...rows,
              {
                id: `t-${createNonSecureContextUuid().slice(0, 8)}`,
                profileId: profiles?.[0]?.id ?? '',
                description: '',
                acceptance: '',
                dependsOn: []
              }
            ])
            setDirty(true)
          }}
        >
          <Plus className="size-4" />
          {t('settings.taskConsole.planAddTask', 'Add task')}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={busy}
          onClick={() => void operate('discard')}
        >
          {t('settings.taskConsole.planDiscardDraft', 'Discard draft')}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={busy || !dirty}
          onClick={() => void operate('save')}
        >
          {t('settings.taskConsole.planSaveChanges', 'Save changes')}
        </Button>
        <Button
          type="button"
          size="sm"
          disabled={busy || !profiles || !profiles.length}
          onClick={() => void operate('confirm')}
        >
          {t('settings.taskConsole.planConfirmDispatch', 'Confirm and dispatch batch')}
        </Button>
      </div>
    </div>
  )
}

export function TaskConsolePlanDialog({
  group,
  plans,
  profiles,
  tasks,
  open,
  selectedId,
  onOpenChange,
  onSelect,
  onChange,
  onOpenTask
}: {
  group: TaskConsoleGroup
  plans: TaskConsolePlan[]
  profiles: readonly TaskConsoleAgentProfile[]
  tasks: readonly TaskConsoleTask[]
  open: boolean
  selectedId: string | null
  onOpenChange: (open: boolean) => void
  onSelect: (id: string | null) => void
  onChange: (plans: TaskConsolePlan[]) => void
  onOpenTask: (task: TaskConsoleTask) => void
}): React.JSX.Element {
  const t = useTranslate()
  const plan = plans.find(({ id }) => id === selectedId) ?? plans.at(-1)
  const confirmedLabel = t('settings.taskConsole.planConfirmedStatus', 'Confirmed')
  const planSelectLabel = t('settings.taskConsole.planSelectLabel', 'Plans')
  const draftLabel = t('settings.taskConsole.planDraftStatus', 'Draft')
  const unnamedLabel = t('settings.taskConsole.planUnnamed', 'Task plan')
  const { result, refreshProfiles } = useTaskConsolePlanProfiles(profiles, open)
  const visibleProfiles = Array.isArray(result) ? result : null
  const changeOpen = (next: boolean): void => {
    if (!next) {
      refreshProfiles()
    }
    onOpenChange(next)
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogContent scrollable className="sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>
            <span className="flex items-center gap-2">
              <ClipboardList className="size-4" />
              {t('settings.taskConsole.planDialogTitle', 'Task orchestration')}
            </span>
          </DialogTitle>
          <DialogDescription>
            {t(
              'settings.taskConsole.planDialogDescription',
              'Confirm before dispatch. Downstream tasks wait for accepted prerequisites.'
            )}
          </DialogDescription>
        </DialogHeader>
        {plan ? (
          <>
            <Select value={plan.id} onValueChange={onSelect}>
              <SelectTrigger aria-label={planSelectLabel} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent position="popper">
                {plans.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {item.confirmed ? confirmedLabel : draftLabel} ·{' '}
                    {item.rows[0]?.description.slice(0, 80) || unnamedLabel}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <div className="flex items-center justify-end gap-2">
              {result === null ? (
                <p role="status" className="text-xs text-muted-foreground">
                  {t(
                    'settings.taskConsole.planPresetsUnavailable',
                    'Waiting for available presets'
                  )}
                </p>
              ) : typeof result === 'string' ? (
                <p role="alert" className="text-xs text-destructive">
                  {result}
                </p>
              ) : null}
              <Button type="button" variant="ghost" size="sm" onClick={refreshProfiles}>
                {t('settings.taskConsole.planRefreshPresets', 'Refresh available presets')}
              </Button>
            </div>
            {plan.confirmed ? (
              visibleProfiles && (
                <TaskConsolePlanProgress
                  key={plan.id}
                  group={group}
                  plan={plan}
                  tasks={tasks}
                  profiles={visibleProfiles}
                  onChange={onChange}
                  onOpenTask={(task) => {
                    changeOpen(false)
                    onOpenTask(task)
                  }}
                />
              )
            ) : (
              <DraftPlan
                key={`${plan.id}:${plan.revision}`}
                groupId={group.id}
                plan={plan}
                profiles={visibleProfiles}
                onChange={onChange}
                onDiscard={() => onSelect(null)}
              />
            )}
          </>
        ) : (
          <p className="text-sm text-muted-foreground">
            {t('settings.taskConsole.planNoPlans', 'Use @plan or @编排 to draft your first plan.')}
          </p>
        )}
      </DialogContent>
    </Dialog>
  )
}
