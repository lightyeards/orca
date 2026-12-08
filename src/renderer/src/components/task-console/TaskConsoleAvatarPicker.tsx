import { ChevronDown } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { useTranslate } from '@/i18n/use-translate'
import type { TuiAgent } from '../../../../shared/agent-launch/catalog/tui-agent'
import { TUI_AGENT_DISPLAY_NAMES } from '../../../../shared/agent-launch/catalog/tui-agent-display-names'
import {
  TASK_CONSOLE_AGENT_AVATARS,
  TASK_CONSOLE_MASCOT_AVATARS
} from '../../../../shared/task-console/task-console-avatar'
import { TaskConsoleAgentAvatar } from './TaskConsoleAgentAvatar'

const AGENT_AVATAR_PREFIX = 'agent:'

export function TaskConsoleAvatarPicker({
  value,
  disabled,
  readingAvatar,
  avatarError,
  onPick,
  onUpload
}: {
  value: string
  disabled: boolean
  readingAvatar: boolean
  avatarError: boolean
  onPick: (avatar: string) => void
  onUpload: (file: File) => void
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <fieldset className="space-y-2" disabled={disabled}>
      <legend className="mb-1 text-sm">{t('settings.taskConsole.avatar', 'Avatar')}</legend>
      <details className="group/avatar w-full rounded-md border border-border">
        <summary className="flex cursor-pointer list-none items-center gap-2 px-2 py-1.5 text-xs font-medium focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
          <TaskConsoleAgentAvatar avatar={value} className="size-8" />
          {t('settings.taskConsole.avatarChange', 'Change avatar')}
          <ChevronDown aria-hidden="true" className="ml-auto size-4 group-open/avatar:rotate-180" />
        </summary>
        <div className="space-y-3 border-t border-border p-2">
          <div className="space-y-1">
            <p className="text-[11px] font-medium text-muted-foreground">
              {t('settings.taskConsole.avatarMascots', 'Mascot avatars')}
            </p>
            <div className="flex flex-wrap items-center gap-1.5">
              {TASK_CONSOLE_MASCOT_AVATARS.map((avatar, index) => (
                <label key={avatar} className="cursor-pointer">
                  <input
                    type="radio"
                    name="task-console-avatar"
                    aria-label={`${t('settings.taskConsole.avatarBuiltin', 'Built-in avatar')} ${index + 1}`}
                    checked={value === avatar}
                    onChange={() => onPick(avatar)}
                    className="peer sr-only"
                  />
                  <TaskConsoleAgentAvatar
                    avatar={avatar}
                    className="size-8 border-2 border-transparent peer-checked:border-primary peer-focus-visible:ring-2 peer-focus-visible:ring-ring"
                  />
                </label>
              ))}
            </div>
          </div>
          <div className="space-y-1">
            <p className="text-[11px] font-medium text-muted-foreground">
              {t('settings.taskConsole.avatarAgents', 'Agent icons')}
            </p>
            <div className="flex flex-wrap items-center gap-1.5">
              {TASK_CONSOLE_AGENT_AVATARS.map((avatar) => {
                const agent = avatar.slice(AGENT_AVATAR_PREFIX.length) as TuiAgent
                const label = TUI_AGENT_DISPLAY_NAMES[agent]
                return (
                  <label key={avatar} className="cursor-pointer" title={label}>
                    <input
                      type="radio"
                      name="task-console-avatar"
                      aria-label={label}
                      checked={value === avatar}
                      onChange={() => onPick(avatar)}
                      className="peer sr-only"
                    />
                    <TaskConsoleAgentAvatar
                      avatar={avatar}
                      className="size-8 border-2 border-transparent peer-checked:border-primary peer-focus-visible:ring-2 peer-focus-visible:ring-ring"
                    />
                  </label>
                )
              })}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="min-w-0 max-w-full text-xs text-muted-foreground">
              {t('settings.taskConsole.avatarUpload', 'Upload a local image')}
              <Input
                type="file"
                accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
                className="mt-1 h-auto w-full max-w-56 p-1 text-xs"
                onChange={(event) => {
                  const file = event.target.files?.[0]
                  event.target.value = ''
                  if (file) {
                    onUpload(file)
                  }
                }}
              />
            </label>
            {readingAvatar ? (
              <span role="status" className="text-xs text-muted-foreground">
                {t('settings.taskConsole.avatarReading', 'Reading image…')}
              </span>
            ) : null}
            {avatarError ? (
              <span role="alert" className="text-xs text-destructive">
                {t(
                  'settings.taskConsole.avatarInvalid',
                  'Choose a supported image under 10 MB and at least 128 × 128 pixels.'
                )}
              </span>
            ) : null}
          </div>
        </div>
      </details>
    </fieldset>
  )
}
