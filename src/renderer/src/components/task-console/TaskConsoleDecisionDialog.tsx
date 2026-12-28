import React from 'react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { useTranslate } from '@/i18n/use-translate'
import type { TaskConsoleDecisionCategory } from '../../../../shared/task-console/task-console-decisions'

export type DecisionDraft = {
  id: string | null
  category: TaskConsoleDecisionCategory
  title: string
  question: string
  decision: string
  rationale: string
}

export const EMPTY_DECISION_DRAFT: DecisionDraft = {
  id: null,
  category: 'business',
  title: '',
  question: '',
  decision: '',
  rationale: ''
}

export const DECISION_CATEGORIES: readonly TaskConsoleDecisionCategory[] = [
  'business',
  'ux',
  'contract',
  'architecture',
  'risk'
]

export function TaskConsoleDecisionDialog({
  editor,
  saving,
  categoryLabel,
  onChange,
  onClose,
  onSave
}: {
  editor: DecisionDraft | null
  saving: boolean
  categoryLabel: (category: TaskConsoleDecisionCategory) => string
  onChange: (next: DecisionDraft) => void
  onClose: () => void
  onSave: () => void
}): React.JSX.Element {
  const t = useTranslate()

  return (
    <Dialog
      open={Boolean(editor)}
      onOpenChange={(open) => {
        if (!open) {
          onClose()
        }
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {editor?.id
              ? t('settings.taskConsole.decisions.editTitle', 'Edit confirmation entry')
              : t('settings.taskConsole.decisions.addTitle', 'Add confirmation entry')}
          </DialogTitle>
        </DialogHeader>
        {editor ? (
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-xs text-muted-foreground">
                {t('settings.taskConsole.decisions.fieldCategory', 'Category')}
                <Select
                  value={editor.category}
                  onValueChange={(value) =>
                    onChange({ ...editor, category: value as TaskConsoleDecisionCategory })
                  }
                >
                  <SelectTrigger size="sm" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent position="popper">
                    {DECISION_CATEGORIES.map((category) => (
                      <SelectItem key={category} value={category}>
                        {categoryLabel(category)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </label>
              <label className="space-y-1 text-xs text-muted-foreground">
                {t('settings.taskConsole.decisions.fieldTitle', 'Title')}
                <Input
                  data-testid="decision-editor-title"
                  value={editor.title}
                  onChange={(event) => onChange({ ...editor, title: event.target.value })}
                  placeholder={t(
                    'settings.taskConsole.decisions.titlePlaceholder',
                    'e.g. Export failure fallback behavior'
                  )}
                />
              </label>
            </div>
            <label className="block space-y-1 text-xs text-muted-foreground">
              {t('settings.taskConsole.decisions.fieldQuestion', 'Question / background')}
              <Input
                data-testid="decision-editor-question"
                value={editor.question}
                onChange={(event) => onChange({ ...editor, question: event.target.value })}
                placeholder={t(
                  'settings.taskConsole.decisions.questionPlaceholder',
                  'What ambiguity or business rule needed confirmation?'
                )}
              />
            </label>
            <label className="block space-y-1 text-xs text-muted-foreground">
              {t('settings.taskConsole.decisions.fieldDecision', 'Confirmed conclusion')}
              <Textarea
                data-testid="decision-editor-decision"
                rows={3}
                value={editor.decision}
                onChange={(event) => onChange({ ...editor, decision: event.target.value })}
                placeholder={t(
                  'settings.taskConsole.decisions.decisionPlaceholder',
                  'Record the final confirmed requirement or rule…'
                )}
              />
            </label>
            <label className="block space-y-1 text-xs text-muted-foreground">
              {t('settings.taskConsole.decisions.fieldRationale', 'Rationale (optional)')}
              <Input
                value={editor.rationale}
                onChange={(event) => onChange({ ...editor, rationale: event.target.value })}
              />
            </label>
          </div>
        ) : null}
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onClose}>
            {t('common.cancel', 'Cancel')}
          </Button>
          <Button
            type="button"
            data-testid="decision-editor-save"
            disabled={saving || !editor?.title.trim() || !editor?.decision.trim()}
            onClick={onSave}
          >
            {saving
              ? t('settings.taskConsole.saving', 'Saving…')
              : t('settings.taskConsole.decisions.saveEntry', 'Save entry')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
