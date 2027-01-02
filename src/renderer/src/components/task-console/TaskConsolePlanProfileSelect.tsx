import { useEffect, useState } from 'react'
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
  profiles: readonly TaskConsoleAgentProfile[] | null
  onChange: (value: string) => void
  disabled?: boolean
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <Select value={profiles ? value : ''} onValueChange={onChange} disabled={disabled || !profiles}>
      <SelectTrigger
        size="sm"
        aria-label={t('settings.taskConsole.planPresetLabel', 'Agent preset')}
        className="w-full"
      >
        <SelectValue
          placeholder={
            profiles
              ? t('settings.taskConsole.planPresetPlaceholder', 'Select an Agent preset')
              : t('settings.taskConsole.planPresetsUnavailable', 'Waiting for available presets')
          }
        />
      </SelectTrigger>
      <SelectContent position="popper">
        {profiles && value && !profiles.some(({ id }) => id === value) ? (
          <SelectItem value={value} disabled>
            {t(
              'settings.taskConsole.planPresetMissing',
              'This preset no longer exists. Select another.'
            )}
          </SelectItem>
        ) : null}
        {profiles?.map(({ id, handle, baseAgent, defaultModel }) => (
          <SelectItem key={id} value={id}>
            @{handle} · {baseAgent} ·{' '}
            {defaultModel || t('settings.taskConsole.planProviderDefault', 'Provider default')}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

export function useTaskConsolePlanProfiles(
  profiles: readonly TaskConsoleAgentProfile[],
  open: boolean
): { result: TaskConsoleAgentProfile[] | string | null; refreshProfiles: () => void } {
  const [profileLoad, setProfileLoad] = useState<{
    source: readonly TaskConsoleAgentProfile[]
    version: number
    result: TaskConsoleAgentProfile[] | string
  } | null>(null)
  const [profileVersion, setProfileVersion] = useState(0)
  const refreshProfiles = (): void => setProfileVersion((version) => version + 1)
  const result =
    profileLoad?.source === profiles && profileLoad.version === profileVersion
      ? profileLoad.result
      : null
  useEffect(() => {
    if (!open) {
      return
    }
    let current = true
    const publish = (result: TaskConsoleAgentProfile[] | string): void => {
      if (current) {
        setProfileLoad({ source: profiles, version: profileVersion, result })
      }
    }
    void window.api.taskConsole.listPlanProfiles().then(publish, (reason: unknown) => {
      publish(reason instanceof Error ? reason.message : String(reason))
    })
    return () => {
      current = false
    }
  }, [open, profiles, profileVersion])
  return { result, refreshProfiles }
}
