import { MoreHorizontal, RotateCcw, SlidersHorizontal, Sparkles } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import type { TaskConsoleAgentProfile } from '../../../../shared/task-console/task-console-types'
import { requireDiscussionContinuity } from './task-console-discussion-runtime'
import type { DiscussionController } from './use-task-console-discussion'

const DEFAULT_MODEL = 'preset-default'

export function TaskConsoleDiscussionToolbar({
  discussion,
  profiles,
  onManage
}: {
  discussion: DiscussionController
  profiles: readonly TaskConsoleAgentProfile[]
  onManage: () => void
}): React.JSX.Element | null {
  const t = useTranslate()
  const { topic, selection, busy, epoch, persistenceError, edit } = discussion
  if (!topic) {
    return null
  }
  const inputDisabled = Boolean(busy || persistenceError)
  const pending = topic.pending?.state === 'sending' || topic.pending?.state === 'unknown'
  const restorableEpochs = topic.epochs.filter(
    (segment) =>
      segment.sessionId &&
      segment.id !== epoch?.id &&
      segment.route.profileId === selection?.profileId
  )

  return (
    <header className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-border/60 px-4">
      <h2 className="min-w-0 truncate text-sm font-medium text-foreground">{topic.title}</h2>
      <div className="flex shrink-0 items-center gap-1">
        {epoch ? (
          <Button
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs text-muted-foreground"
            disabled={inputDisabled || pending}
            onClick={() => edit(topic.id, (previous) => ({ ...previous, activeEpochId: null }))}
          >
            <RotateCcw className="size-3.5" />
            {t('settings.taskConsole.discussionStartClean', 'New session')}
          </Button>
        ) : null}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              className="size-7 text-muted-foreground"
              disabled={inputDisabled}
              aria-label={t('settings.taskConsole.discussionManage', 'Rename or remove')}
            >
              <MoreHorizontal className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuItem onSelect={onManage}>
              <SlidersHorizontal className="size-3.5" />
              {t('settings.taskConsole.discussionManage', 'Rename or remove')}
            </DropdownMenuItem>
            <DropdownMenuSub>
              <DropdownMenuSubTrigger
                disabled={pending || Boolean(topic.card && topic.card.state !== 'sent')}
              >
                <Sparkles className="size-3.5" />
                {t('settings.taskConsole.discussionDistillPreset', 'Distillation preset')}
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent className="w-52">
                <DropdownMenuRadioGroup
                  value={discussion.state?.distillProfileId ?? DEFAULT_MODEL}
                  onValueChange={(id) =>
                    discussion.stage((previous) => ({
                      ...previous,
                      distillProfileId: id === DEFAULT_MODEL ? null : id
                    }))
                  }
                >
                  <DropdownMenuRadioItem value={DEFAULT_MODEL}>
                    {t('settings.taskConsole.discussionBalancedPreset', 'Use balanced preset')}
                  </DropdownMenuRadioItem>
                  {profiles.map(({ id, displayName, handle }) => (
                    <DropdownMenuRadioItem key={id} value={id}>
                      {displayName || handle}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuSubContent>
            </DropdownMenuSub>
            {restorableEpochs.length > 0 ? (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuLabel className="text-[11px] text-muted-foreground">
                  {t('settings.taskConsole.discussionRestore', 'Resume a previous session')}
                </DropdownMenuLabel>
                {restorableEpochs.map((segment, index) => (
                  <DropdownMenuItem
                    key={segment.id}
                    disabled={pending}
                    onSelect={() => {
                      if (!segment.sessionId) {
                        return
                      }
                      const sessionId = segment.sessionId
                      discussion.run('checking', async () => {
                        await requireDiscussionContinuity(sessionId, segment.route)
                        edit(topic.id, (previous) => ({
                          ...previous,
                          selection: {
                            profileId: segment.route.profileId,
                            model: segment.route.model,
                            effort: segment.route.effort,
                            accessMode: segment.route.accessMode
                          },
                          activeEpochId: segment.id
                        }))
                        await discussion.flush()
                      })
                    }}
                  >
                    <span className="truncate">
                      {segment.route.model || segment.route.baseAgent} · #{index + 1}
                    </span>
                  </DropdownMenuItem>
                ))}
              </>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  )
}
