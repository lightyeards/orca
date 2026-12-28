import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Check, ClipboardCheck, Copy, Download, FileText, Plus, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useTranslate } from '@/i18n/use-translate'
import {
  formatDecisionLedgerMarkdown,
  type TaskConsoleDecisionCategory,
  type TaskConsoleDecisionItem,
  type TaskConsoleDecisionLedger
} from '../../../../shared/task-console/task-console-decisions'
import type { TaskConsoleGroupDetail } from '../../../../shared/task-console/task-console-types'
import {
  DECISION_CATEGORIES,
  EMPTY_DECISION_DRAFT,
  TaskConsoleDecisionDialog,
  type DecisionDraft
} from './TaskConsoleDecisionDialog'
import { TaskConsoleDecisionItemCard } from './TaskConsoleDecisionItemCard'
import {
  distillTaskConsoleDecisions,
  downloadDecisionLedgerMarkdown,
  readTaskConsoleDecisions,
  recordDecisionEntry,
  updateTaskConsoleDecisions
} from './task-console-decision-service'
import { MASTER_TAB_ID, useTaskConsoleStore } from './task-console-store'

export function TaskConsoleDecisionLedger({
  detail
}: {
  detail: TaskConsoleGroupDetail
}): React.JSX.Element {
  const t = useTranslate()
  const decisionsRevision = useTaskConsoleStore((state) => state.decisionsRevision)
  const openAndFocusTaskTab = useTaskConsoleStore((state) => state.openAndFocusTaskTab)
  const setActiveConsoleTabId = useTaskConsoleStore((state) => state.setActiveConsoleTabId)

  const [ledger, setLedger] = useState<TaskConsoleDecisionLedger>({ items: [] })
  const [categoryFilter, setCategoryFilter] = useState<'all' | TaskConsoleDecisionCategory>('all')
  const [query, setQuery] = useState('')
  const [previewMarkdown, setPreviewMarkdown] = useState(false)
  const [copied, setCopied] = useState(false)
  const [distilling, setDistilling] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [editor, setEditor] = useState<DecisionDraft | null>(null)
  const [savingDraft, setSavingDraft] = useState(false)
  const abortRef = useRef<AbortController | null>(null)

  useEffect(() => {
    let active = true
    void readTaskConsoleDecisions(detail.group.id).then(
      ({ ledger: loaded }) => {
        if (active) {
          setLedger(loaded)
        }
      },
      (reason) => {
        if (active) {
          setError(reason instanceof Error ? reason.message : String(reason))
        }
      }
    )
    return () => {
      active = false
    }
  }, [detail.group.id, decisionsRevision])

  useEffect(
    () => () => {
      abortRef.current?.abort()
    },
    []
  )

  const categoryLabel = (category: TaskConsoleDecisionCategory): string => {
    switch (category) {
      case 'business':
        return t('settings.taskConsole.decisions.catBusiness', 'Business rule')
      case 'ux':
        return t('settings.taskConsole.decisions.catUx', 'UX & interaction')
      case 'contract':
        return t('settings.taskConsole.decisions.catContract', 'API & contract')
      case 'architecture':
        return t('settings.taskConsole.decisions.catArchitecture', 'Architecture')
      case 'risk':
        return t('settings.taskConsole.decisions.catRisk', 'Risk & fallback')
    }
  }

  const sourceLabel = (source: TaskConsoleDecisionItem['source']): string => {
    switch (source) {
      case 'question-card':
        return t('settings.taskConsole.decisions.srcQuestionCard', 'From confirmation card')
      case 'chat-distill':
        return t('settings.taskConsole.decisions.srcChatDistill', 'Distilled from chat')
      case 'mailbox':
        return t('settings.taskConsole.decisions.srcMailbox', 'From mailbox')
      case 'manual':
        return t('settings.taskConsole.decisions.srcManual', 'Manual entry')
    }
  }

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase()
    return ledger.items.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) {
        return false
      }
      if (!q) {
        return true
      }
      return (
        item.title.toLowerCase().includes(q) ||
        item.question.toLowerCase().includes(q) ||
        item.decision.toLowerCase().includes(q) ||
        (item.sourceAlias ?? '').toLowerCase().includes(q)
      )
    })
  }, [categoryFilter, ledger.items, query])

  const confirmedCount = useMemo(
    () => ledger.items.filter((item) => item.status === 'confirmed').length,
    [ledger.items]
  )

  const markdown = useMemo(
    () =>
      formatDecisionLedgerMarkdown({
        groupTitle: detail.group.title,
        repoPath: detail.group.repoPath,
        items: ledger.items
      }),
    [detail.group.repoPath, detail.group.title, ledger.items]
  )

  const runDistill = async (): Promise<void> => {
    if (distilling) {
      return
    }
    const controller = new AbortController()
    abortRef.current = controller
    setDistilling(true)
    setError(null)
    try {
      const { ledger: updated } = await distillTaskConsoleDecisions({
        detail,
        signal: controller.signal
      })
      if (!controller.signal.aborted) {
        setLedger(updated)
      }
    } catch (reason) {
      if (!controller.signal.aborted) {
        setError(reason instanceof Error ? reason.message : String(reason))
      }
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null
        setDistilling(false)
      }
    }
  }

  const saveEditor = async (): Promise<void> => {
    if (!editor || !editor.title.trim() || !editor.decision.trim() || savingDraft) {
      return
    }
    setSavingDraft(true)
    setError(null)
    try {
      if (editor.id) {
        const updated = await updateTaskConsoleDecisions(detail.group.id, (current) => ({
          ...current,
          items: current.items.map((item) =>
            item.id === editor.id
              ? {
                  ...item,
                  category: editor.category,
                  title: editor.title.trim(),
                  question: editor.question.trim(),
                  decision: editor.decision.trim(),
                  rationale: editor.rationale.trim() || undefined,
                  updatedAt: Date.now()
                }
              : item
          )
        }))
        setLedger(updated)
      } else {
        const updated = await recordDecisionEntry({
          groupId: detail.group.id,
          category: editor.category,
          title: editor.title,
          question: editor.question,
          decision: editor.decision,
          rationale: editor.rationale,
          source: 'manual',
          sourceAlias: 'master',
          sourceTaskId: null
        })
        setLedger(updated)
      }
      setEditor(null)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    }
    setSavingDraft(false)
  }

  const removeItem = async (id: string): Promise<void> => {
    setError(null)
    try {
      const updated = await updateTaskConsoleDecisions(detail.group.id, (current) => ({
        ...current,
        items: current.items.filter((item) => item.id !== id)
      }))
      setLedger(updated)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    }
  }

  const toggleStatus = async (item: TaskConsoleDecisionItem): Promise<void> => {
    setError(null)
    try {
      const updated = await updateTaskConsoleDecisions(detail.group.id, (current) => ({
        ...current,
        items: current.items.map((entry) =>
          entry.id === item.id
            ? {
                ...entry,
                status: entry.status === 'confirmed' ? 'superseded' : 'confirmed',
                updatedAt: Date.now()
              }
            : entry
        )
      }))
      setLedger(updated)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    }
  }

  const jumpToSource = (item: TaskConsoleDecisionItem): void => {
    const task = item.sourceTaskId
      ? detail.tasks.find((candidate) => candidate.id === item.sourceTaskId)
      : item.sourceAlias
        ? detail.tasks.find(
            (candidate) => candidate.alias.toLowerCase() === item.sourceAlias?.toLowerCase()
          )
        : undefined
    if (task) {
      openAndFocusTaskTab(task)
    } else {
      setActiveConsoleTabId(MASTER_TAB_ID)
    }
  }

  const copyMarkdown = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(markdown)
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    }
  }

  return (
    <div
      data-testid="task-console-decisions-view"
      className="scrollbar-sleek flex h-full min-h-0 flex-1 flex-col overflow-y-auto bg-background"
    >
      <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 border-b border-border bg-background/95 px-4 py-2.5 backdrop-blur-xs">
        <div className="flex min-w-0 items-center gap-2">
          <ClipboardCheck className="size-4 shrink-0 text-primary" aria-hidden="true" />
          <h2 className="truncate text-sm font-semibold text-foreground">
            {t('settings.taskConsole.decisions.heading', 'Business & feature confirmation ledger')}
          </h2>
          <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
            {t('settings.taskConsole.decisions.activeCount', '{{count}} confirmed', {
              count: confirmedCount
            })}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="xs"
            data-testid="decisions-distill-btn"
            disabled={distilling}
            onClick={() => void runDistill()}
          >
            <RefreshCw
              className={distilling ? 'size-3 animate-spin' : 'size-3'}
              aria-hidden="true"
            />
            {distilling
              ? t('settings.taskConsole.decisions.distilling', 'Distilling…')
              : t('settings.taskConsole.decisions.distillBtn', 'Distill from chats')}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="xs"
            data-testid="decisions-add-btn"
            onClick={() => setEditor(EMPTY_DECISION_DRAFT)}
          >
            <Plus className="size-3" aria-hidden="true" />
            {t('settings.taskConsole.decisions.addBtn', 'Add entry')}
          </Button>
          <Button
            type="button"
            variant={previewMarkdown ? 'secondary' : 'outline'}
            size="xs"
            data-testid="decisions-preview-md-btn"
            onClick={() => setPreviewMarkdown((prev) => !prev)}
          >
            <FileText className="size-3" aria-hidden="true" />
            {t('settings.taskConsole.decisions.previewMd', 'Markdown')}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="xs"
            data-testid="decisions-copy-md-btn"
            onClick={() => void copyMarkdown()}
          >
            {copied ? (
              <Check className="size-3 text-status-success" aria-hidden="true" />
            ) : (
              <Copy className="size-3" aria-hidden="true" />
            )}
            {copied
              ? t('settings.taskConsole.decisions.copied', 'Copied')
              : t('settings.taskConsole.decisions.copyMd', 'Copy MD')}
          </Button>
          <Button
            type="button"
            variant="default"
            size="xs"
            data-testid="decisions-export-md-btn"
            onClick={() => downloadDecisionLedgerMarkdown(detail.group.title, markdown)}
          >
            <Download className="size-3" aria-hidden="true" />
            {t('settings.taskConsole.decisions.exportMd', 'Export .md')}
          </Button>
        </div>
      </div>

      <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <span>
            {t(
              'settings.taskConsole.decisions.storageNote',
              'Stored in Task Console SQLite for this collection; project Git working tree stays clean.'
            )}
          </span>
          {ledger.lastDistilledModel ? (
            <span>
              {t('settings.taskConsole.decisions.lastDistilled', 'Last distilled via {{model}}', {
                model: ledger.lastDistilledModel
              })}
            </span>
          ) : null}
        </div>

        {error ? (
          <p
            role="alert"
            className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive"
          >
            {error}
          </p>
        ) : null}

        {previewMarkdown ? (
          <pre
            data-testid="decisions-markdown-preview"
            className="scrollbar-sleek overflow-x-auto rounded-lg border border-border bg-muted/30 p-4 font-mono text-xs leading-relaxed whitespace-pre-wrap text-foreground"
          >
            {markdown}
          </pre>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex flex-wrap items-center gap-1">
                <Button
                  type="button"
                  size="xs"
                  variant={categoryFilter === 'all' ? 'secondary' : 'ghost'}
                  onClick={() => setCategoryFilter('all')}
                >
                  {t('settings.taskConsole.decisions.filterAll', 'All')}
                </Button>
                {DECISION_CATEGORIES.map((category) => (
                  <Button
                    key={category}
                    type="button"
                    size="xs"
                    variant={categoryFilter === category ? 'secondary' : 'ghost'}
                    onClick={() => setCategoryFilter(category)}
                  >
                    {categoryLabel(category)}
                  </Button>
                ))}
              </div>
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={t('settings.taskConsole.decisions.search', 'Filter confirmations…')}
                className="ml-auto w-56"
              />
            </div>

            {filteredItems.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border p-8 text-center text-xs text-muted-foreground">
                <p className="font-medium text-foreground">
                  {t('settings.taskConsole.decisions.emptyTitle', 'No confirmations recorded yet')}
                </p>
                <p className="mt-1">
                  {t(
                    'settings.taskConsole.decisions.emptyBody',
                    'Answers submitted through bottom confirmation cards are logged automatically. You can also distill decisions from chats or add entries manually.'
                  )}
                </p>
              </div>
            ) : (
              <ul className="space-y-2.5">
                {filteredItems.map((item) => (
                  <TaskConsoleDecisionItemCard
                    key={item.id}
                    item={item}
                    categoryLabel={categoryLabel}
                    sourceLabel={sourceLabel}
                    onJumpSource={jumpToSource}
                    onEdit={(selected) =>
                      setEditor({
                        id: selected.id,
                        category: selected.category,
                        title: selected.title,
                        question: selected.question,
                        decision: selected.decision,
                        rationale: selected.rationale ?? ''
                      })
                    }
                    onToggleStatus={(selected) => void toggleStatus(selected)}
                    onDelete={(id) => void removeItem(id)}
                  />
                ))}
              </ul>
            )}
          </>
        )}
      </div>

      <TaskConsoleDecisionDialog
        editor={editor}
        saving={savingDraft}
        categoryLabel={categoryLabel}
        onChange={setEditor}
        onClose={() => setEditor(null)}
        onSave={() => void saveEditor()}
      />
    </div>
  )
}
