import { useEffect, useRef, useState } from 'react'
import { Bot, FileText, Pencil, Plus, SlidersHorizontal, Trash2, Zap } from 'lucide-react'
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
import { cn } from '@/lib/class-names'
import {
  resolveProfileQuotaOverride,
  resolveProfileQuotaTier
} from '../../../../shared/task-console/task-console-quota'
import type { TaskConsoleAgentProfile } from '../../../../shared/task-console/task-console-types'
import { TaskConsoleAgentAvatar } from './TaskConsoleAgentAvatar'
import { TaskConsoleCollaborationSettings } from './TaskConsoleCollaborationSettings'
import { TaskConsoleProfileEditor } from './TaskConsoleProfileEditor'
import { TaskConsoleProfileOptions } from './TaskConsoleProfileOptions'
import { useTaskConsoleStore } from './task-console-store'

type SettingsTabId = 'presets' | 'defaults' | 'collab' | 'prompt'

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
  const [activeTab, setActiveTab] = useState<SettingsTabId>('presets')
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

  const enabledEndpointCount = routingConfig.highQuotaEndpoints?.length ?? 0
  const navItems: {
    id: SettingsTabId
    label: string
    icon: React.JSX.Element
    badge?: string
  }[] = [
    {
      id: 'presets',
      label: t('settings.taskConsole.settingsNav.presets', 'Agent presets'),
      icon: <Bot className="size-4 shrink-0" aria-hidden="true" />,
      badge: String(profiles.length)
    },
    {
      id: 'defaults',
      label: t('settings.taskConsole.settingsNav.defaults', 'Defaults & setup'),
      icon: <SlidersHorizontal className="size-4 shrink-0" aria-hidden="true" />
    },
    {
      id: 'collab',
      label: t('settings.taskConsole.settingsNav.collab', 'High-quota & collab'),
      icon: <Zap className="size-4 shrink-0" aria-hidden="true" />,
      ...(enabledEndpointCount > 0
        ? {
            badge: t('settings.taskConsole.settingsNav.enabledCount', '{{count}} on', {
              count: enabledEndpointCount
            })
          }
        : {})
    },
    {
      id: 'prompt',
      label: t('settings.taskConsole.settingsNav.prompt', 'Global instructions'),
      icon: <FileText className="size-4 shrink-0" aria-hidden="true" />
    }
  ]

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
        surface="panel"
        className="flex h-[min(680px,84vh)] w-[calc(100%-2rem)] flex-col overflow-hidden sm:max-w-4xl"
      >
        <div className="shrink-0 border-b border-border px-5 py-3.5">
          <DialogHeader>
            <DialogTitle>
              {t('settings.taskConsole.settingsTitle', 'Task Console settings')}
            </DialogTitle>
            <DialogDescription>
              {t(
                'settings.taskConsole.settingsModalDescription',
                'Manage Agent presets, default master and setup options, high-quota collaboration policies, and global instructions.'
              )}
            </DialogDescription>
          </DialogHeader>
        </div>

        <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
          <nav
            role="tablist"
            aria-label={t('settings.taskConsole.settingsNav.label', 'Settings sections')}
            className="flex shrink-0 flex-row gap-1 overflow-x-auto border-b border-border bg-muted/30 p-2.5 sm:w-52 sm:flex-col sm:border-r sm:border-b-0"
          >
            <div className="hidden px-2.5 pt-1 pb-1.5 text-[11px] font-medium text-muted-foreground sm:block">
              {t('settings.taskConsole.settingsNav.groupTitle', 'Sections')}
            </div>
            {navItems.map((item) => {
              const active = activeTab === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-testid={`task-console-settings-tab-${item.id}`}
                  onClick={() => setActiveTab(item.id)}
                  className={cn(
                    'flex shrink-0 items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    active
                      ? 'bg-accent font-semibold text-foreground'
                      : 'text-muted-foreground hover:bg-accent/50 hover:text-foreground'
                  )}
                >
                  {item.icon}
                  <span className="min-w-0 flex-1 truncate">{item.label}</span>
                  {item.badge ? (
                    <span
                      className={cn(
                        'shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-medium',
                        active ? 'bg-background text-foreground' : 'bg-muted text-muted-foreground'
                      )}
                    >
                      {item.badge}
                    </span>
                  ) : null}
                </button>
              )
            })}
            <p className="mt-auto hidden border-t border-border/70 px-2.5 pt-3 text-[11px] leading-relaxed text-muted-foreground sm:block">
              {t(
                'settings.taskConsole.settingsNav.hint',
                'Each section saves independently without affecting other settings.'
              )}
            </p>
          </nav>

          <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-background">
            {activeTab === 'presets' ? (
              <>
                <div className="scrollbar-sleek min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-0.5">
                      <h3 className="text-sm font-semibold text-foreground">
                        {t(
                          'settings.taskConsole.settingsNav.presetsHeading',
                          'Agent presets ({{count}})',
                          { count: profiles.length }
                        )}
                      </h3>
                      <p className="text-xs text-muted-foreground">
                        {t(
                          'settings.taskConsole.presetsDescription',
                          'Set the defaults for new Task Console conversations. Model changes in a task apply to that conversation.'
                        )}
                      </p>
                    </div>
                    <Button
                      data-testid="profile-new-btn"
                      type="button"
                      size="sm"
                      aria-haspopup="dialog"
                      onClick={(event) => openEditor(event.currentTarget)}
                    >
                      <Plus className="size-4" />
                      {t('settings.taskConsole.newPreset', 'New Agent preset')}
                    </Button>
                  </div>

                  {profiles.length > 0 ? (
                    <ul className="divide-y divide-border rounded-lg border border-border">
                      {profiles.map((profile) => {
                        const resolvedQuota = resolveProfileQuotaTier(
                          profile,
                          routingConfig,
                          endpointGroups
                        )
                        const quotaOverride = resolveProfileQuotaOverride(profile.id, routingConfig)
                        return (
                          <li
                            key={profile.id}
                            data-testid={`profile-row-${profile.handle}`}
                            className="flex flex-wrap items-center gap-3 px-3.5 py-2.5 text-sm"
                          >
                            <div className="flex size-8 shrink-0 items-center justify-center rounded-md border border-border bg-muted/40">
                              <TaskConsoleAgentAvatar avatar={profile.avatar} className="size-5" />
                            </div>
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-mono text-xs font-semibold text-foreground">
                                  @{profile.handle}
                                </span>
                                <span className="truncate text-xs text-foreground/90">
                                  {profile.displayName}
                                </span>
                                {resolvedQuota.tier === 'high' ? (
                                  <span className="rounded-full bg-status-success-background px-1.5 py-0.5 text-[10px] font-medium text-status-success">
                                    {t('settings.taskConsole.collab.highQuotaBadge', 'High-quota')}
                                  </span>
                                ) : null}
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                                <span className="truncate font-mono">
                                  {profile.defaultModel || profile.baseAgent}
                                </span>
                                <span>
                                  · {t('settings.taskConsole.agent', 'Base Agent')}:{' '}
                                  {profile.baseAgent}
                                </span>
                              </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-1">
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
                                  aria-label={t(
                                    'settings.taskConsole.collab.profileQuota',
                                    'Quota policy'
                                  )}
                                  className="w-28 shrink-0"
                                >
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent position="popper" align="end">
                                  <SelectItem value="inherit">
                                    {t(
                                      'settings.taskConsole.collab.quotaInherit',
                                      'Inherit endpoint'
                                    )}
                                  </SelectItem>
                                  <SelectItem value="high">
                                    {t('settings.taskConsole.collab.quotaForceHigh', 'High-quota')}
                                  </SelectItem>
                                  <SelectItem value="standard">
                                    {t(
                                      'settings.taskConsole.collab.quotaForceStandard',
                                      'Standard'
                                    )}
                                  </SelectItem>
                                </SelectContent>
                              </Select>
                              <Button
                                type="button"
                                size="icon-sm"
                                variant="ghost"
                                aria-haspopup="dialog"
                                aria-label={t(
                                  'settings.taskConsole.editPreset',
                                  'Edit Agent preset'
                                )}
                                onClick={(event) => openEditor(event.currentTarget, profile)}
                              >
                                <Pencil className="size-4" />
                              </Button>
                              <Button
                                type="button"
                                size="icon-sm"
                                variant="ghost"
                                aria-label={t(
                                  'settings.taskConsole.deletePreset',
                                  'Delete Agent preset'
                                )}
                                onClick={() => void remove(profile)}
                              >
                                <Trash2 className="size-4" />
                              </Button>
                            </div>
                          </li>
                        )
                      })}
                    </ul>
                  ) : (
                    <div className="rounded-lg border border-dashed border-border p-8 text-center text-xs text-muted-foreground">
                      {t(
                        'settings.taskConsole.settingsNav.emptyPresets',
                        'No custom Agent presets yet. Create one to call it with @handle in Task Console.'
                      )}
                    </div>
                  )}

                  {deleteError ? (
                    <p role="alert" className="text-xs text-destructive">
                      {deleteError}
                    </p>
                  ) : null}
                </div>
                <div className="flex shrink-0 items-center justify-between gap-2 border-t border-border bg-muted/20 px-5 py-2.5 text-[11px] text-muted-foreground">
                  <span>
                    {t(
                      'settings.taskConsole.settingsNav.presetsFooterHint',
                      'Quota policy changes apply immediately.'
                    )}
                  </span>
                </div>
              </>
            ) : null}

            {open && activeTab === 'defaults' ? (
              <TaskConsoleProfileOptions section="defaults" />
            ) : null}
            {open && activeTab === 'collab' ? <TaskConsoleCollaborationSettings /> : null}
            {open && activeTab === 'prompt' ? <TaskConsoleProfileOptions section="prompt" /> : null}
          </div>
        </div>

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
