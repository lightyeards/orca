import { useState, type ReactNode } from 'react'
import { Check, ChevronLeft, ChevronRight, ChevronUp } from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useTranslate } from '@/i18n/use-translate'
import { nativeChatSessionChoiceLabel } from '../../../../shared/native-chat/input/session-options/native-chat-session-option-labels'
import { sayNativeChatSessionOptionTranslated } from '@/components/native-chat/session/options/controls/native-chat-session-option-labels-text'
import type { TaskConsoleGroup } from '../../../../shared/task-console/task-console-types'
import { DEFAULT_CONSOLE_AGENTS } from './task-console-dispatcher'
import { TaskConsoleAgentAvatar } from './TaskConsoleAgentAvatar'
import { supportedTaskConsoleEffort } from './task-console-effort-catalog'
import { updateMasterConfig } from './task-console-master-config'
import { useTaskConsoleStore } from './task-console-store'
import { useTaskConsoleMasterOptions } from './use-task-console-master-options'

type PickerView = 'root' | 'agent' | 'model' | 'effort'

function MenuRow({
  testId,
  label,
  value,
  disabled,
  onClick
}: {
  testId: string
  label: string
  value: string
  disabled?: boolean
  onClick: () => void
}): React.JSX.Element {
  return (
    <button
      data-testid={testId}
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="flex w-full items-center justify-between gap-3 rounded-md px-2.5 py-2 text-left hover:bg-accent disabled:pointer-events-none disabled:opacity-50"
    >
      <span className="shrink-0 font-medium text-foreground">{label}</span>
      <span className="flex min-w-0 items-center gap-1 text-muted-foreground">
        <span className="truncate">{value}</span>
        <ChevronRight className="size-3.5 shrink-0" />
      </span>
    </button>
  )
}

function SubMenu({
  title,
  onBack,
  children
}: {
  title: string
  onBack: () => void
  children: ReactNode
}): React.JSX.Element {
  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        onClick={onBack}
        className="flex items-center gap-1 rounded-md px-2 py-1.5 font-medium text-foreground hover:bg-accent"
      >
        <ChevronLeft className="size-3.5" />
        <span>{title}</span>
      </button>
      <div className="scrollbar-sleek max-h-64 space-y-0.5 overflow-y-auto">{children}</div>
    </div>
  )
}

function OptionItem({
  selected,
  disabled,
  onClick,
  children
}: {
  selected: boolean
  disabled?: boolean
  onClick: () => void
  children: ReactNode
}): React.JSX.Element {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left hover:bg-accent disabled:opacity-50"
    >
      <span className="flex min-w-0 items-center gap-1.5 text-foreground">{children}</span>
      {selected ? <Check className="size-3.5 shrink-0 text-primary" /> : null}
    </button>
  )
}

