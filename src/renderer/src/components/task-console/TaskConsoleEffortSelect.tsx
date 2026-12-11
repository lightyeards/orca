import { useId } from 'react'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { useTranslate } from '@/i18n/use-translate'
import { nativeChatSessionChoiceLabel } from '../../../../shared/native-chat/input/session-options/native-chat-session-option-labels'
import { sayNativeChatSessionOptionTranslated } from '@/components/native-chat/session/options/controls/native-chat-session-option-labels-text'
import type { AgentSessionOptionChoice } from '../../../../shared/agent-session/agent-session-wire'

const DEFAULT = 'provider-default'
const EFFORT_PREFIX = 'effort:'

export function TaskConsoleEffortSelect({
  choices,
  value,
  onChange,
  disabled,
  compact,
  sessionDefault,
  missingHint
}: {
  choices: readonly AgentSessionOptionChoice[]
  value: string
  onChange: (next: string) => void
  disabled?: boolean
  compact?: boolean
  sessionDefault?: boolean
  missingHint?: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const id = useId()
  const label = t('settings.taskConsole.effort', 'Reasoning effort')
  return (
    <div className={compact ? 'min-w-0' : 'min-w-0 space-y-1.5'}>
      {!compact ? (
        <Label htmlFor={id} variant="control">
          {label}
        </Label>
      ) : null}
      <Select
        value={choices.some((choice) => choice.value === value) ? EFFORT_PREFIX + value : DEFAULT}
        disabled={disabled || !choices.length}
        onValueChange={(selected) =>
          onChange(selected === DEFAULT ? '' : selected.slice(EFFORT_PREFIX.length))
        }
      >
        <SelectTrigger
          id={id}
          aria-label={compact ? label : undefined}
          size={compact ? 'xs' : 'default'}
          className="w-full min-w-0"
          data-testid="task-console-effort-select"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent align="start" position="popper">
          <SelectItem value={DEFAULT}>
            {sessionDefault
              ? t('settings.taskConsole.effortSessionDefault', 'Use session settings')
              : t('settings.taskConsole.effortProviderDefault', 'Use provider default')}
          </SelectItem>
          {choices.map((choice) => (
            <SelectItem
              key={choice.value}
              value={EFFORT_PREFIX + choice.value}
              description={choice.description}
            >
              {nativeChatSessionChoiceLabel(choice, sayNativeChatSessionOptionTranslated, 'effort')}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {!compact && missingHint && !choices.length ? (
        <p className="text-xs text-muted-foreground">
          {t(
            'settings.taskConsole.effortNotListed',
            'This source did not report reasoning levels for the selected model.'
          )}
        </p>
      ) : null}
    </div>
  )
}
