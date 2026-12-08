import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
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
  const [open, setOpen] = useState(false)
  const changeLabel = t('settings.taskConsole.avatarChange', 'Change avatar')

  const renderAvatar = (avatar: string, label: string): React.JSX.Element => (
    <Button
      key={avatar}
      type="button"
      variant="ghost"
      size="icon"
      title={label}
      aria-label={label}
      aria-pressed={value === avatar}
      className="size-9 aria-pressed:bg-accent aria-pressed:ring-1 aria-pressed:ring-inset"
      onClick={() => {
        onPick(avatar)
        setOpen(false)
      }}
    >
      <TaskConsoleAgentAvatar avatar={avatar} className="size-8" />
    </Button>
  )

  return (
    <fieldset className="min-w-0 space-y-2" disabled={disabled}>
      <legend className="mb-1 text-sm">{t('settings.taskConsole.avatar', 'Avatar')}</legend>
      <Popover open={open && !disabled} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            disabled={disabled}
            className="group/avatar h-auto w-full justify-start gap-2 px-2 py-1.5 text-xs"
          >
            <TaskConsoleAgentAvatar avatar={value} className="size-8" />
            <span className="truncate">{changeLabel}</span>
            <ChevronDown
              aria-hidden="true"
              className="ml-auto size-4 group-data-[state=open]/avatar:rotate-180"
            />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          data-testid="task-console-avatar-popup"
          aria-label={changeLabel}
          align="start"
          collisionPadding={12}
          tone="menu"
          className="popover-scroll-content scrollbar-sleek scrollbar-sleek-persistent w-72 max-w-(--radix-popover-content-available-width) space-y-3 p-3"
        >
          <div className="space-y-1">
            <p className="text-2xs font-medium text-muted-foreground">
              {t('settings.taskConsole.avatarMascots', 'Mascot avatars')}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {TASK_CONSOLE_MASCOT_AVATARS.map((avatar, index) =>
                renderAvatar(
                  avatar,
                  `${t('settings.taskConsole.avatarBuiltin', 'Built-in avatar')} ${index + 1}`
                )
              )}
            </div>
          </div>
          <div className="space-y-1">
            <p className="text-2xs font-medium text-muted-foreground">
              {t('settings.taskConsole.avatarAgents', 'Agent icons')}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {TASK_CONSOLE_AGENT_AVATARS.map((avatar) => {
                const agent = avatar.slice(AGENT_AVATAR_PREFIX.length) as TuiAgent
                return renderAvatar(avatar, TUI_AGENT_DISPLAY_NAMES[agent])
              })}
            </div>
          </div>
          <label className="block text-xs text-muted-foreground">
            {t('settings.taskConsole.avatarUpload', 'Upload a local image')}
            <Input
              type="file"
              accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
              className="mt-1 h-auto w-full p-1 text-xs"
              onChange={(event) => {
                const file = event.target.files?.[0]
                event.target.value = ''
                if (file) {
                  onUpload(file)
                  setOpen(false)
                }
              }}
            />
          </label>
        </PopoverContent>
      </Popover>
      {readingAvatar ? (
        <span role="status" className="block text-xs text-muted-foreground">
          {t('settings.taskConsole.avatarReading', 'Reading image…')}
        </span>
      ) : null}
      {avatarError ? (
        <span role="alert" className="block text-xs text-destructive">
          {t(
            'settings.taskConsole.avatarInvalid',
            'Choose a supported image under 10 MB and at least 128 × 128 pixels.'
          )}
        </span>
      ) : null}
    </fieldset>
  )
}
