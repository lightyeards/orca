import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, ChevronRight, Sparkles, Square, XCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { LoadingSpinner } from '@/components/ui/LoadingSpinner'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import type {
  TaskConsoleThinkingProcess as ThinkingProcessData,
  TaskConsoleThinkingStep,
  TaskConsoleThinkingStepKind
} from './task-console-thinking-process'

function stepKindLabel(
  kind: TaskConsoleThinkingStepKind,
  t: ReturnType<typeof useTranslate>
): string {
  switch (kind) {
    case 'reasoning':
      return t('settings.taskConsole.thinking.stepReasoning', 'Thinking')
    case 'command':
      return t('settings.taskConsole.thinking.stepCommand', 'Run command')
    case 'edit':
      return t('settings.taskConsole.thinking.stepEdit', 'Edit file')
    case 'search':
      return t('settings.taskConsole.thinking.stepSearch', 'Inspect code')
    case 'tool':
      return t('settings.taskConsole.thinking.stepTool', 'Tool call')
  }
}

function formatDurationSeconds(seconds: number): string {
  if (seconds < 60) {
    return `${seconds}s`
  }
  const mins = Math.floor(seconds / 60)
  const rem = seconds % 60
  return `${mins}m ${String(rem).padStart(2, '0')}s`
}

function ThoughtChainStepNode({
  step,
  t
}: {
  step: TaskConsoleThinkingStep
  t: ReturnType<typeof useTranslate>
}): React.JSX.Element {
  const status = step.status ?? (step.running ? 'running' : 'success')
  return (
    <li className="relative flex items-start gap-2.5 pb-2.5 last:pb-0 before:absolute before:top-5 before:bottom-0 before:left-[7px] before:w-px before:bg-border last:before:hidden">
      <span className="relative z-10 mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full bg-background">
        {status === 'running' ? (
          <LoadingSpinner className="size-3.5" />
        ) : status === 'error' ? (
          <XCircle aria-hidden className="size-3.5 text-destructive" />
        ) : (
          <CheckCircle2 aria-hidden className="size-3.5 text-status-success" />
        )}
      </span>
      <div className="min-w-0 flex-1">
        <div
          className={cn(
            'text-xs leading-5 font-medium',
            status === 'running'
              ? 'shimmer text-primary motion-reduce:animate-none'
              : status === 'error'
                ? 'text-destructive'
                : 'text-foreground/85'
          )}
        >
          {stepKindLabel(step.kind, t)}
        </div>
        {step.detail ? (
          <div className="truncate font-mono text-[11px] leading-4 text-muted-foreground">
            {step.detail}
          </div>
        ) : null}
      </div>
    </li>
  )
}

