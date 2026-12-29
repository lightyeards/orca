import { AlertCircle, Check, Crown, LoaderCircle, ShieldCheck } from 'lucide-react'
import { cn } from '@/lib/class-names'
import { TaskConsoleAgentAvatar } from './TaskConsoleAgentAvatar'
import type { SwarmMemberStatus } from './task-console-swarm-graph'

function ringClasses(status: SwarmMemberStatus): string {
  switch (status) {
    case 'coord':
      return 'border-status-warning bg-status-warning-background/40'
    case 'running':
      return 'border-callout-note bg-callout-note/10'
    case 'completed':
      return 'border-status-success bg-status-success-background/40'
    case 'waiting':
      return 'border-status-warning bg-status-warning-background/50'
    case 'error':
      return 'border-destructive bg-destructive/10'
    case 'verifier':
      return 'border-status-success bg-status-success-background/50'
    default:
      return 'border-border bg-muted/60'
  }
}

/** Original Scheme 1: real Agent/preset avatar inside a crisp circular status badge. */
export function TaskConsoleSwarmNodeBadge({
  avatar,
  status,
  size = 'md'
}: {
  avatar?: string | null
  status: SwarmMemberStatus
  size?: 'sm' | 'md' | 'lg'
}): React.JSX.Element {
  const outerSize = size === 'lg' ? 'size-14' : size === 'sm' ? 'size-9' : 'size-11'
  const avatarSize = size === 'lg' ? 'size-8' : size === 'sm' ? 'size-5' : 'size-6'
  const cornerSize = size === 'lg' ? 'size-5' : size === 'sm' ? 'size-3.5' : 'size-4'
  const iconSize = size === 'sm' ? 'size-2.5' : 'size-3'

  return (
    <span className={cn('relative inline-flex shrink-0 items-center justify-center', outerSize)}>
      {status === 'running' ? (
        <span
          aria-hidden="true"
          className="tc-swarm-ring-spin pointer-events-none absolute -inset-1 rounded-full border border-dashed border-callout-note/70"
        />
      ) : null}
      <span
        className={cn(
          'inline-flex size-full items-center justify-center rounded-full border-2 bg-background shadow-xs',
          ringClasses(status)
        )}
      >
        {status === 'verifier' ? (
          <ShieldCheck
            aria-hidden="true"
            className={cn(
              size === 'lg' ? 'size-7' : size === 'sm' ? 'size-4.5' : 'size-5.5',
              'text-status-success'
            )}
          />
        ) : (
          <TaskConsoleAgentAvatar
            avatar={avatar}
            className={cn(avatarSize, 'rounded-full bg-transparent')}
          />
        )}
      </span>

      {status === 'coord' ? (
        <span
          aria-hidden="true"
          className={cn(
            'absolute -top-0.5 -right-0.5 flex items-center justify-center rounded-full border-2 border-background bg-status-warning text-primary-foreground shadow-xs',
            cornerSize
          )}
        >
          <Crown className={iconSize} />
        </span>
      ) : status === 'running' ? (
        <span
          aria-hidden="true"
          className={cn(
            'absolute -right-0.5 -bottom-0.5 flex items-center justify-center rounded-full border-2 border-background bg-callout-note text-primary-foreground shadow-xs',
            cornerSize
          )}
        >
          <LoaderCircle className={cn(iconSize, 'animate-spin motion-reduce:animate-none')} />
        </span>
      ) : status === 'completed' ? (
        <span
          aria-hidden="true"
          className={cn(
            'absolute -right-0.5 -bottom-0.5 flex items-center justify-center rounded-full border-2 border-background bg-status-success text-primary-foreground shadow-xs',
            cornerSize
          )}
        >
          <Check className={iconSize} />
        </span>
      ) : status === 'waiting' ? (
        <span
          aria-hidden="true"
          className={cn(
            'absolute -right-0.5 -bottom-0.5 flex items-center justify-center rounded-full border-2 border-background bg-status-warning text-primary-foreground shadow-xs',
            cornerSize
          )}
        >
          <AlertCircle className={iconSize} />
        </span>
      ) : status === 'error' ? (
        <span
          aria-hidden="true"
          className={cn(
            'absolute -right-0.5 -bottom-0.5 flex items-center justify-center rounded-full border-2 border-background bg-destructive text-destructive-foreground shadow-xs',
            cornerSize
          )}
        >
          <AlertCircle className={iconSize} />
        </span>
      ) : null}
    </span>
  )
}
