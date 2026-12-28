import React from 'react'
import {
  ArrowRight,
  CheckCircle2,
  CornerDownLeft,
  HelpCircle,
  Info,
  Lightbulb,
  Sparkles,
  TriangleAlert
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import type { HelpChapter, HelpSection, HelpTone } from './task-console-help-types'

function stepCardToneClass(tone: HelpTone | undefined): string {
  switch (tone) {
    case 'note':
      return 'border-callout-note/30 bg-callout-note/10'
    case 'success':
      return 'border-status-success-border bg-status-success-background'
    case 'warning':
      return 'border-status-warning-border bg-status-warning-background'
    case 'destructive':
      return 'border-destructive/30 bg-destructive/10'
    default:
      return 'border-border bg-muted/30'
  }
}

function pillToneClass(tone: HelpTone | undefined): string {
  switch (tone) {
    case 'note':
      return 'border-callout-note/30 bg-callout-note/10 text-callout-note'
    case 'success':
      return 'border-status-success-border bg-status-success-background text-status-success'
    case 'warning':
      return 'border-status-warning-border bg-status-warning-background text-status-warning-text'
    case 'destructive':
      return 'border-destructive/30 bg-destructive/10 text-destructive'
    default:
      return 'border-border bg-muted text-foreground'
  }
}

function calloutToneClass(tone: 'note' | 'success' | 'warning'): string {
  switch (tone) {
    case 'success':
      return 'border-status-success-border bg-status-success-background text-foreground'
    case 'warning':
      return 'border-status-warning-border bg-status-warning-background text-foreground'
    default:
      return 'border-callout-note/30 bg-callout-note/10 text-foreground'
  }
}

function CalloutIcon({ tone }: { tone: 'note' | 'success' | 'warning' }): React.JSX.Element {
  switch (tone) {
    case 'success':
      return <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-status-success" aria-hidden />
    case 'warning':
      return (
        <TriangleAlert className="mt-0.5 size-4 shrink-0 text-status-warning-text" aria-hidden />
      )
    default:
      return <Info className="mt-0.5 size-4 shrink-0 text-callout-note" aria-hidden />
  }
}

function HelpSectionBlock({
  section,
  hasActiveGroup,
  onUsePrompt
}: {
  section: HelpSection
  hasActiveGroup: boolean
  onUsePrompt: (prompt: string) => void
}): React.JSX.Element {
  const t = useTranslate()

  switch (section.kind) {
    case 'steps': {
      const gridCols =
        section.items.length === 3
          ? 'grid-cols-1 gap-2.5 @2xl/help:grid-cols-3'
          : 'grid-cols-1 gap-2.5 @md/help:grid-cols-2 @4xl/help:grid-cols-4'
      return (
        <section className="flex flex-col gap-2.5">
          <h3 className="text-sm font-semibold text-foreground">{section.title}</h3>
          <div className={`grid ${gridCols}`}>
            {section.items.map((item, idx) => (
              <div
                key={item.step}
                className={`relative flex flex-col gap-1.5 rounded-xl border p-3.5 ${stepCardToneClass(item.tone)}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                    {item.step}
                  </span>
                  {idx < section.items.length - 1 ? (
                    <ArrowRight
                      className="hidden size-3.5 text-muted-foreground/60 @4xl/help:block"
                      aria-hidden
                    />
                  ) : null}
                </div>
                <div className="text-xs font-semibold text-foreground">{item.title}</div>
                <p className="text-xs leading-relaxed text-muted-foreground">{item.description}</p>
              </div>
            ))}
          </div>
        </section>
      )
    }

    case 'table':
      return (
        <section className="flex flex-col gap-2.5">
          <h3 className="text-sm font-semibold text-foreground">{section.title}</h3>
          <div className="overflow-x-auto rounded-xl border border-border bg-card">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-border bg-muted/40 text-[11px] font-semibold text-muted-foreground">
                  <th className="px-3.5 py-2.5">{section.headers[0]}</th>
                  <th className="px-3.5 py-2.5">{section.headers[1]}</th>
                  <th className="px-3.5 py-2.5">{section.headers[2]}</th>
                </tr>
              </thead>
              <tbody>
                {section.rows.map((row) => (
                  <tr
                    key={`${row.command}-${row.behavior}`}
                    className="border-b border-border/60 align-top last:border-b-0"
                  >
                    <td className="whitespace-nowrap px-3.5 py-2.5">
                      <span
                        className={`inline-flex rounded-md border px-2 py-0.5 font-mono text-[11px] font-medium ${pillToneClass(row.commandTone)}`}
                      >
                        {row.command}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-3.5 py-2.5 font-medium text-foreground">
                      {row.behavior}
                    </td>
                    <td className="px-3.5 py-2.5 leading-relaxed text-muted-foreground">
                      {row.detail}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )

    case 'cards': {
      const gridCols =
        section.columns === 3
          ? 'grid-cols-1 gap-3 @lg/help:grid-cols-2 @3xl/help:grid-cols-3'
          : 'grid-cols-1 gap-3 @lg/help:grid-cols-2'
      return (
        <section className="flex flex-col gap-2.5">
          <h3 className="text-sm font-semibold text-foreground">{section.title}</h3>
          <div className={`grid ${gridCols}`}>
            {section.items.map((card) => (
              <div
                key={card.title}
                className="flex flex-col gap-2 rounded-xl border border-border bg-card p-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    className={`inline-flex w-fit whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-semibold ${pillToneClass(card.tagTone)}`}
                  >
                    {card.tag}
                  </span>
                  {card.shortcut ? (
                    <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px] font-medium text-foreground">
                      {card.shortcut}
                    </kbd>
                  ) : null}
                </div>
                <div className="text-xs font-semibold text-foreground">{card.title}</div>
                <p className="text-xs leading-relaxed text-muted-foreground">{card.description}</p>
              </div>
            ))}
          </div>
        </section>
      )
    }

    case 'examples':
      return (
        <section className="flex flex-col gap-2.5">
          <h3 className="text-sm font-semibold text-foreground">{section.title}</h3>
          <div className="grid grid-cols-1 gap-3 @2xl/help:grid-cols-2">
            {section.items.map((example) => (
              <div
                key={example.title}
                className="flex flex-col gap-2 rounded-xl border border-border bg-muted/30 p-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1.5 text-xs font-semibold text-foreground">
                    <Sparkles className="size-3.5 shrink-0 text-callout-note" aria-hidden />
                    <span className="truncate">{example.title}</span>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={!hasActiveGroup}
                    data-testid="task-console-help-use-prompt"
                    title={
                      hasActiveGroup
                        ? t('settings.taskConsole.help.usePrompt', 'Fill master composer')
                        : t(
                            'settings.taskConsole.help.selectGroupFirst',
                            'Create or select a collection first'
                          )
                    }
                    onClick={() => onUsePrompt(example.prompt)}
                  >
                    <CornerDownLeft className="size-3.5" aria-hidden />
                    {t('settings.taskConsole.help.usePrompt', 'Fill master composer')}
                  </Button>
                </div>
                <code className="block rounded-lg border border-border bg-background px-3 py-2 font-mono text-[11px] leading-relaxed text-foreground">
                  {example.prompt}
                </code>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {example.description}
                </p>
              </div>
            ))}
          </div>
        </section>
      )

    case 'callout':
      return (
        <div
          className={`flex items-start gap-2.5 rounded-xl border p-3.5 text-xs leading-relaxed ${calloutToneClass(section.tone)}`}
        >
          <CalloutIcon tone={section.tone} />
          <div className="flex min-w-0 flex-col gap-1">
            <div className="font-semibold text-foreground">{section.title}</div>
            <p className="text-muted-foreground">{section.body}</p>
          </div>
        </div>
      )

    case 'faq':
      return (
        <section className="flex flex-col gap-2.5">
          <h3 className="text-sm font-semibold text-foreground">{section.title}</h3>
          <div className="flex flex-col gap-2.5">
            {section.items.map((faq) => (
              <div
                key={faq.question}
                className="flex flex-col gap-1.5 rounded-xl border border-border bg-card p-3.5"
              >
                <div className="flex items-start gap-2 text-xs font-semibold text-foreground">
                  <HelpCircle className="mt-0.5 size-3.5 shrink-0 text-callout-note" aria-hidden />
                  <span>{faq.question}</span>
                </div>
                <p className="pl-5 text-xs leading-relaxed text-muted-foreground">{faq.answer}</p>
              </div>
            ))}
          </div>
        </section>
      )
  }
}

export function TaskConsoleHelpChapterView({
  chapter,
  hasActiveGroup,
  onUsePrompt
}: {
  chapter: HelpChapter
  hasActiveGroup: boolean
  onUsePrompt: (prompt: string) => void
}): React.JSX.Element {
  return (
    <article
      className="flex flex-col gap-5"
      data-testid={`task-console-help-chapter-${chapter.id}`}
    >
      <header className="flex flex-col gap-2 rounded-2xl border border-border bg-muted/35 p-5">
        <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-callout-note/30 bg-callout-note/10 px-2.5 py-0.5 text-[11px] font-semibold text-callout-note">
          <Lightbulb className="size-3" aria-hidden />
          {chapter.kicker}
        </span>
        <h2 className="text-lg font-bold tracking-tight text-foreground">{chapter.title}</h2>
        <p className="text-xs leading-relaxed text-muted-foreground">{chapter.summary}</p>
      </header>

      {chapter.sections.map((section, index) => (
        <HelpSectionBlock
          key={`${chapter.id}-${section.kind}-${index}`}
          section={section}
          hasActiveGroup={hasActiveGroup}
          onUsePrompt={onUsePrompt}
        />
      ))}
    </article>
  )
}