export function TaskConsoleThinkingProcess({
  process,
  modelLabel,
  agentLabel,
  onStop,
  stopping = false,
  className
}: {
  process: ThinkingProcessData | null
  modelLabel?: string
  agentLabel?: string
  onStop?: () => void
  stopping?: boolean
  className?: string
}): React.JSX.Element | null {
  const t = useTranslate()
  const [clock, setClock] = useState(() => ({ now: Date.now(), mountedAt: Date.now() }))
  const [toggleOverride, setToggleOverride] = useState<{ key: string; open: boolean } | null>(null)
  const reasoningRef = useRef<HTMLDivElement | null>(null)

  const working = Boolean(process?.working)
  useEffect(() => {
    if (!working) {
      return
    }
    const timer = window.setInterval(() => {
      setClock((prev) => ({ ...prev, now: Date.now() }))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [working])

  const reasoningSteps = process ? process.steps.filter((step) => step.kind === 'reasoning') : []
  const toolSteps = process ? process.steps.filter((step) => step.kind !== 'reasoning') : []
  const turnKey = `${process?.turnId ?? 'live'}:${working ? '1' : '0'}`
  const defaultOpen = working && reasoningSteps.length > 0
  const open = toggleOverride?.key === turnKey ? toggleOverride.open : defaultOpen

  useEffect(() => {
    const el = reasoningRef.current
    if (open && working && el) {
      el.scrollTop = el.scrollHeight
    }
  }, [open, working, reasoningSteps.length, process?.livePreview])

  if (!process) {
    return null
  }

  const startMs = process.startedAt ?? clock.mountedAt
  const liveElapsedSec = working ? Math.max(0, Math.floor((clock.now - startMs) / 1000)) : null
  const completedDurationSec =
    !working &&
    process.startedAt !== undefined &&
    process.completedAt !== undefined &&
    process.completedAt >= process.startedAt
      ? Math.max(1, Math.floor((process.completedAt - process.startedAt) / 1000))
      : null

  const canExpand = reasoningSteps.length > 0 || (!working && toolSteps.length > 0)
  const thinkHeading = working
    ? reasoningSteps.length > 0
      ? t('settings.taskConsole.thinking.deepThinking', 'Thinking in depth')
      : t('settings.taskConsole.thinking.analyzingRequest', 'Analyzing request')
    : toolSteps.length > 0
      ? t(
          'settings.taskConsole.thinking.completedWithSteps',
          'Finished thinking · {{count}} steps',
          {
            count: toolSteps.length
          }
        )
      : t('settings.taskConsole.thinking.completedSimple', 'Finished thinking')

  const showLiveSnippet = working && Boolean(process.livePreview) && !open
  const completedDurationSuffix =
    completedDurationSec !== null
      ? ` · ${t('settings.taskConsole.thinking.elapsedShort', 'Elapsed {{duration}}', {
          duration: formatDurationSeconds(completedDurationSec)
        })}`
      : ''

  return (
    <div data-testid="task-console-thinking-process" className={cn('w-full space-y-2', className)}>
      {working ? (
        <div
          data-testid="task-console-thinking-header"
          className="flex flex-wrap items-center gap-2 text-xs"
        >
          <LoadingSpinner className="size-3.5 shrink-0" />
          <span className="font-semibold text-primary">
            {modelLabel || t('settings.taskConsole.masterChat.sender', 'Master')}
          </span>
          {agentLabel && agentLabel !== modelLabel ? (
            <span className="text-muted-foreground">· {agentLabel}</span>
          ) : null}
          {liveElapsedSec !== null ? (
            <span className="tabular-nums text-muted-foreground">
              ·{' '}
              {t('settings.taskConsole.thinking.elapsedShort', 'Elapsed {{duration}}', {
                duration: formatDurationSeconds(liveElapsedSec)
              })}
            </span>
          ) : null}
          {onStop ? (
            <Button
              type="button"
              size="xs"
              variant="outline"
              data-testid="task-console-stop-master-btn"
              disabled={stopping}
              onClick={onStop}
              className="ml-auto"
            >
              <Square className="size-2.5" aria-hidden="true" />
              {stopping
                ? t('settings.taskConsole.dock.stopping', 'Stopping…')
                : t('settings.taskConsole.overview.stop', 'Stop')}
            </Button>
          ) : null}
        </div>
      ) : null}

      <Collapsible
        open={open}
        onOpenChange={(next) => {
          if (canExpand) {
            setToggleOverride({ key: turnKey, open: next })
          }
        }}
      >
        <CollapsibleTrigger asChild>
          <button
            type="button"
            disabled={!canExpand}
            aria-expanded={canExpand ? open : undefined}
            className={cn(
              'group flex max-w-full items-center gap-1.5 rounded-md text-left text-xs leading-5 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
              canExpand ? 'cursor-pointer' : 'cursor-default'
            )}
          >
            <Sparkles
              aria-hidden
              className={cn(
                'size-3.5 shrink-0',
                working ? 'animate-pulse text-primary' : 'text-muted-foreground'
              )}
            />
            <span
              className={cn(
                'min-w-0 truncate',
                working
                  ? 'shimmer font-medium text-foreground motion-reduce:animate-none'
                  : 'text-muted-foreground group-hover:text-foreground'
              )}
            >
              <span>{thinkHeading}</span>
              {completedDurationSuffix ? <span>{completedDurationSuffix}</span> : null}
              {showLiveSnippet ? (
                <span className="ml-1.5 font-normal text-muted-foreground">
                  · {process.livePreview}
                </span>
              ) : null}
            </span>
            {canExpand ? (
              <ChevronRight
                aria-hidden
                className={cn(
                  'size-3.5 shrink-0 text-muted-foreground transition-transform duration-150',
                  open && 'rotate-90'
                )}
              />
            ) : null}
          </button>
        </CollapsibleTrigger>

        {canExpand ? (
          <CollapsibleContent>
            <div className="space-y-2.5 pt-1.5">
              {reasoningSteps.length > 0 ? (
                <div
                  ref={reasoningRef}
                  data-testid="task-console-thinking-reasoning"
                  className="scrollbar-sleek ml-1.5 max-h-56 space-y-2 overflow-y-auto border-l-2 border-border pl-3.5 text-xs leading-relaxed text-muted-foreground"
                >
                  {reasoningSteps.map((step) => (
                    <p key={step.id} className="whitespace-pre-wrap wrap-anywhere">
                      {step.detail}
                    </p>
                  ))}
                </div>
              ) : null}
              {!working && toolSteps.length > 0 ? (
                <ol data-testid="task-console-thought-chain" className="ml-0.5 space-y-0 pt-0.5">
                  {toolSteps.map((step) => (
                    <ThoughtChainStepNode key={step.id} step={step} t={t} />
                  ))}
                </ol>
              ) : null}
            </div>
          </CollapsibleContent>
        ) : null}
      </Collapsible>

      {working && toolSteps.length > 0 ? (
        <ol data-testid="task-console-thought-chain" className="ml-0.5 space-y-0 pt-0.5">
          {toolSteps.map((step) => (
            <ThoughtChainStepNode key={step.id} step={step} t={t} />
          ))}
        </ol>
      ) : null}
    </div>
  )
}