export function TaskConsoleMasterModelPicker({
  group
}: {
  group: TaskConsoleGroup
}): React.JSX.Element {
  const t = useTranslate()
  const profiles = useTaskConsoleStore((s) => s.profiles)
  const setError = useTaskConsoleStore((s) => s.setError)
  const [open, setOpen] = useState(false)
  const [view, setView] = useState<PickerView>('root')
  const [saving, setSaving] = useState(false)

  const { selection, models, effortChoices, effortsForModel, loadingModels, providerDefaultModel } =
    useTaskConsoleMasterOptions(group, profiles)

  const activeModelItem = models.find((item) => item.id === selection.model)
  const modelDisplay =
    activeModelItem?.label ||
    selection.model ||
    providerDefaultModel ||
    (selection.profile ? `@${selection.profile.handle}` : selection.baseAgent)
  const activeEffortChoice = effortChoices.find((choice) => choice.value === selection.effort)
  const effortDisplay = activeEffortChoice
    ? nativeChatSessionChoiceLabel(
        activeEffortChoice,
        sayNativeChatSessionOptionTranslated,
        'effort'
      )
    : selection.effort || ''

  const runUpdate = async (
    patch: Omit<Parameters<typeof updateMasterConfig>[0], 'group' | 'profiles'>
  ): Promise<void> => {
    if (saving) {
      return
    }
    setSaving(true)
    setError(null)
    try {
      await updateMasterConfig({ group, profiles, ...patch })
      setView('root')
    } catch (error) {
      setError(error instanceof Error ? error.message : String(error))
    } finally {
      setSaving(false)
    }
  }

  const handleOpenChange = (nextOpen: boolean): void => {
    setOpen(nextOpen)
    if (!nextOpen) {
      setView('root')
    }
  }

  const masterLabel = selection.profile ? `@${selection.profile.handle}` : selection.baseAgent
  const defaultOptionLabel = t('settings.taskConsole.composer.followDefault', 'Provider default')
  const unsupportedLabel = t('settings.taskConsole.composer.effortUnsupported', 'Not supported')

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <button
          data-testid="task-console-master-model-trigger"
          type="button"
          disabled={saving}
          title={`${masterLabel}${selection.model ? ` · ${selection.model}` : ''}`}
          className="flex max-w-60 items-center gap-1.5 rounded-md px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-50"
        >
          {selection.profile ? (
            <TaskConsoleAgentAvatar avatar={selection.profile.avatar} className="size-4 shrink-0" />
          ) : null}
          <span className="truncate font-medium text-foreground">{modelDisplay}</span>
          {effortDisplay ? (
            <span className="shrink-0 text-[11px] text-muted-foreground">{effortDisplay}</span>
          ) : null}
          <ChevronUp
            className={`size-3.5 shrink-0 text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`}
          />
        </button>
      </PopoverTrigger>

      <PopoverContent
        data-testid="task-console-master-model-popover"
        side="top"
        align="end"
        tone="menu"
        wheelScroll
        className="w-72"
      >
        <div className="p-1.5 text-xs">
          {view === 'root' ? (
            <div className="flex flex-col gap-0.5">
              <MenuRow
                testId="task-console-master-row-agent"
                label={t('settings.taskConsole.composer.masterAgentLabel', 'Master')}
                value={masterLabel}
                disabled={saving}
                onClick={() => setView('agent')}
              />
              <MenuRow
                testId="task-console-master-row-model"
                label={t('settings.taskConsole.composer.modelLabel', 'Model')}
                value={activeModelItem?.label || selection.model || defaultOptionLabel}
                disabled={saving}
                onClick={() => setView('model')}
              />
              <MenuRow
                testId="task-console-master-row-effort"
                label={t('settings.taskConsole.composer.effortLabel', 'Reasoning effort')}
                value={
                  effortChoices.length === 0
                    ? unsupportedLabel
                    : effortDisplay || defaultOptionLabel
                }
                disabled={saving || effortChoices.length === 0}
                onClick={() => setView('effort')}
              />
            </div>
          ) : null}

          {view === 'agent' ? (
            <SubMenu
              title={t('settings.taskConsole.composer.selectMasterAgent', 'Select master')}
              onBack={() => setView('root')}
            >
              {profiles.length > 0 ? (
                <>
                  <div className="px-2 pt-1 text-[10px] font-medium text-muted-foreground">
                    {t('settings.taskConsole.groupForm.masterPreset', 'Master preset')}
                  </div>
                  {profiles.map((profile) => (
                    <OptionItem
                      key={profile.id}
                      selected={group.masterAgent === profile.handle}
                      disabled={saving}
                      onClick={() =>
                        void runUpdate({
                          masterAgent: profile.handle,
                          masterModel: null,
                          masterEffort: null
                        })
                      }
                    >
                      <TaskConsoleAgentAvatar avatar={profile.avatar} className="size-4 shrink-0" />
                      <span className="truncate font-medium">@{profile.handle}</span>
                      {profile.defaultModel ? (
                        <span className="truncate text-[11px] text-muted-foreground">
                          {profile.defaultModel}
                        </span>
                      ) : null}
                    </OptionItem>
                  ))}
                </>
              ) : null}
              <div className="px-2 pt-1.5 text-[10px] font-medium text-muted-foreground">
                {t('settings.taskConsole.groupForm.masterAgentList', 'Master Agent')}
              </div>
              {DEFAULT_CONSOLE_AGENTS.map((agent) => (
                <OptionItem
                  key={agent}
                  selected={group.masterAgent === agent}
                  disabled={saving}
                  onClick={() =>
                    void runUpdate({ masterAgent: agent, masterModel: null, masterEffort: null })
                  }
                >
                  <span className="truncate">{agent}</span>
                </OptionItem>
              ))}
            </SubMenu>
          ) : null}

          {view === 'model' ? (
            <SubMenu
              title={t('settings.taskConsole.composer.selectModel', 'Select model')}
              onBack={() => setView('root')}
            >
              <OptionItem
                selected={!selection.model}
                disabled={saving}
                onClick={() =>
                  void runUpdate({
                    masterModel: '',
                    masterEffort: supportedTaskConsoleEffort(selection.effort, effortsForModel(''))
                  })
                }
              >
                <span className="truncate">{defaultOptionLabel}</span>
              </OptionItem>
              {models.map((item) => (
                <OptionItem
                  key={item.id}
                  selected={selection.model === item.id}
                  disabled={saving}
                  onClick={() =>
                    void runUpdate({
                      masterModel: item.id,
                      masterEffort: supportedTaskConsoleEffort(
                        selection.effort,
                        effortsForModel(item.id)
                      )
                    })
                  }
                >
                  <span className="truncate">{item.label}</span>
                </OptionItem>
              ))}
              {loadingModels ? (
                <p className="px-2 py-1 text-[11px] text-muted-foreground">
                  {t('settings.taskConsole.loadingModels', 'Loading models…')}
                </p>
              ) : null}
            </SubMenu>
          ) : null}

          {view === 'effort' ? (
            <SubMenu
              title={t('settings.taskConsole.composer.selectEffort', 'Reasoning effort')}
              onBack={() => setView('root')}
            >
              <OptionItem
                selected={!selection.effort}
                disabled={saving}
                onClick={() => void runUpdate({ masterEffort: '' })}
              >
                <span className="truncate">{defaultOptionLabel}</span>
              </OptionItem>
              {effortChoices.map((choice) => (
                <OptionItem
                  key={choice.value}
                  selected={selection.effort === choice.value}
                  disabled={saving}
                  onClick={() => void runUpdate({ masterEffort: choice.value })}
                >
                  <span className="truncate">
                    {nativeChatSessionChoiceLabel(
                      choice,
                      sayNativeChatSessionOptionTranslated,
                      'effort'
                    )}
                  </span>
                </OptionItem>
              ))}
            </SubMenu>
          ) : null}
        </div>
      </PopoverContent>
    </Popover>
  )
}
