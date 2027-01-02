import { useEffect, useState } from 'react'
import { Bot } from 'lucide-react'
import { cn } from '@/lib/class-names'
import { AgentIcon } from '@/components/agent/icons/AgentIcon'
import { BOT_MASCOT_URLS } from '@/components/bots/avatars/bot-mascots'
import { parseBotAvatar } from '../../../../shared/bot-avatar'
import {
  taskConsoleAvatarAgentId,
  taskConsoleAvatarData,
  taskConsoleAvatarUploadId
} from '../../../../shared/task-console/task-console-avatar'

export function TaskConsoleAgentAvatar({
  avatar,
  className
}: {
  avatar?: string | null
  className?: string
}): React.JSX.Element {
  const [resolvedUpload, setResolvedUpload] = useState<{ avatar: string; src: string } | null>(null)
  const reference = avatar && taskConsoleAvatarUploadId(avatar) ? avatar : null
  useEffect(() => {
    if (!reference) {
      return
    }
    let current = true
    void window.api?.taskConsole?.readAvatar?.(reference).then(
      (src) => {
        if (current && src && taskConsoleAvatarData(src)) {
          setResolvedUpload({ avatar: reference, src })
        }
      },
      () => undefined
    )
    return () => {
      current = false
    }
  }, [reference])
  const agent = avatar ? taskConsoleAvatarAgentId(avatar) : null
  const parsed = parseBotAvatar(avatar ?? null)
  const src =
    parsed?.kind === 'mascot'
      ? BOT_MASCOT_URLS[parsed.id]
      : avatar && taskConsoleAvatarData(avatar)
        ? avatar
        : resolvedUpload?.avatar === reference
          ? resolvedUpload.src
          : null
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-flex size-6 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted text-muted-foreground',
        className
      )}
    >
      {agent ? (
        <AgentIcon agent={agent} size={24} className="size-full" />
      ) : src ? (
        <img src={src} alt="" draggable={false} className="size-full object-cover" />
      ) : (
        <Bot className="size-3/5" />
      )}
    </span>
  )
}
