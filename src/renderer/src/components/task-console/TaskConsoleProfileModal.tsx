import { useEffect, useRef, useState } from 'react'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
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
import { useTranslate } from '@/i18n/use-translate'
import {
  resolveProfileQuotaOverride,
  resolveProfileQuotaTier
} from '../../../../shared/task-console/task-console-quota'
import type { TaskConsoleAgentProfile } from '../../../../shared/task-console/task-console-types'
import { TaskConsoleAgentAvatar } from './TaskConsoleAgentAvatar'
import { TaskConsoleProfileEditor } from './TaskConsoleProfileEditor'
import { TaskConsoleProfileOptions } from './TaskConsoleProfileOptions'
import { useTaskConsoleStore } from './task-console-store'

export function TaskConsoleProfileModal({
  open,
  onClose
}: {
  open: boolean
  onClose: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const profiles = useTaskConsoleStore((state) => state.profiles)
  const routingConfig = useTaskConsoleStore((state) => state.routingConfig)
  const endpointGroups = useTaskConsoleStore((state) => state.ccSwitchEndpointGroups)
  const loadProfiles = useTaskConsoleStore((state) => state.loadProfiles)
  const loadCCSwitchEndpointGroups = useTaskConsoleStore(
    (state) => state.loadCCSwitchEndpointGroups
  )
  const saveRoutingConfig = useTaskConsoleStore((state) => state.saveRoutingConfig)
  const [editor, setEditor] = useState<{ profile?: TaskConsoleAgentProfile } | null>(null)
  const editorTrigger = useRef<HTMLButtonElement>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  useEffect(() => {
    if (open) {
      void loadProfiles()
      void loadCCSwitchEndpointGroups()
    }
  }, [loadCCSwitchEndpointGroups, loadProfiles, open])

  const openEditor = (trigger: HTMLButtonElement, profile?: TaskConsoleAgentProfile): void => {
    editorTrigger.current = trigger
    setEditor({ profile })
  }

  const remove = async (profile: TaskConsoleAgentProfile): Promise<void> => {
    setDeleteError(null)
    try {
      await window.api.taskConsole.deleteProfile({ profileId: profile.id })
      await loadProfiles()
    } catch (reason) {
      setDeleteError(reason instanceof Error ? reason.message : String(reason))
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setEditor(null)
          onClose()
        }
      }}
    >
      <DialogContent
        data-testid="task-console-profile-modal"
        scrollable
        className="w-[calc(100%-2rem)] sm:max-w-4xl"
      >
        <DialogHeader>
          <DialogTitle>
            {t('settings.taskConsole.presets', 'Task Console Agent presets')}
          </DialogTitle>
          <DialogDescription>
            {t(
              'settings.taskConsole.presetsDescription',
              'Set the defaults for new Task Console conversations. Model changes in a task apply to that conversation.'
            )}
          </DialogDescription>
        </DialogHeader>
        <div className="flex justify-end">
          <Button
            data-testid="profile-new-btn"
            type="button"
            size="sm"
            variant="outline"
            aria-haspopup="dialog"
            onClick={(event) => openEditor(event.currentTarget)}
          >
            <Plus className="size-4" />
            {t('settings.taskConsole.newPreset', 'New Agent preset')}
          </Button>
        </div>
        {profiles.length > 0 ? (
          <ul className="divide-y divide-border rounded-md border border-border">
            {profiles.map((profile) => {
              const resolvedQuota = resolveProfileQuotaTier(profile, routingConfig, endpointGroups)
              const quotaOverride = resolveProfileQuotaOverride(profile.id, routingConfig)
              return (
                <li
                  key={profile.id}
                  data-testid={`profile-row-${profile.handle}`}
                  className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm"
                >
                  <TaskConsoleAgentAvatar avatar={profile.avatar} />
                  <span className="min-w-0 flex-1 truncate">
                    <span className="font-medium">@{profile.handle}</span> {profile.displayName}
                  </span>
                  {resolvedQuota.tier === 'high' ? (
                    <span className="rounded-full bg-status-success-background px-1.5 py-0.5 text-[10px] font-medium text-status-success">
                      {t('settings.taskConsole.collab.highQuotaBadge', 'High-quota')}
                    </span>
                  ) : null}
                  <span className="truncate text-xs text-muted-foreground">
                    {profile.defaultModel || profile.baseAgent}
                  </span>
                  <Select
                    value={quotaOverride}
                    onValueChange={(value) => {
                      const nextOverrides = { ...routingConfig.profileQuotaOverrides }
                      if (value === 'high' || value === 'standard') {
                        nextOverrides[profile.id] = value
                      } else {
                        delete nextOverrides[profile.id]
                      }
                      void saveRoutingConfig({ profileQuotaOverrides: nextOverrides })
                    }}
                  >
                    <SelectTrigger
                      size="xs"
                      aria-label={t('settings.taskConsole.collab.profileQuota', 'Quota policy')}
                      className="w-28 shrink-0"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent position="popper" align="end">
                      <SelectItem value="inherit">
                        {t('settings.taskConsole.collab.quotaInherit', 'Inherit endpoint')}
                      </SelectItem>
                      <SelectItem value="high">
                        {t('settings.taskConsole.collab.quotaForceHigh', 'High-quota')}
                      </SelectItem>
                      <SelectItem value="standard">
                        {t('settings.taskConsole.collab.quotaForceStandard', 'Standard')}
                      </SelectItem>
                    </SelectContent>
                  </Select>
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    aria-haspopup="dialog"
                    aria-label={t('settings.taskConsole.editPreset', 'Edit Agent preset')}
                    onClick={(event) => openEditor(event.currentTarget, profile)}
                  >
                    <Pencil className="size-4" />
                  </Button>
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    aria-label={t('settings.taskConsole.deletePreset', 'Delete Agent preset')}
                    onClick={() => void remove(profile)}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </li>
              )
            })}
          </ul>
        ) : null}
        {deleteError ? (
          <p role="alert" className="text-sm text-destructive">
            {deleteError}
          </p>
        ) : null}
        {open ? <TaskConsoleProfileOptions /> : null}
        {open && editor ? (
          <TaskConsoleProfileEditor
            profile={editor.profile}
            onClose={() => setEditor(null)}
            onCloseAutoFocus={(event) => {
              const trigger = editorTrigger.current
              if (trigger?.isConnected) {
                event.preventDefault()
                trigger.focus()
              }
            }}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
