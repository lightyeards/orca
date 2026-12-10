import { useTranslate } from '@/i18n/use-translate'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import type { TaskConsoleAgentProfile } from '../../../../shared/task-console/task-console-types'

export function TaskConsolePlanProfileSelect({
  value,
  profiles,
  onChange,
  disabled
}: {
  value: string
  profiles: readonly TaskConsoleAgentProfile[]
  onChange: (value: string) => void
  disabled?: boolean
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <Select value={value} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger
        size="sm"
        aria-label={t('settings.taskConsole.planPresetLabel', 'Agent preset')}
        className="w-full"
      >
        <SelectValue
          placeholder={t('settings.taskConsole.planPresetPlaceholder', 'Select an Agent preset')}
        />
      </SelectTrigger>
      <SelectContent position="popper">
        {value && !profiles.some(({ id }) => id === value) ? (
          <SelectItem value={value} disabled>
            {t(
              'settings.taskConsole.planPresetMissing',
              'This preset no longer exists. Select another.'
            )}
          </SelectItem>
        ) : null}
        {profiles.map(({ id, handle, baseAgent, defaultModel }) => (
          <SelectItem key={id} value={id}>
            @{handle} · {baseAgent} ·{' '}
            {defaultModel || t('settings.taskConsole.planProviderDefault', 'Provider default')}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
