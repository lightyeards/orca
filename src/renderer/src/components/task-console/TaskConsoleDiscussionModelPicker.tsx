import { useState } from 'react'
import { Check, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useTranslate } from '@/i18n/use-translate'
import { nativeChatSessionChoiceLabel } from '../../../../shared/native-chat/input/session-options/native-chat-session-option-labels'
import { sayNativeChatSessionOptionTranslated } from '@/components/native-chat/session/options/controls/native-chat-session-option-labels-text'
import type {
  TaskConsoleAgentProfile,
  TaskConsoleGroup,
  TaskConsoleRoutingConfig
} from '../../../../shared/task-console/task-console-types'
import { TaskConsoleAgentAvatar } from './TaskConsoleAgentAvatar'
import { supportedTaskConsoleEffort } from './task-console-effort-catalog'
import { useDiscussionModelOptions } from './task-console-discussion-runtime'
import type { DiscussionController } from './use-task-console-discussion'

type SubView = 'root' | 'preset' | 'model' | 'effort'

export function TaskConsoleDiscussionModelPicker({
  group,
  discussion,
  profiles,
  routing,
  disabled
}: {
  group: TaskConsoleGroup
  discussion: DiscussionController
  profiles: readonly TaskConsoleAgentProfile[]
  routing: TaskConsoleRoutingConfig
  disabled: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const [open, setOpen] = useState(false)
  const [view, setView] = useState<SubView>('root')
  const { selection } = discussion
  const activeProfile = profiles.find(({ id }) => id === selection?.profileId) ?? null
  const { models, effortChoices, effortsForModel, loadingModels, providerDefaultModel } =
    useDiscussionModelOptions(
      group,
      activeProfile,
      selection?.model ?? null,
      selection?.effort ?? null
    )

  const selectedModelId = selection?.model ?? null
  const activeModelItem = models.find((item) => item.id === selectedModelId)
  const modelDisplay =
    activeModelItem?.label ||
    selectedModelId ||
    providerDefaultModel ||
    activeProfile?.displayName ||
    activeProfile?.handle ||
    t('settings.taskConsole.discussionPreset', 'Discussion preset')

  const selectedEffort = selection?.effort ?? activeProfile?.effort ?? ''
  const activeEffortChoice = effortChoices.find((choice) => choice.value === selectedEffort)
  const effortDisplay = activeEffortChoice
    ? nativeChatSessionChoiceLabel(
        activeEffortChoice,
        sayNativeChatSessionOptionTranslated,
        'effort'
      )
    : selectedEffort

  const defaultLabel = t('settings.taskConsole.composer.followDefault', 'Provider default')
  const unsupportedLabel = t('settings.taskConsole.composer.effortUnsupported', 'Not supported')

  const updateSelection = (patch: {
    profileId?: string
    model?: string | null
    effort?: string | null
  }): void => {
    const profileId = patch.profileId ?? selection?.profileId
    if (!profileId) {
      return
    }
    discussion.changeModel({
      profileId,
      model: 'model' in patch ? patch.model : selection?.model,
      effort: 'effort' in patch ? patch.effort : selection?.effort,
      accessMode: selection?.accessMode
    })
    setView('root')
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) {
          setView('root')
        }
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          data-testid="discussion-model-picker-trigger"
          disabled={disabled || !profiles.length}
          className="flex max-w-64 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-50"
        >
          {activeProfile ? (
            <TaskConsoleAgentAvatar avatar={activeProfile.avatar} className="size-3.5 shrink-0" />
          ) : null}
          <span className="truncate font-medium text-foreground">{modelDisplay}</span>
          {effortDisplay ? (
            <span className="shrink-0 text-[11px] text-muted-foreground">{effortDisplay}</span>
          ) : null}
          <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
        </button>
      </PopoverTrigger>
      <PopoverContent side="top" align="end" tone="menu" wheelScroll className="w-72 p-1.5 text-xs">
        {view === 'root' ? (
          <div className="flex flex-col gap-0.5">
            <RowButton
              label={t('settings.taskConsole.discussionPreset', 'Discussion preset')}
              value={activeProfile?.displayName || activeProfile?.handle || '—'}
              onClick={() => setView('preset')}
            />
            <RowButton
              label={t('settings.taskConsole.composer.modelLabel', 'Model')}
              value={activeModelItem?.label || selectedModelId || defaultLabel}
              disabled={!activeProfile}
              onClick={() => setView('model')}
            />
            <RowButton
              label={t('settings.taskConsole.composer.effortLabel', 'Reasoning effort')}
              value={effortChoices.length === 0 ? unsupportedLabel : effortDisplay || defaultLabel}
              disabled={!activeProfile || effortChoices.length === 0}
              onClick={() => setView('effort')}
            />
          </div>
        ) : view === 'preset' ? (
          <SubMenuList
            title={t('settings.taskConsole.discussionPreset', 'Discussion preset')}
            onBack={() => setView('root')}
          >
            {profiles.map((profile) => (
              <PickItem
                key={profile.id}
                selected={selection?.profileId === profile.id}
                onClick={() =>
                  updateSelection({ profileId: profile.id, model: undefined, effort: undefined })
                }
              >
                <TaskConsoleAgentAvatar avatar={profile.avatar} className="size-4 shrink-0" />
                <span className="truncate font-medium">
                  {profile.displayName || profile.handle}
                </span>
                <span className="truncate text-[11px] text-muted-foreground">
                  {profile.baseAgent}
                  {profile.id === routing.flagshipProfileId
                    ? ` · ${t('settings.taskConsole.discussionFlagship', 'Flagship')}`
                    : ''}
                </span>
              </PickItem>
            ))}
          </SubMenuList>
        ) : view === 'model' ? (
          <SubMenuList
            title={t('settings.taskConsole.composer.selectModel', 'Select model')}
            onBack={() => setView('root')}
          >
            <PickItem
              selected={!selectedModelId}
              onClick={() =>
                updateSelection({
                  model: undefined,
                  effort: supportedTaskConsoleEffort(selectedEffort, effortsForModel('')) || null
                })
              }
            >
              <span className="truncate">{providerDefaultModel || defaultLabel}</span>
            </PickItem>
            {models.map((item) => (
              <PickItem
                key={item.id}
                selected={selectedModelId === item.id}
                onClick={() =>
                  updateSelection({
                    model: item.id,
                    effort:
                      supportedTaskConsoleEffort(selectedEffort, effortsForModel(item.id)) || null
                  })
                }
              >
                <span className="truncate">{item.label}</span>
              </PickItem>
            ))}
            {loadingModels ? (
              <p className="px-2 py-1 text-[11px] text-muted-foreground">
                {t('settings.taskConsole.loadingModels', 'Loading models…')}
              </p>
            ) : null}
          </SubMenuList>
        ) : (
          <SubMenuList
            title={t('settings.taskConsole.composer.selectEffort', 'Reasoning effort')}
            onBack={() => setView('root')}
          >
            <PickItem
              selected={!selection?.effort}
              onClick={() => updateSelection({ effort: null })}
            >
              <span className="truncate">{defaultLabel}</span>
            </PickItem>
            {effortChoices.map((choice) => (
              <PickItem
                key={choice.value}
                selected={selectedEffort === choice.value}
                onClick={() => updateSelection({ effort: choice.value })}
              >
                <span className="truncate">
                  {nativeChatSessionChoiceLabel(
                    choice,
                    sayNativeChatSessionOptionTranslated,
                    'effort'
                  )}
                </span>
              </PickItem>
            ))}
          </SubMenuList>
        )}
      </PopoverContent>
    </Popover>
  )
}

function RowButton({
  label,
  value,
  disabled,
  onClick
}: {
  label: string
  value: string
  disabled?: boolean
  onClick: () => void
}): React.JSX.Element {
  return (
    <button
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

function SubMenuList({
  title,
  onBack,
  children
}: {
  title: string
  onBack: () => void
  children: React.ReactNode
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
      <div className="scrollbar-sleek max-h-60 space-y-0.5 overflow-y-auto">{children}</div>
    </div>
  )
}

function PickItem({
  selected,
  onClick,
  children
}: {
  selected: boolean
  onClick: () => void
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left hover:bg-accent"
    >
      <span className="flex min-w-0 items-center gap-1.5 text-foreground">{children}</span>
      {selected ? <Check className="size-3.5 shrink-0 text-primary" /> : null}
    </button>
  )
}
