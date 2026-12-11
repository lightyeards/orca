import { GitBranch, MoreHorizontal } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { NativeChatMarkdown } from '@/components/native-chat/markdown/NativeChatMarkdown'
import type { DiscussionFork } from './task-console-discussion-fork'

export function DiscussionMessageForkMenu({ onFork }: { onFork: () => void }): React.JSX.Element {
  const t = useTranslate()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={t('settings.taskConsole.discussionMessageActions', 'Message actions')}
        >
          <MoreHorizontal className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuItem onSelect={onFork}>
          <GitBranch className="size-4" />
          {t('settings.taskConsole.discussionForkToNew', 'Branch into new chat')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function DiscussionForkHistory({
  fork,
  showCarry,
  locked,
  onDropContext,
  onFork
}: {
  fork: DiscussionFork
  showCarry: boolean
  locked: boolean
  onDropContext: () => void
  onFork?: (messageId: string) => void
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <section className="space-y-2 border-b border-border py-3">
      <p className="text-xs font-medium text-muted-foreground">
        {t('settings.taskConsole.discussionForkFrom', 'Branched from “{{title}}”', {
          title: fork.sourceTitle
        })}
      </p>
      <p className="text-xs text-muted-foreground">
        {showCarry
          ? t(
              'settings.taskConsole.discussionForkCarry',
              'The first message to the same model includes the source session’s text up to the branch point. Other model sessions and attachments are not sent.'
            )
          : t(
              'settings.taskConsole.discussionForkDisplayOnly',
              'Copied text history. It is not automatically sent to a model.'
            )}
      </p>
      {showCarry ? (
        <Button type="button" variant="outline" size="sm" disabled={locked} onClick={onDropContext}>
          {t('settings.taskConsole.discussionForkDrop', 'Continue without copied context')}
        </Button>
      ) : null}
      {fork.messages.map(({ id, role, text }) => (
        <article key={id} className="space-y-1.5 rounded-md border border-border p-3">
          <p className="text-xs text-muted-foreground">
            {role === 'user'
              ? t('settings.taskConsole.flagshipYou', 'You')
              : t('settings.taskConsole.discussionForkPriorReply', 'Earlier model reply')}
          </p>
          {role === 'assistant' ? (
            <NativeChatMarkdown content={text} renderImages={false} />
          ) : (
            <p className="whitespace-pre-wrap wrap-anywhere text-sm">{text}</p>
          )}
          {onFork ? <DiscussionMessageForkMenu onFork={() => onFork(id)} /> : null}
        </article>
      ))}
    </section>
  )
}
