import { useState } from 'react'
import { RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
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
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { useTranslate } from '@/i18n/use-translate'
import type { TaskConsoleRoutingConfig } from '../../../../shared/task-console/task-console-types'
import {
  DEFAULT_OVERVIEW_SUMMARY_INSTRUCTIONS,
  type TaskConsoleOverviewOption
} from './task-console-overview-board'

export function TaskConsoleOverviewConfigDialog({
  open,
  onOpenChange,
  options,
  selectedId,
  routingConfig,
  generating,
  onSelectModel,
  onSaveConfig
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  options: readonly TaskConsoleOverviewOption[]
  selectedId: string
  routingConfig: TaskConsoleRoutingConfig
  generating: boolean
  onSelectModel: (id: string) => void
  onSaveConfig: (patch: Partial<TaskConsoleRoutingConfig>) => Promise<void>
}): React.JSX.Element {
  const t = useTranslate()
  const [draftSelectionId, setDraftSelectionId] = useState(selectedId)
  const [draftSetDefault, setDraftSetDefault] = useState(
    Boolean(routingConfig.overviewProfileId && routingConfig.overviewProfileId === selectedId)
  )
  const [draftAutoRefresh, setDraftAutoRefresh] = useState(
    routingConfig.overviewAutoRefresh === true
  )
  const [draftPrompt, setDraftPrompt] = useState(
    routingConfig.overviewSummaryPrompt?.trim() || DEFAULT_OVERVIEW_SUMMARY_INSTRUCTIONS
  )
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const trimmedPrompt = draftPrompt.trim()
  const isCustomPrompt =
    Boolean(trimmedPrompt) && trimmedPrompt !== DEFAULT_OVERVIEW_SUMMARY_INSTRUCTIONS.trim()

  const handleSave = async (): Promise<void> => {
    setSaving(true)
    setError(null)
    try {
      onSelectModel(draftSelectionId)
      const normalizedPrompt = isCustomPrompt ? trimmedPrompt : null
      const nextOverviewProfileId = draftSetDefault
        ? draftSelectionId
        : routingConfig.overviewProfileId === selectedId ||
            routingConfig.overviewProfileId === draftSelectionId
          ? null
          : (routingConfig.overviewProfileId ?? null)
      await onSaveConfig({
        overviewProfileId: nextOverviewProfileId,
        overviewAutoRefresh: draftAutoRefresh,
        overviewSummaryPrompt: normalizedPrompt
      })
      onOpenChange(false)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-testid="overview-config-dialog"
        scrollable
        className="w-[calc(100%-2rem)] sm:max-w-xl"
      >
        <DialogHeader>
          <DialogTitle>
            {t('settings.taskConsole.overview.configTitle', 'AI summary settings')}
          </DialogTitle>
          <DialogDescription>
            {t(
              'settings.taskConsole.overview.configDescription',
              'Configure the summary model, auto-refresh behavior, and summary prompt for the overview board.'
            )}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <div className="text-xs font-medium text-foreground">
              {t('settings.taskConsole.overview.modelSelect', 'Summary model')}
            </div>
            <Select
              value={draftSelectionId}
              onValueChange={(value) => {
                setDraftSelectionId(value)
                setDraftSetDefault(
                  Boolean(
                    routingConfig.overviewProfileId && routingConfig.overviewProfileId === value
                  )
                )
              }}
              disabled={generating || saving}
            >
              <SelectTrigger
                size="sm"
                data-testid="overview-config-model-select"
                aria-label={t('settings.taskConsole.overview.modelSelect', 'Summary model')}
                className="w-full"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent position="popper">
                {options.map((option) => (
                  <SelectItem key={option.id} value={option.id}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="divide-y divide-border rounded-lg border border-border bg-muted/20 px-3.5">
            <div className="flex items-center justify-between gap-3 py-2.5">
              <div className="space-y-0.5">
                <div className="text-xs font-medium text-foreground">
                  {t('settings.taskConsole.overview.setDefault', 'Set as default')}
                </div>
                <p className="text-[11px] text-muted-foreground">
                  {t(
                    'settings.taskConsole.overview.setDefaultHint',
                    'Use this preset by default for new collections.'
                  )}
                </p>
              </div>
              <Switch
                data-testid="overview-default-model-checkbox"
                aria-label={t('settings.taskConsole.overview.setDefault', 'Set as default')}
                checked={draftSetDefault}
                disabled={generating || saving}
                onCheckedChange={setDraftSetDefault}
              />
            </div>

            <div className="flex items-center justify-between gap-3 py-2.5">
              <div className="space-y-0.5">
                <div className="text-xs font-medium text-foreground">
                  {t('settings.taskConsole.overview.autoRefresh', 'Refresh when all tasks finish')}
                </div>
                <p className="text-[11px] text-muted-foreground">
                  {t(
                    'settings.taskConsole.overview.autoRefreshHint',
                    'Automatically run AI summary once all active subtasks finish.'
                  )}
                </p>
              </div>
              <Switch
                data-testid="overview-auto-refresh-checkbox"
                aria-label={t(
                  'settings.taskConsole.overview.autoRefresh',
                  'Refresh when all tasks finish'
                )}
                checked={draftAutoRefresh}
                disabled={saving}
                onCheckedChange={setDraftAutoRefresh}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <label
                  htmlFor="overview-prompt-textarea"
                  className="text-xs font-medium text-foreground"
                >
                  {t('settings.taskConsole.overview.promptLabel', 'AI summary prompt')}
                </label>
                <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                  {isCustomPrompt
                    ? t('settings.taskConsole.overview.promptCustom', 'Custom')
                    : t('settings.taskConsole.overview.promptDefault', 'Default')}
                </span>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="xs"
                data-testid="overview-prompt-reset-btn"
                disabled={!isCustomPrompt || saving}
                onClick={() => setDraftPrompt(DEFAULT_OVERVIEW_SUMMARY_INSTRUCTIONS)}
              >
                <RotateCcw className="size-3" aria-hidden="true" />
                {t('settings.taskConsole.overview.promptReset', 'Reset default')}
              </Button>
            </div>
            <Textarea
              id="overview-prompt-textarea"
              data-testid="overview-prompt-textarea"
              variant="code"
              rows={8}
              value={draftPrompt}
              disabled={saving}
              onChange={(event) => setDraftPrompt(event.target.value)}
              className="min-h-[180px]"
            />
            <p className="text-[11px] leading-relaxed text-muted-foreground">
              {t(
                'settings.taskConsole.overview.promptHint',
                'Live task statuses, errors, recent master messages, and diff excerpts are appended automatically below this prompt. Supports structured JSON (grouped cards) or free-form Markdown.'
              )}
            </p>
          </div>

          {error ? (
            <p role="alert" className="text-xs text-destructive">
              {error}
            </p>
          ) : null}
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={saving}
            onClick={() => onOpenChange(false)}
          >
            {t('common.cancel', 'Cancel')}
          </Button>
          <Button
            type="button"
            size="sm"
            data-testid="overview-config-save-btn"
            disabled={saving}
            onClick={() => void handleSave()}
          >
            {saving
              ? t('settings.taskConsole.saving', 'Saving…')
              : t('settings.taskConsole.overview.configSave', 'Save settings')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
