import React, { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, BookOpen, Lightbulb, Search, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import { HELP_CHAPTERS_EN } from './task-console-help-content-en'
import { HELP_CHAPTERS_ZH } from './task-console-help-content-zh'
import { searchHelpChapters, type HelpChapter } from './task-console-help-types'
import { TaskConsoleHelpChapterView } from './TaskConsoleHelpChapterView'
import { useTaskConsoleStore } from './task-console-store'

type ChapterGroup = { group: string; items: HelpChapter[] }

function groupChapters(chapters: HelpChapter[]): ChapterGroup[] {
  const groups: ChapterGroup[] = []
  for (const chapter of chapters) {
    const existing = groups.find((entry) => entry.group === chapter.group)
    if (existing) {
      existing.items.push(chapter)
    } else {
      groups.push({ group: chapter.group, items: [chapter] })
    }
  }
  return groups
}

export function TaskConsoleHelpCenter({
  hasActiveGroup,
  onBack
}: {
  hasActiveGroup: boolean
  onBack: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const intlLocale = useIntlLocale()
  const helpChapterId = useTaskConsoleStore((s) => s.helpChapterId)
  const setHelpChapterId = useTaskConsoleStore((s) => s.setHelpChapterId)
  const applyHelpPrompt = useTaskConsoleStore((s) => s.applyHelpPrompt)
  const [query, setQuery] = useState('')
  const articleScrollRef = useRef<HTMLDivElement | null>(null)

  const chapters = useMemo(
    () => (intlLocale.toLowerCase().startsWith('zh') ? HELP_CHAPTERS_ZH : HELP_CHAPTERS_EN),
    [intlLocale]
  )
  const chapterGroups = useMemo(() => groupChapters(chapters), [chapters])
  const activeIndex = Math.max(
    0,
    chapters.findIndex((chapter) => chapter.id === helpChapterId)
  )
  const activeChapter = chapters[activeIndex] ?? chapters[0]
  const prevChapter = activeIndex > 0 ? chapters[activeIndex - 1] : null
  const nextChapter = activeIndex < chapters.length - 1 ? chapters[activeIndex + 1] : null
  const trimmedQuery = query.trim()
  const searchMatches = useMemo(
    () => (trimmedQuery ? searchHelpChapters(chapters, trimmedQuery) : []),
    [chapters, trimmedQuery]
  )
  const matchedChapterIds = useMemo(
    () => new Set(searchMatches.map((match) => match.chapter.id)),
    [searchMatches]
  )

  useEffect(() => {
    articleScrollRef.current?.scrollTo({ top: 0 })
  }, [activeChapter.id])

  const selectChapter = (chapterId: string): void => {
    setHelpChapterId(chapterId)
  }

  return (
    <div
      data-testid="task-console-help-center"
      className="flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-background"
    >
      {/* Top sub-bar: back button + breadcrumb + keyword search */}
      <div className="flex h-11 shrink-0 items-center justify-between gap-3 border-b border-border bg-background px-4">
        <div className="flex min-w-0 items-center gap-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="task-console-help-back"
            onClick={onBack}
          >
            <ArrowLeft className="size-3.5" aria-hidden />
            {hasActiveGroup
              ? t('settings.taskConsole.help.backToMaster', 'Back to master console')
              : t('settings.taskConsole.help.close', 'Close guide')}
          </Button>
          <div className="flex min-w-0 items-center gap-1.5 truncate text-xs text-muted-foreground">
            <BookOpen className="size-3.5 shrink-0" aria-hidden />
            <span className="shrink-0">{t('settings.taskConsole.help.title', 'User guide')}</span>
            <span aria-hidden>/</span>
            <span className="truncate font-medium text-foreground">
              {activeChapter.number} · {activeChapter.title}
            </span>
          </div>
        </div>

        <label className="flex w-64 shrink-0 items-center gap-1.5 rounded-md border border-border bg-muted/40 px-2.5 py-1 text-xs focus-within:border-ring">
          <Search className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
          <input
            type="text"
            value={query}
            data-testid="task-console-help-search"
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t(
              'settings.taskConsole.help.searchPlaceholder',
              'Search commands, quota, or troubleshooting…'
            )}
            className="w-full min-w-0 bg-transparent text-xs text-foreground outline-none placeholder:text-muted-foreground"
          />
          {query ? (
            <button
              type="button"
              aria-label={t('settings.taskConsole.help.clearSearch', 'Clear search')}
              onClick={() => setQuery('')}
              className="rounded p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              <X className="size-3" aria-hidden />
            </button>
          ) : null}
        </label>
      </div>

      {/* Main 2-column body: chapter TOC + scrollable article */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <aside
          aria-label={t('settings.taskConsole.help.tocLabel', 'Guide chapters')}
          className="scrollbar-sleek flex w-56 shrink-0 flex-col gap-1 overflow-y-auto border-r border-border bg-muted/20 p-3"
        >
          {chapterGroups.map((section) => (
            <div key={section.group} className="mb-2 flex flex-col gap-1">
              <div className="px-2.5 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                {section.group}
              </div>
              {section.items.map((chapter) => {
                const isActive = chapter.id === activeChapter.id
                const isMatched = trimmedQuery.length > 0 && matchedChapterIds.has(chapter.id)
                const navLabel = chapter.navTitle ?? chapter.title
                return (
                  <button
                    key={chapter.id}
                    type="button"
                    data-testid={`task-console-help-nav-${chapter.id}`}
                    aria-current={isActive ? 'page' : undefined}
                    title={chapter.title}
                    onClick={() => selectChapter(chapter.id)}
                    className={
                      isActive
                        ? 'flex w-full items-center gap-2 rounded-lg border border-border bg-accent px-2.5 py-2 text-left text-xs font-semibold text-foreground shadow-2xs'
                        : 'flex w-full items-center gap-2 rounded-lg border border-transparent px-2.5 py-2 text-left text-xs font-medium text-muted-foreground hover:bg-accent/50 hover:text-foreground'
                    }
                  >
                    <span
                      className={
                        isActive
                          ? 'w-5 shrink-0 font-mono text-[10px] font-semibold text-callout-note'
                          : 'w-5 shrink-0 font-mono text-[10px] text-muted-foreground'
                      }
                    >
                      {chapter.number}
                    </span>
                    <span className="min-w-0 flex-1 truncate">{navLabel}</span>
                    {isMatched && !isActive ? (
                      <span className="size-1.5 shrink-0 rounded-full bg-callout-note" />
                    ) : null}
                  </button>
                )
              })}
            </div>
          ))}

          <div className="mt-auto rounded-xl border border-border bg-muted/50 p-3 text-[11px] leading-relaxed text-muted-foreground">
            <div className="mb-1 flex items-center gap-1.5 font-semibold text-foreground">
              <Lightbulb className="size-3.5 text-callout-note" aria-hidden />
              {t('settings.taskConsole.help.sidebarTipTitle', 'Return anytime')}
            </div>
            {t(
              'settings.taskConsole.help.sidebarTipBody',
              'Click Master console or any top tab to resume work immediately. Your current page is remembered.'
            )}
          </div>
        </aside>

        <div
          ref={articleScrollRef}
          className="scrollbar-sleek @container/help min-h-0 flex-1 overflow-y-auto px-6 py-5"
        >
          <div className="mx-auto flex max-w-3xl flex-col gap-6">
            {trimmedQuery ? (
              <div
                data-testid="task-console-help-search-results"
                className="flex flex-col gap-2 rounded-xl border border-border bg-muted/30 p-3.5"
              >
                <div className="text-xs font-semibold text-foreground">
                  {t('settings.taskConsole.help.searchResultCount', 'Matched {{count}} pages', {
                    count: searchMatches.length
                  })}
                </div>
                {searchMatches.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    {t(
                      'settings.taskConsole.help.searchEmpty',
                      'No matching guide entries. Try searching for @plan, CC Switch, Verifier, or stall.'
                    )}
                  </p>
                ) : (
                  <div className="flex flex-col gap-1.5">
                    {searchMatches.map(({ chapter, snippet }) => (
                      <button
                        key={chapter.id}
                        type="button"
                        onClick={() => {
                          selectChapter(chapter.id)
                          setQuery('')
                        }}
                        className="flex flex-col gap-0.5 rounded-lg border border-border bg-card px-3 py-2 text-left transition-colors hover:bg-accent/50"
                      >
                        <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                          <span className="font-mono text-[10px] text-muted-foreground">
                            {chapter.number}
                          </span>
                          <span>{chapter.title}</span>
                        </div>
                        <p className="truncate text-[11px] text-muted-foreground">{snippet}</p>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : null}

            <TaskConsoleHelpChapterView
              chapter={activeChapter}
              hasActiveGroup={hasActiveGroup}
              onUsePrompt={applyHelpPrompt}
            />

            {/* Bottom previous / next page cards */}
            <nav
              aria-label={t('settings.taskConsole.help.pagerLabel', 'Chapter pagination')}
              className="grid grid-cols-1 gap-3 border-t border-border pt-4 @lg/help:grid-cols-2"
            >
              {prevChapter ? (
                <button
                  type="button"
                  data-testid="task-console-help-prev"
                  onClick={() => selectChapter(prevChapter.id)}
                  className="flex flex-col items-start gap-0.5 rounded-xl border border-border bg-muted/30 px-4 py-2.5 text-left transition-colors hover:bg-accent/60"
                >
                  <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
                    <ArrowLeft className="size-3" aria-hidden />
                    {t('settings.taskConsole.help.prevPage', 'Previous page')}
                  </span>
                  <span className="text-xs font-semibold text-foreground">
                    {prevChapter.number} · {prevChapter.title}
                  </span>
                </button>
              ) : (
                <div />
              )}

              {nextChapter ? (
                <button
                  type="button"
                  data-testid="task-console-help-next"
                  onClick={() => selectChapter(nextChapter.id)}
                  className="flex flex-col items-end gap-0.5 rounded-xl border border-border bg-muted/30 px-4 py-2.5 text-right transition-colors hover:bg-accent/60"
                >
                  <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
                    {t('settings.taskConsole.help.nextPage', 'Next page')}
                    <ArrowRight className="size-3" aria-hidden />
                  </span>
                  <span className="text-xs font-semibold text-foreground">
                    {nextChapter.number} · {nextChapter.title}
                  </span>
                </button>
              ) : (
                <div />
              )}
            </nav>
          </div>
        </div>
      </div>
    </div>
  )
}
