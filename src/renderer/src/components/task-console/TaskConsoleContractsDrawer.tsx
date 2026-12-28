import React, { useEffect, useState } from 'react'
import { BookOpen, ClipboardCheck, Mail, Plus, Trash2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { useTranslate } from '@/i18n/use-translate'
import type {
  TaskConsoleContractCategory,
  TaskConsoleMailboxState,
  TaskConsoleSharedContract
} from '../../../../shared/task-console/task-console-mailbox'
import { recordDecisionEntry } from './task-console-decision-service'
import {
  deleteSharedContract,
  readTaskConsoleMailbox,
  saveManualSharedContract
} from './task-console-mailbox-service'
import { useTaskConsoleStore } from './task-console-store'

const CONTRACT_CATEGORIES: readonly TaskConsoleContractCategory[] = [
  'api',
  'constraint',
  'schema',
  'decision'
]

export function TaskConsoleContractsDrawer({
  groupId,
  open,
  onClose
}: {
  groupId: string
  open: boolean
  onClose: () => void
}): React.JSX.Element | null {
  const t = useTranslate()
  const mailboxRevision = useTaskConsoleStore((state) => state.mailboxRevision)
  const [state, setState] = useState<TaskConsoleMailboxState>({ messages: [], contracts: [] })
  const [tab, setTab] = useState<'contracts' | 'mailbox'>('contracts')
  const [adding, setAdding] = useState(false)
  const [category, setCategory] = useState<TaskConsoleContractCategory>('api')
  const [title, setTitle] = useState('')
  const [key, setKey] = useState('')
  const [value, setValue] = useState('')
  const [saving, setSaving] = useState(false)
  const [syncedId, setSyncedId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    void readTaskConsoleMailbox(groupId).then(
      ({ state: loaded }) => {
        if (active) {
          setState(loaded)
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
  }, [groupId, mailboxRevision, open])

  if (!open) {
    return null
  }

  const categoryLabel = (cat: TaskConsoleContractCategory): string => {
    switch (cat) {
      case 'api':
        return t('settings.taskConsole.contracts.catApi', 'API')
      case 'constraint':
        return t('settings.taskConsole.contracts.catConstraint', 'Constraint')
      case 'schema':
        return t('settings.taskConsole.contracts.catSchema', 'Schema')
      case 'decision':
        return t('settings.taskConsole.contracts.catDecision', 'Decision')
    }
  }

  const submitNew = async (): Promise<void> => {
    if (!title.trim() || !value.trim() || saving) {
      return
    }
    setSaving(true)
    setError(null)
    try {
      const next = await saveManualSharedContract({
        groupId,
        category,
        key,
        title,
        value
      })
      setState(next)
      setTitle('')
      setKey('')
      setValue('')
      setAdding(false)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    }
    setSaving(false)
  }

  const syncToLedger = async (contract: TaskConsoleSharedContract): Promise<void> => {
    try {
      await recordDecisionEntry({
        groupId,
        category: 'contract',
        title: contract.title,
        question: `共享契约（${contract.key}）`,
        decision: contract.value,
        source: 'mailbox',
        sourceAlias: contract.sourceAlias,
        sourceTaskId: null,
        sourcePromptId: `contract:${contract.id}`
      })
      setSyncedId(contract.id)
      setTimeout(() => setSyncedId((prev) => (prev === contract.id ? null : prev)), 1800)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    }
  }

  return (
    <aside
      data-testid="task-console-contracts-drawer"
      className="absolute inset-y-0 right-0 z-20 flex h-full w-88 max-w-full flex-col border-l border-border bg-background shadow-lg"
    >
      <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
          <BookOpen className="size-3.5 text-primary" aria-hidden="true" />
          <span>
            {t('settings.taskConsole.contracts.drawerTitle', 'Shared contracts & mailbox')}
          </span>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label={t('common.close', 'Close')}
          onClick={onClose}
        >
          <X className="size-3.5" />
        </Button>
      </div>

      <div className="flex items-center justify-between gap-1 border-b border-border px-3 py-1.5">
        <div className="flex items-center gap-1">
          <Button
            type="button"
            size="xs"
            variant={tab === 'contracts' ? 'secondary' : 'ghost'}
            data-testid="contracts-tab-contracts"
            onClick={() => setTab('contracts')}
          >
            {t('settings.taskConsole.contracts.tabContracts', 'Contracts ({{count}})', {
              count: state.contracts.length
            })}
          </Button>
          <Button
            type="button"
            size="xs"
            variant={tab === 'mailbox' ? 'secondary' : 'ghost'}
            data-testid="contracts-tab-mailbox"
            onClick={() => setTab('mailbox')}
          >
            <Mail className="size-3" aria-hidden="true" />
            {t('settings.taskConsole.contracts.tabMailbox', 'Mailbox ({{count}})', {
              count: state.messages.length
            })}
          </Button>
        </div>
        {tab === 'contracts' ? (
          <Button
            type="button"
            size="xs"
            variant="outline"
            data-testid="contracts-add-toggle-btn"
            onClick={() => setAdding((prev) => !prev)}
          >
            <Plus className="size-3" aria-hidden="true" />
            {t('settings.taskConsole.contracts.addBtn', 'Add')}
          </Button>
        ) : null}
      </div>

      {error ? (
        <p
          role="alert"
          className="border-b border-destructive/30 bg-destructive/10 px-3 py-1.5 text-xs text-destructive"
        >
          {error}
        </p>
      ) : null}

      <div className="scrollbar-sleek flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto p-3">
        {tab === 'contracts' ? (
          <>
            <p className="text-[11px] text-muted-foreground">
              {t(
                'settings.taskConsole.contracts.hint',
                'Active contracts are automatically injected into newly dispatched tasks in this collection.'
              )}
            </p>
            {adding ? (
              <div className="space-y-2 rounded-lg border border-border bg-muted/25 p-2.5">
                <div className="grid grid-cols-2 gap-2">
                  <Select
                    value={category}
                    onValueChange={(next) => setCategory(next as TaskConsoleContractCategory)}
                  >
                    <SelectTrigger size="xs" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent position="popper">
                      {CONTRACT_CATEGORIES.map((cat) => (
                        <SelectItem key={cat} value={cat}>
                          {categoryLabel(cat)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Input
                    value={key}
                    onChange={(event) => setKey(event.target.value)}
                    placeholder={t(
                      'settings.taskConsole.contracts.keyPlaceholder',
                      'Key (optional)'
                    )}
                  />
                </div>
                <Input
                  data-testid="contracts-title-input"
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  placeholder={t(
                    'settings.taskConsole.contracts.titlePlaceholder',
                    'Contract title (e.g. Export progress payload)'
                  )}
                />
                <Textarea
                  data-testid="contracts-value-input"
                  rows={3}
                  value={value}
                  onChange={(event) => setValue(event.target.value)}
                  placeholder={t(
                    'settings.taskConsole.contracts.valuePlaceholder',
                    'JSON schema, API contract, or invariant…'
                  )}
                />
                <div className="flex justify-end gap-1.5">
                  <Button type="button" size="xs" variant="ghost" onClick={() => setAdding(false)}>
                    {t('common.cancel', 'Cancel')}
                  </Button>
                  <Button
                    type="button"
                    size="xs"
                    data-testid="contracts-save-btn"
                    disabled={saving || !title.trim() || !value.trim()}
                    onClick={() => void submitNew()}
                  >
                    {t('settings.taskConsole.contracts.saveBtn', 'Save contract')}
                  </Button>
                </div>
              </div>
            ) : null}

            {state.contracts.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border p-5 text-center text-xs text-muted-foreground">
                {t(
                  'settings.taskConsole.contracts.empty',
                  'No shared contracts yet. Subtasks can publish contracts via mailbox replies or you can add them here.'
                )}
              </div>
            ) : (
              state.contracts.map((contract) => (
                <article
                  key={contract.id}
                  data-testid={`contract-card-${contract.key}`}
                  className="space-y-1.5 rounded-lg border border-border bg-card p-2.5 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                      <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-foreground">
                        {categoryLabel(contract.category)}
                      </span>
                      {contract.status === 'pending_confirm' ? (
                        <span className="rounded bg-status-warning-background px-1.5 py-0.5 text-[10px] font-medium text-status-warning-text">
                          {t('settings.taskConsole.contracts.pendingConfirm', 'Pending')}
                        </span>
                      ) : null}
                      <h4 className="truncate font-semibold text-foreground">{contract.title}</h4>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label={t('settings.taskConsole.contracts.delete', 'Delete contract')}
                      onClick={() => {
                        void deleteSharedContract(groupId, contract.id).then(setState)
                      }}
                    >
                      <Trash2 className="size-3" />
                    </Button>
                  </div>
                  <p className="rounded bg-muted/40 px-2 py-1.5 font-mono text-[11px] whitespace-pre-wrap wrap-anywhere text-foreground">
                    {contract.value}
                  </p>
                  <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                    <span className="truncate font-mono">@{contract.sourceAlias}</span>
                    <Button
                      type="button"
                      size="xs"
                      variant="ghost"
                      onClick={() => void syncToLedger(contract)}
                    >
                      <ClipboardCheck className="size-3" aria-hidden="true" />
                      {syncedId === contract.id
                        ? t('settings.taskConsole.contracts.synced', 'Logged')
                        : t('settings.taskConsole.contracts.logToLedger', 'Log to ledger')}
                    </Button>
                  </div>
                </article>
              ))
            )}
          </>
        ) : state.messages.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border p-5 text-center text-xs text-muted-foreground">
            {t(
              'settings.taskConsole.contracts.emptyMailbox',
              'No cross-task mailbox messages yet.'
            )}
          </div>
        ) : (
          state.messages.toReversed().map((msg) => (
            <article
              key={msg.id}
              data-testid={`mailbox-msg-${msg.id}`}
              className="space-y-1 rounded-lg border border-border bg-card p-2.5 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
                <span className="font-mono font-medium text-foreground">
                  @{msg.fromAlias} →{' '}
                  {msg.toAlias === 'all' || msg.toAlias === 'user'
                    ? msg.toAlias
                    : `@${msg.toAlias}`}
                </span>
                <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                  {msg.kind} · {msg.round}/{msg.maxRounds}
                </span>
              </div>
              <p className="font-medium text-foreground">{msg.topic}</p>
              <p className="whitespace-pre-wrap wrap-anywhere text-muted-foreground">{msg.body}</p>
            </article>
          ))
        )}
      </div>
    </aside>
  )
}
