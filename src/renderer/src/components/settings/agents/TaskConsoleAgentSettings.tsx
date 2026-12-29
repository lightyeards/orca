import { useState } from 'react'
import { TaskConsoleProfileModal } from '@/components/task-console/TaskConsoleProfileModal'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { SettingsRow } from '../form-controls/SettingsFormControls'
import { SettingsGroup } from '../section-layout/SettingsGroup'

export function TaskConsoleAgentSettings(): React.JSX.Element {
  const t = useTranslate()
  const [open, setOpen] = useState(false)
  return (
    <SettingsGroup>
      <SettingsRow
        id="task-console-agent-presets"
        label={t('settings.taskConsole.settingsTitle', 'Task Console settings')}
        description={t(
          'settings.taskConsole.settingsDescription',
          'Configure Agent presets, default master models, collaboration verification, and global instructions for Task Console.'
        )}
        control={
          <Button type="button" variant="outline" onClick={() => setOpen(true)}>
            {t('settings.taskConsole.openSettingsButton', 'Open settings')}
          </Button>
        }
      />
      {open ? <TaskConsoleProfileModal open={open} onClose={() => setOpen(false)} /> : null}
    </SettingsGroup>
  )
}
