import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { useTranslate } from '@/i18n/use-translate'
import { validateTaskConsoleEnvOverrides } from '../../../../shared/task-console/task-console-env-overrides'
import type { TaskConsoleAgentProfile } from '../../../../shared/task-console/task-console-types'
import { TaskConsoleAgentAvatar } from './TaskConsoleAgentAvatar'
import { TaskConsoleAvatarPicker } from './TaskConsoleAvatarPicker'
import { taskConsoleAvatarFromFile } from './task-console-avatar-upload'
import { DEFAULT_CONSOLE_AGENTS } from './task-console-dispatcher'
import {
  presetDraft,
  TaskConsoleProfileOptions,
  type PresetDraft
} from './TaskConsoleProfileOptions'
import { useTaskConsoleStore } from './task-console-store'
import {
  TaskConsoleCredentialSettings,
  taskConsoleCredentialOverrides
} from './TaskConsoleCredentialSettings'

const EFFORTS = ['low', 'medium', 'high', 'max'] as const
const SELECT_STYLE = 'h-9 rounded-md border border-input bg-background px-2 text-sm'

export function TaskConsoleProfileModal({
  open,
  onClose
}: {
  open: boolean
  onClose: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const profiles = useTaskConsoleStore((state) => state.profiles)
  const loadProfiles = useTaskConsoleStore((state) => state.loadProfiles)
  const [draft, setDraft] = useState(presetDraft)
  const avatarReadId = useRef(0)
  const [readingAvatar, setReadingAvatar] = useState(false)
  const [avatarError, setAvatarError] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (open) {
      void loadProfiles()
    }
  }, [loadProfiles, open])

  const cancelAvatarRead = (): void => {
    avatarReadId.current += 1
    setReadingAvatar(false)
    setAvatarError(false)
  }

  const selectProfile = (profile?: TaskConsoleAgentProfile): void => {
    cancelAvatarRead()
    setDraft(presetDraft(profile))
    setError(null)
  }
  const patch = (value: Partial<PresetDraft>): void =>
    setDraft((current) => ({ ...current, ...value }))
  const showError = (reason: unknown): void =>
    setError(reason instanceof Error ? reason.message : String(reason))

  const uploadAvatar = async (file: File): Promise<void> => {
    const id = ++avatarReadId.current
    setReadingAvatar(true)
    setAvatarError(false)
    try {
      const avatar = await taskConsoleAvatarFromFile(file)
      if (avatarReadId.current === id) {
        patch({ avatar })
      }
    } catch {
      if (avatarReadId.current === id) {
        setAvatarError(true)
      }
    } finally {
      if (avatarReadId.current === id) {
        setReadingAvatar(false)
      }
    }
  }

  const save = async (event: FormEvent): Promise<void> => {
    event.preventDefault()
    const api = window.api?.taskConsole
    if (!api || saving || readingAvatar) {
      return
    }
    setError(null)
    const {
      id,
      credentialMode,
      baseUrl,
      apiKey,
      authToken,
      configDir,
      ccSwitchProvider,
      promptMdPath,
      ...fields
    } = draft
    if (
      fields.baseAgent === 'claude' &&
      credentialMode === 'cc-switch' &&
      !ccSwitchProvider.trim()
    ) {
      setError(t('settings.taskConsole.credentialsPickProvider', 'Select a provider'))
      return
    }
    const defaultModel = fields.defaultModel.trim()
    const envOverrides = taskConsoleCredentialOverrides(fields.baseAgent, defaultModel, {
      credentialMode,
      ccSwitchProvider,
      baseUrl,
      apiKey,
      authToken,
      configDir
    })
    const validationError = validateTaskConsoleEnvOverrides(fields.baseAgent, envOverrides)
    if (validationError) {
      setError(validationError)
      return
    }
    setSaving(true)
    try {
      const input = {
        ...fields,
        displayName: fields.displayName.trim() || fields.handle,
        defaultModel,
        promptMdPath: promptMdPath.trim() || null,
        envOverrides
      }
      const saved = id
        ? await api.updateProfile({ profileId: id, patch: input })
        : await api.createProfile(input)
      if (saved) {
        await loadProfiles()
        selectProfile(saved)
      } else {
        setError(t('settings.taskConsole.profileMissing', 'This Agent preset was removed.'))
      }
    } catch (reason) {
      showError(reason)
    }
    setSaving(false)
  }

  const remove = async (profile: TaskConsoleAgentProfile): Promise<void> => {
    try {
      await window.api.taskConsole.deleteProfile({ profileId: profile.id })
      if (draft.id === profile.id) {
        selectProfile()
      }
      await loadProfiles()
    } catch (reason) {
      showError(reason)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          cancelAvatarRead()
          onClose()
        }
      }}
    >
      <DialogContent
        data-testid="task-console-profile-modal"
        scrollable
        busy={saving}
        className="sm:max-w-2xl"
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
        {profiles.length > 0 ? (
          <ul className="divide-y divide-border rounded-md border border-border">
            {profiles.map((profile) => (
              <li
                key={profile.id}
                data-testid={`profile-row-${profile.handle}`}
                className="flex items-center gap-2 px-3 py-2 text-sm"
              >
                <TaskConsoleAgentAvatar avatar={profile.avatar} />
                <span className="min-w-0 flex-1 truncate">
                  <span className="font-medium">@{profile.handle}</span> {profile.displayName}
                </span>
                <span className="truncate text-xs text-muted-foreground">
                  {profile.defaultModel || profile.baseAgent}
                </span>
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  aria-label={t('settings.taskConsole.editPreset', 'Edit Agent preset')}
                  onClick={() => selectProfile(profile)}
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
            ))}
          </ul>
        ) : null}
        <form onSubmit={(event) => void save(event)} className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-sm font-medium">
              {draft.id
                ? t('settings.taskConsole.editPreset', 'Edit Agent preset')
                : t('settings.taskConsole.newPreset', 'New Agent preset')}
            </h3>
            {draft.id ? (
              <Button type="button" size="sm" variant="outline" onClick={() => selectProfile()}>
                <Plus className="size-4" />
                {t('settings.taskConsole.newPreset', 'New Agent preset')}
              </Button>
            ) : null}
          </div>
          <TaskConsoleAvatarPicker
            key={draft.id ?? 'new'}
            value={draft.avatar}
            readingAvatar={readingAvatar}
            avatarError={avatarError}
            disabled={saving}
            onPick={(avatar) => {
              cancelAvatarRead()
              patch({ avatar })
            }}
            onUpload={(file) => void uploadAvatar(file)}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1.5 text-sm">
              {t('settings.taskConsole.handle', 'Agent handle')}
              <Input
                data-testid="profile-handle-input"
                required
                pattern="[A-Za-z][A-Za-z0-9_\-]*"
                readOnly={Boolean(draft.id)}
                value={draft.handle}
                onChange={(e) => patch({ handle: e.target.value })}
                placeholder="claude1"
              />
            </label>
            <label className="grid gap-1.5 text-sm">
              {t('settings.taskConsole.displayName', 'Display name')}
              <Input
                data-testid="profile-name-input"
                value={draft.displayName}
                onChange={(e) => patch({ displayName: e.target.value })}
              />
            </label>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1.5 text-sm">
              {t('settings.taskConsole.agent', 'Base Agent')}
              <select
                data-testid="profile-base-agent-select"
                className={SELECT_STYLE}
                value={draft.baseAgent}
                onChange={(e) => patch({ baseAgent: e.target.value })}
              >
                {Array.from(new Set([draft.baseAgent, ...DEFAULT_CONSOLE_AGENTS])).map((agent) => (
                  <option key={agent}>{agent}</option>
                ))}
              </select>
            </label>
            <label className="grid gap-1.5 text-sm">
              {t('settings.taskConsole.model', 'Default model')}
              <Input
                data-testid="profile-model-input"
                value={draft.defaultModel}
                onChange={(e) => patch({ defaultModel: e.target.value })}
              />
            </label>
            <label className="grid gap-1.5 text-sm">
              {t('settings.taskConsole.effort', 'Reasoning effort')}
              <select
                className={SELECT_STYLE}
                value={draft.effort}
                onChange={(e) =>
                  patch({ effort: EFFORTS.find((effort) => effort === e.target.value) ?? 'high' })
                }
              >
                <option value="low">{t('settings.taskConsole.effortLow', 'Low')}</option>
                <option value="medium">{t('settings.taskConsole.effortMedium', 'Medium')}</option>
                <option value="high">{t('settings.taskConsole.effortHigh', 'High')}</option>
                <option value="max">{t('settings.taskConsole.effortMax', 'Max')}</option>
              </select>
            </label>
            <label className="grid gap-1.5 text-sm">
              {t('settings.taskConsole.permissions', 'Master session permissions')}
              <select
                className={SELECT_STYLE}
                value={draft.permissionMode}
                onChange={(e) =>
                  patch({
                    permissionMode:
                      e.target.value === 'full' || e.target.value === 'auto'
                        ? e.target.value
                        : 'default'
                  })
                }
              >
                <option value="default">
                  {t('settings.taskConsole.permissionDefault', 'Use Agent settings')}
                </option>
                <option value="auto">
                  {t('settings.taskConsole.permissionAuto', 'Approve routine actions')}
                </option>
                <option value="full">
                  {t('settings.taskConsole.permissionFull', 'Full access')}
                </option>
              </select>
            </label>
          </div>
          <TaskConsoleCredentialSettings agent={draft.baseAgent} draft={draft} change={patch} />
          <label className="grid gap-1.5 text-sm">
            {t('settings.taskConsole.instructionsFile', 'Instructions file')}
            <Input
              data-testid="profile-prompt-md-path-input"
              value={draft.promptMdPath}
              onChange={(e) => patch({ promptMdPath: e.target.value })}
            />
          </label>
          <label className="grid gap-1.5 text-sm">
            {t('settings.taskConsole.instructions', 'Role instructions')}
            <Textarea
              value={draft.systemPrompt}
              onChange={(e) => patch({ systemPrompt: e.target.value })}
            />
          </label>
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
          <div className="flex justify-end">
            <Button
              data-testid="profile-save-btn"
              type="submit"
              disabled={saving || readingAvatar || !draft.handle.trim()}
            >
              {saving
                ? t('settings.taskConsole.saving', 'Saving…')
                : t('settings.taskConsole.save', 'Save Agent preset')}
            </Button>
          </div>
        </form>
        {open ? <TaskConsoleProfileOptions /> : null}
      </DialogContent>
    </Dialog>
  )
}
