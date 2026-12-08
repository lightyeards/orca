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
        label={t('settings.taskConsole.presets', 'Task Console Agent presets')}
        description={t(
          'settings.taskConsole.presetsDescription',
          'Set the defaults for new Task Console conversations. Model changes in a task apply to that conversation.'
        )}
        control={
          <Button type="button" variant="outline" onClick={() => setOpen(true)}>
            {t('settings.taskConsole.manage', 'Manage presets')}
          </Button>
        }
      />
      {open ? <TaskConsoleProfileModal open={open} onClose={() => setOpen(false)} /> : null}
    </SettingsGroup>
  )
}
