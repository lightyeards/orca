import { useTranslate } from '@/i18n/use-translate'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import type {
  TaskConsoleGroup,
  TaskConsoleAgentProfile,
  TaskConsoleRoutingConfig
} from '../../../../shared/task-console/task-console-types'
import {
  requireDiscussionContinuity,
  useDiscussionModelOptions
} from './task-console-discussion-runtime'
import type { DiscussionController } from './use-task-console-discussion'

const DEFAULT_MODEL = 'preset-default'

export function TaskConsoleDiscussionToolbar({
  group,
  discussion,
  profiles,
  routing,
  onManage
}: {
  group: TaskConsoleGroup
  discussion: DiscussionController
  profiles: readonly TaskConsoleAgentProfile[]
  routing: TaskConsoleRoutingConfig
  onManage: () => void
}): React.JSX.Element | null {
  const t = useTranslate()
  const { topic, selection, busy, epoch, persistenceError, edit } = discussion
  const activeProfile = profiles.find(({ id }) => id === selection?.profileId) ?? null
  const { models, loadingModels, providerDefaultModel } = useDiscussionModelOptions(
    group,
    activeProfile,
    selection?.model ?? null
  )
  if (!topic) {
    return null
  }
  const inputDisabled = Boolean(busy || persistenceError)
  const pending = topic.pending?.state === 'sending' || topic.pending?.state === 'unknown'
  return (
    <>
      <div className="flex flex-wrap items-center gap-2 border-b border-border p-3">
        <h2 className="mr-auto text-sm font-semibold">{topic.title}</h2>
        <Button variant="ghost" size="sm" disabled={inputDisabled} onClick={onManage}>
          {t('settings.taskConsole.discussionManage', 'Rename or remove')}
        </Button>
        <Select
          value={selection?.profileId ?? ''}
          disabled={inputDisabled || !profiles.length || pending}
          onValueChange={(profileId) => discussion.changeModel({ profileId })}
        >
          <SelectTrigger
            size="sm"
            className="w-auto"
            aria-label={t('settings.taskConsole.discussionPreset', 'Discussion preset')}
          >
            <SelectValue
              placeholder={t('settings.taskConsole.discussionPreset', 'Discussion preset')}
            />
          </SelectTrigger>
          <SelectContent>
            {profiles.map((profile) => (
              <SelectItem key={profile.id} value={profile.id}>
                {profile.displayName || profile.handle} · {profile.baseAgent}
                {profile.id === routing.flagshipProfileId
                  ? ` · ${t('settings.taskConsole.discussionFlagship', 'Flagship')}`
                  : ''}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={selection?.model ? `model:${selection.model}` : DEFAULT_MODEL}
          disabled={inputDisabled || !activeProfile || pending || loadingModels}
          onValueChange={(value) => {
            if (selection) {
              discussion.changeModel({
                profileId: selection.profileId,
                model: value === DEFAULT_MODEL ? undefined : value.slice(6)
              })
            }
          }}
        >
          <SelectTrigger
            size="sm"
            className="w-auto max-w-56"
            aria-label={t('settings.taskConsole.discussionModel', 'Discussion model')}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={DEFAULT_MODEL}>
              {providerDefaultModel ||
                t('settings.taskConsole.workspaceDefaultModel', 'Default model')}
            </SelectItem>
            {models.map(({ id, label }) => (
              <SelectItem key={id} value={`model:${id}`}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Popover>
          <PopoverTrigger asChild>
            <Button
              variant="outline"
              size="sm"
              disabled={
                inputDisabled || pending || Boolean(topic.card && topic.card.state !== 'sent')
              }
            >
              {t('settings.taskConsole.discussionDistillPreset', 'Distillation preset')}
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end">
            <div className="space-y-2">
              <p className="text-xs text-muted-foreground">
                {t(
                  'settings.taskConsole.discussionDistillSettingHint',
                  'Choose a low-cost preset for preparing context. Using a flagship here spends its allowance before confirmation.'
                )}
              </p>
              <Select
                value={discussion.state?.distillProfileId ?? DEFAULT_MODEL}
                onValueChange={(id) => {
                  discussion.stage((previous) => ({
                    ...previous,
                    distillProfileId: id === DEFAULT_MODEL ? null : id
                  }))
                }}
              >
                <SelectTrigger
                  aria-label={t(
                    'settings.taskConsole.discussionDistillPreset',
                    'Distillation preset'
                  )}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={DEFAULT_MODEL}>
                    {t('settings.taskConsole.discussionBalancedPreset', 'Use balanced preset')}
                  </SelectItem>
                  {profiles.map(({ id, displayName, handle }) => (
                    <SelectItem key={id} value={id}>
                      {displayName || handle}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </PopoverContent>
        </Popover>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-border px-3 py-2 text-xs text-muted-foreground">
        <span>
          {epoch
            ? t(
                'settings.taskConsole.discussionSessionCurrent',
                'Continuing the selected model session'
              )
            : t(
                'settings.taskConsole.discussionSessionNew',
                'Next message starts a clean model session'
              )}
        </span>
        {epoch ? (
          <Button
            variant="ghost"
            size="sm"
            disabled={inputDisabled || pending}
            onClick={() => edit(topic.id, (previous) => ({ ...previous, activeEpochId: null }))}
          >
            {t('settings.taskConsole.discussionStartClean', 'Start clean session')}
          </Button>
        ) : null}
        {topic.epochs.some(
          (segment) =>
            segment.sessionId &&
            segment.id !== epoch?.id &&
            segment.route.profileId === selection?.profileId
        ) ? (
          <Select
            disabled={inputDisabled || pending}
            value=""
            onValueChange={(id) => {
              const segment = topic.epochs.find((entry) => entry.id === id)
              if (segment?.sessionId) {
                const sessionId = segment.sessionId
                discussion.run('checking', async () => {
                  await requireDiscussionContinuity(sessionId, segment.route)
                  edit(topic.id, (previous) => ({
                    ...previous,
                    selection: {
                      profileId: segment.route.profileId,
                      model: segment.route.model
                    },
                    activeEpochId: segment.id
                  }))
                  await discussion.flush()
                })
              }
            }}
          >
            <SelectTrigger
              size="sm"
              className="w-auto"
              aria-label={t(
                'settings.taskConsole.discussionRestore',
                'Resume a previous model session'
              )}
            >
              <SelectValue
                placeholder={t(
                  'settings.taskConsole.discussionRestore',
                  'Resume a previous model session'
                )}
              />
            </SelectTrigger>
            <SelectContent>
              {topic.epochs.map((segment, i) =>
                segment.sessionId &&
                segment.id !== epoch?.id &&
                segment.route.profileId === selection?.profileId ? (
                  <SelectItem key={segment.id} value={segment.id}>
                    {segment.route.model || segment.route.baseAgent} · {i + 1}
                  </SelectItem>
                ) : null
              )}
            </SelectContent>
          </Select>
        ) : null}
        {pending ? (
          <Button
            variant="outline"
            size="sm"
            disabled={inputDisabled}
            onClick={discussion.checkDelivery}
          >
            {t('settings.taskConsole.discussionCheckDelivery', 'Check unconfirmed delivery')}
          </Button>
        ) : null}
      </div>
    </>
  )
}
