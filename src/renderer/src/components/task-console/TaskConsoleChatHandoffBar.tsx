import React, { useState } from 'react'
import { ArrowLeft, Check, ClipboardCheck, Sparkles, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import type {
  TaskConsoleGroupDetail,
  TaskConsoleTask
} from '../../../../shared/task-console/task-console-types'
import { distillTaskConsoleDecisions } from './task-console-decision-service'
import { DECISIONS_TAB_ID, MASTER_TAB_ID, useTaskConsoleStore } from './task-console-store'

export function TaskConsoleChatHandoffBar({
  detail,
  task
}: {
  detail: TaskConsoleGroupDetail
  task: TaskConsoleTask
}): React.JSX.Element | null {
  const t = useTranslate()
  const chatHandoff = useTaskConsoleStore((state) => state.chatHandoff)
  const setChatHandoff = useTaskConsoleStore((state) => state.setChatHandoff)
  const setActiveConsoleTabId = useTaskConsoleStore((state) => state.setActiveConsoleTabId)
  const [distilling, setDistilling] = useState(false)
  const [savedNotice, setSavedNotice] = useState<string | null>(null)

  if (!chatHandoff || chatHandoff.groupId !== detail.group.id || chatHandoff.taskId !== task.id) {
    return null
  }

  const distillNow = async (): Promise<void> => {
    if (distilling) {
      return
    }
    setDistilling(true)
    setSavedNotice(null)
    try {
      const { added } = await distillTaskConsoleDecisions({
        detail,
        focusTaskId: task.id
      })
      setSavedNotice(
        added > 0
          ? t('settings.taskConsole.handoff.distilledAdded', 'Logged {{count}} decision(s)', {
              count: added
            })
          : t('settings.taskConsole.handoff.distilledNone', 'Ledger up to date')
      )
    } catch (reason) {
      useTaskConsoleStore
        .getState()
        .setError(reason instanceof Error ? reason.message : String(reason))
    }
    setDistilling(false)
  }

  return (
    <div
      data-testid="task-console-chat-handoff-bar"
      className="flex flex-wrap items-center justify-between gap-2 border-b border-status-warning-border bg-status-warning-background/60 px-3 py-1.5 text-xs"
    >
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <span className="shrink-0 rounded-full bg-status-warning-background px-2 py-0.5 text-[11px] font-medium text-status-warning-text">
          {t('settings.taskConsole.handoff.badge', 'From pending confirmation')}
        </span>
        <span className="truncate font-medium text-foreground" title={chatHandoff.reason}>
          {chatHandoff.title}
          {chatHandoff.reason ? ` · ${chatHandoff.reason}` : ''}
        </span>
        <span className="hidden shrink-0 items-center gap-1 rounded bg-background/80 px-1.5 py-0.5 text-[10px] text-muted-foreground sm:inline-flex">
          <Sparkles className="size-3 text-status-success" aria-hidden="true" />
          {t('settings.taskConsole.handoff.autoCapture', 'Auto-captures into Confirmation Ledger')}
        </span>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        {savedNotice ? (
          <Button
            type="button"
            size="xs"
            variant="ghost"
            onClick={() => setActiveConsoleTabId(DECISIONS_TAB_ID)}
          >
            <Check className="size-3 text-status-success" aria-hidden="true" />
            {savedNotice}
          </Button>
        ) : null}
        <Button
          type="button"
          size="xs"
          variant="outline"
          disabled={distilling}
          onClick={() => void distillNow()}
        >
          <ClipboardCheck className="size-3" aria-hidden="true" />
          {distilling
            ? t('settings.taskConsole.decisions.distilling', 'Distilling…')
            : t('settings.taskConsole.handoff.captureNow', 'Log to ledger')}
        </Button>
        <Button
          type="button"
          size="xs"
          variant="ghost"
          onClick={() => setActiveConsoleTabId(MASTER_TAB_ID)}
        >
          <ArrowLeft className="size-3" aria-hidden="true" />
          {t('settings.taskConsole.handoff.backToMaster', 'Back to master')}
        </Button>
        <Button
          type="button"
          size="icon-xs"
          variant="ghost"
          aria-label={t('settings.taskConsole.handoff.closeBanner', 'Dismiss banner')}
          onClick={() => setChatHandoff(null)}
        >
          <X className="size-3.5" />
        </Button>
      </div>
    </div>
  )
}
