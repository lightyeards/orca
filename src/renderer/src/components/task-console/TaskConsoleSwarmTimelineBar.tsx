import { ChevronLeft, ChevronRight, Pause, Play, SkipBack } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { formatSwarmSpan, type SwarmEvent } from './task-console-swarm-graph'

export function TaskConsoleSwarmTimelineBar({
  eventCount,
  spanMs,
  effectiveCursor,
  isLive,
  playing,
  speed,
  graphMode,
  activeEvent,
  onJumpStart,
  onPrev,
  onTogglePlay,
  onNext,
  onScrub,
  onLive,
  onGraphModeChange,
  onToggleSpeed
}: {
  eventCount: number
  spanMs: number
  effectiveCursor: number
  isLive: boolean
  playing: boolean
  speed: 1 | 2
  graphMode: 'honeycomb' | 'mentions'
  activeEvent: SwarmEvent | null
  onJumpStart: () => void
  onPrev: () => void
  onTogglePlay: () => void
  onNext: () => void
  onScrub: (value: number) => void
  onLive: () => void
  onGraphModeChange: (mode: 'honeycomb' | 'mentions') => void
  onToggleSpeed: () => void
}): React.JSX.Element {
  const t = useTranslate()

  return (
    <div className="shrink-0 space-y-2 border-b border-border/60 px-6 py-3">
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            disabled={eventCount === 0}
            aria-label={t('settings.taskConsole.swarm.replayStart', 'Jump to start')}
            onClick={onJumpStart}
          >
            <SkipBack className="size-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            disabled={eventCount === 0 || effectiveCursor <= 0}
            aria-label={t('settings.taskConsole.swarm.replayPrev', 'Previous event')}
            onClick={onPrev}
          >
            <ChevronLeft className="size-3.5" />
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="icon-xs"
            data-testid="swarm-replay-play-btn"
            disabled={eventCount <= 1}
            aria-label={
              playing
                ? t('settings.taskConsole.swarm.pause', 'Pause replay')
                : t('settings.taskConsole.swarm.play', 'Play replay')
            }
            onClick={onTogglePlay}
          >
            {playing ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            disabled={eventCount === 0 || isLive}
            aria-label={t('settings.taskConsole.swarm.replayNext', 'Next event')}
            onClick={onNext}
          >
            <ChevronRight className="size-3.5" />
          </Button>
        </div>

        <input
          type="range"
          data-testid="swarm-timeline-scrubber"
          min={0}
          max={Math.max(0, eventCount - 1)}
          value={effectiveCursor}
          disabled={eventCount <= 1}
          aria-label={t('settings.taskConsole.swarm.scrubber', 'Interaction timeline')}
          onChange={(event) => onScrub(Number(event.target.value))}
          className="h-1 flex-1 cursor-pointer accent-primary disabled:opacity-40"
        />

        <button
          type="button"
          data-testid="swarm-live-btn"
          onClick={onLive}
          className={cn(
            'inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium',
            isLive
              ? 'bg-status-success-background text-status-success'
              : 'border border-border text-muted-foreground hover:bg-accent hover:text-foreground'
          )}
        >
          <span
            className={cn(
              'size-1.5 rounded-full',
              isLive ? 'bg-status-success' : 'bg-muted-foreground/50'
            )}
          />
          {t('settings.taskConsole.swarm.live', 'Live')}
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <div className="flex min-w-0 items-center gap-2">
          <span className="shrink-0 tabular-nums">
            {t('settings.taskConsole.swarm.eventSpan', '{{count}} events · span {{span}}', {
              count: eventCount,
              span: formatSwarmSpan(spanMs)
            })}
          </span>
          {activeEvent && !isLive ? (
            <span className="truncate font-medium text-foreground">
              · {activeEvent.fromLabel} → {activeEvent.toLabel}：{activeEvent.topic}
            </span>
          ) : null}
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-md border border-border bg-muted/40 p-0.5">
            <button
              type="button"
              data-testid="swarm-mode-honeycomb"
              onClick={() => onGraphModeChange('honeycomb')}
              className={cn(
                'rounded px-2.5 py-0.5 text-[11px] font-medium',
                graphMode === 'honeycomb'
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              {t('settings.taskConsole.swarm.honeycomb', 'Honeycomb')}
            </button>
            <button
              type="button"
              data-testid="swarm-mode-mentions"
              onClick={() => onGraphModeChange('mentions')}
              className={cn(
                'rounded px-2.5 py-0.5 text-[11px] font-medium',
                graphMode === 'mentions'
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              {t('settings.taskConsole.swarm.mentions', 'Mentions')}
            </button>
          </div>
          <button
            type="button"
            onClick={onToggleSpeed}
            className="rounded border border-border px-2 py-0.5 font-mono text-[11px] text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            {speed}×
          </button>
        </div>
      </div>
    </div>
  )
}
