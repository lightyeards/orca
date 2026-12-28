import { useEffect, useRef, useState } from 'react'
import { ChevronRight, FilePenLine, Search, Sparkles, Square, Terminal, Wrench } from 'lucide-react'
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

function StepIcon({
  kind,
  running
}: {
  kind: TaskConsoleThinkingStepKind
  running: boolean
}): React.JSX.Element {
  const baseClass = cn(
    'mt-0.5 size-3.5 shrink-0',
    running ? 'text-primary' : 'text-chat-foreground-faint'
  )
  switch (kind) {
    case 'reasoning':
      return <Sparkles aria-hidden className={cn(baseClass, running && 'animate-pulse')} />
    case 'command':
      return <Terminal aria-hidden className={baseClass} />
    case 'edit':
      return <FilePenLine aria-hidden className={baseClass} />
    case 'search':
      return <Search aria-hidden className={baseClass} />
    case 'tool':
      return <Wrench aria-hidden className={baseClass} />
  }
}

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

function buildHeaderSummary(
  process: ThinkingProcessData,
  t: ReturnType<typeof useTranslate>
): string {
  const actions: string[] = []
  if (process.hasCommand) {
    actions.push(t('settings.taskConsole.thinking.summaryCommand', 'ran commands'))
  }
  if (process.hasEdit) {
    actions.push(t('settings.taskConsole.thinking.summaryEdit', 'edited files'))
  }
  if (process.hasSearch) {
    actions.push(t('settings.taskConsole.thinking.summarySearch', 'searched code'))
  }
  if (process.hasTool && actions.length < 3) {
    actions.push(t('settings.taskConsole.thinking.summaryTool', 'called tools'))
  }
  const sep = t('settings.taskConsole.thinking.summarySeparator', ', ')
  if (process.working) {
    const activeLabel = t('settings.taskConsole.thinking.thinkingNext', 'Thinking…')
    return actions.length > 0 ? `${actions.join(sep)}${sep}${activeLabel}` : activeLabel
  }
  const doneLabel = t(
    'settings.taskConsole.thinking.thoughtComplete',
    'Thought process ({{count}})',
    {
      count: process.steps.length
    }
  )
  return actions.length > 0 ? `${actions.join(sep)} · ${doneLabel}` : doneLabel
}

function ThinkingStepRow({
  step,
  t
}: {
  step: TaskConsoleThinkingStep
  t: ReturnType<typeof useTranslate>
}): React.JSX.Element {
  return (
    <div className="flex items-start gap-2 text-xs leading-5 text-chat-foreground-faint">
      <StepIcon kind={step.kind} running={step.running} />
      <div className="min-w-0 flex-1">
        <span
          className={cn('font-medium', step.running ? 'text-foreground' : 'text-foreground/75')}
        >
          {stepKindLabel(step.kind, t)}
        </span>
        <span className="mx-1.5 opacity-60">·</span>
        <span
          className={cn(
            step.kind === 'reasoning' ? 'whitespace-pre-wrap wrap-anywhere' : 'break-all',
            step.running && 'text-foreground/90'
          )}
        >
          {step.detail}
        </span>
      </div>
    </div>
  )
}

export function TaskConsoleThinkingProcess({
  process,
  onStop,
  stopping = false,
  className
}: {
  process: ThinkingProcessData | null
  onStop?: () => void
  stopping?: boolean
  className?: string
}): React.JSX.Element | null {
  const t = useTranslate()
  const [open, setOpen] = useState(false)
  const listRef = useRef<HTMLDivElement | null>(null)
  const hasSteps = Boolean(process && process.steps.length > 0)

  useEffect(() => {
    const el = listRef.current
    if (open && process?.working && el) {
      el.scrollTop = el.scrollHeight
    }
  }, [open, process?.steps.length, process?.livePreview, process?.working])

  if (!process) {
    return null
  }

  const summary = buildHeaderSummary(process, t)

  return (
    <Collapsible
      open={open}
      onOpenChange={(next) => {
        if (hasSteps) {
          setOpen(next)
        }
      }}
      className={cn('w-full max-w-3xl', className)}
    >
      <div
        data-testid="task-console-thinking-process"
        className="rounded-xl border border-border/70 bg-muted/20 px-3 py-2"
      >
        <div className="flex items-center gap-2">
          <CollapsibleTrigger asChild>
            <button
              type="button"
              disabled={!hasSteps}
              aria-expanded={hasSteps ? open : undefined}
              className={cn(
                'group flex min-w-0 flex-1 items-center gap-2 rounded-md text-left text-xs leading-5 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                hasSteps ? 'cursor-pointer' : 'cursor-default'
              )}
            >
              {hasSteps ? (
                <ChevronRight
                  aria-hidden
                  className={cn(
                    'size-3.5 shrink-0 text-chat-foreground-faint transition-transform duration-150',
                    open && 'rotate-90'
                  )}
                />
              ) : null}
              {process.working ? (
                <LoadingSpinner className="size-3.5 shrink-0" />
              ) : (
                <Sparkles aria-hidden className="size-3.5 shrink-0 text-chat-foreground-faint" />
              )}
              <span
                className={cn(
                  'min-w-0 flex-1 truncate',
                  process.working
                    ? 'shimmer font-medium text-foreground motion-reduce:animate-none'
                    : 'text-chat-foreground-faint group-hover:text-foreground'
                )}
              >
                <span>{summary}</span>
                {process.livePreview ? (
                  <span className="ml-1.5 font-normal opacity-75">· {process.livePreview}</span>
                ) : null}
              </span>
            </button>
          </CollapsibleTrigger>
          {process.working && onStop ? (
            <Button
              type="button"
              size="xs"
              variant="outline"
              data-testid="task-console-stop-master-btn"
              disabled={stopping}
              onClick={onStop}
            >
              <Square className="size-2.5" aria-hidden="true" />
              {stopping
                ? t('settings.taskConsole.dock.stopping', 'Stopping…')
                : t('settings.taskConsole.overview.stop', 'Stop')}
            </Button>
          ) : null}
        </div>

        {hasSteps ? (
          <CollapsibleContent>
            <div
              ref={listRef}
              className="scrollbar-sleek mt-2 max-h-60 space-y-2 overflow-y-auto border-t border-border/50 pt-2 pl-1"
            >
              {process.steps.map((step) => (
                <ThinkingStepRow key={step.id} step={step} t={t} />
              ))}
            </div>
          </CollapsibleContent>
        ) : null}
      </div>
    </Collapsible>
  )
}
