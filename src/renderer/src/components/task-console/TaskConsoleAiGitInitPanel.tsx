import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  FolderOpen,
  Loader2,
  RefreshCw,
  Sparkles,
  Square,
  X
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import NativeChatView from '@/components/native-chat/NativeChatView'
import { useStructuredAgentSessionRead } from '@/components/native-chat/session/structured/read/use-structured-agent-session-read'
import { useTranslate } from '@/i18n/use-translate'
import { latestStructuredAgentSessionTurn } from '../../../../shared/agent-session/view/structured-agent-session-live-turn'
import {
  resolveAiGitInitConfig,
  type TaskConsoleAiGitInitSession
} from './task-console-ai-git-init'
import { LOCAL_RUNTIME_TARGET } from './task-console-session-runtime'
import { useTaskConsoleStore } from './task-console-store'

function TaskConsoleAiGitInitEnvWatcher({
  session
}: {
  session: TaskConsoleAiGitInitSession
}): null {
  const syncAiGitInitEnv = useTaskConsoleStore((state) => state.syncAiGitInitEnv)
  const sessionId = session.sessionId ?? ''
  const { state, readCurrent } = useStructuredAgentSessionRead({
    sessionId,
    target: LOCAL_RUNTIME_TARGET,
    isViewed: false
  })
  const latestTurn =
    state.latestTurn === undefined
      ? latestStructuredAgentSessionTurn(state.items)
      : state.latestTurn
  const working = state.working ?? latestTurn?.turn.state === 'running'
  const settledTurnId = !working ? (latestTurn?.turn.turnId ?? '') : ''
  const prevWorkingRef = useRef(false)
  const syncedTurnRef = useRef('')

  useEffect(() => {
    if (!sessionId || session.worktreeReady) {
      return
    }
    void syncAiGitInitEnv(session.key)
  }, [session.key, session.worktreeReady, sessionId, syncAiGitInitEnv])

  useEffect(() => {
    if (!readCurrent || !sessionId || session.worktreeReady) {
      return
    }
    const justSettled = prevWorkingRef.current && !working
    prevWorkingRef.current = working
    if (justSettled || (settledTurnId && settledTurnId !== syncedTurnRef.current)) {
      if (settledTurnId) {
        syncedTurnRef.current = settledTurnId
      }
      void syncAiGitInitEnv(session.key)
    }
  }, [
    readCurrent,
    session.key,
    session.worktreeReady,
    sessionId,
    settledTurnId,
    syncAiGitInitEnv,
    working
  ])

  return null
}

export function TaskConsoleAiGitInitPanel({
  session,
  visible
}: {
  session: TaskConsoleAiGitInitSession
  visible: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const profiles = useTaskConsoleStore((state) => state.profiles)
  const routingConfig = useTaskConsoleStore((state) => state.routingConfig)
  const minimizeAiGitInit = useTaskConsoleStore((state) => state.minimizeAiGitInit)
  const restartAiGitInit = useTaskConsoleStore((state) => state.restartAiGitInit)
  const requestCloseAiGitInit = useTaskConsoleStore((state) => state.requestCloseAiGitInit)
  const syncAiGitInitEnv = useTaskConsoleStore((state) => state.syncAiGitInitEnv)
  const [copiedPath, setCopiedPath] = useState(false)

  const handleRetryStart = (): void => {
    const nextConfig = resolveAiGitInitConfig({
      routingConfig,
      profiles,
      fallbackAgent: session.agent,
      fallbackModel: session.model
    })
    restartAiGitInit(session.key, nextConfig)
  }

  const handleCopyPath = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(session.repoPath)
      setCopiedPath(true)
      setTimeout(() => setCopiedPath(false), 1500)
    } catch {
      // Clipboard may be unavailable in restricted contexts.
    }
  }

  return (
    <section
      data-testid="task-console-ai-git-panel"
      aria-label={session.repoName}
      className="flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-background"
    >
      {session.sessionId && !session.worktreeReady ? (
        <TaskConsoleAiGitInitEnvWatcher session={session} />
      ) : null}

      <header className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-border bg-background px-3">
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                size="icon-sm"
                variant="ghost-muted"
                data-testid="task-console-ai-git-minimize-btn"
                aria-label={t('settings.taskConsole.env.aiBackButton', 'Background')}
                onClick={minimizeAiGitInit}
                className="shrink-0"
              >
                <ArrowLeft className="size-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom" align="start">
              {t(
                'settings.taskConsole.env.aiRunInBackground',
                'Return to workspace while keeping AI setup running in the background'
              )}
            </TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <h2
                data-testid="task-console-ai-git-repo-name"
                className="min-w-0 truncate text-sm font-semibold text-foreground"
              >
                {session.repoName}
              </h2>
            </TooltipTrigger>
            <TooltipContent side="bottom" align="start" className="max-w-lg">
              <span className="break-all font-mono">{session.repoPath}</span>
            </TooltipContent>
          </Tooltip>

          <Popover>
            <PopoverTrigger asChild>
              <Button
                type="button"
                size="icon-xs"
                variant="ghost-muted"
                data-testid="task-console-ai-git-path-btn"
                title={t('settings.taskConsole.env.aiShowFullPath', 'Show full path')}
                aria-label={t('settings.taskConsole.env.aiShowFullPath', 'Show full path')}
                className="shrink-0"
              >
                <FolderOpen className="size-3.5" />
              </Button>
            </PopoverTrigger>
            <PopoverContent
              data-testid="task-console-ai-git-path-popover"
              tone="panel"
              side="bottom"
              align="start"
              className="w-auto max-w-lg"
            >
              <div className="flex items-center gap-2 px-3 py-2">
                <span className="min-w-0 flex-1 break-all font-mono text-xs text-foreground">
                  {session.repoPath}
                </span>
                <Button
                  type="button"
                  size="icon-xs"
                  variant="ghost-muted"
                  data-testid="task-console-ai-git-copy-path-btn"
                  aria-label={t('settings.taskConsole.env.aiCopyPath', 'Copy path')}
                  onClick={() => void handleCopyPath()}
                  className="shrink-0"
                >
                  {copiedPath ? (
                    <Check className="size-3.5 text-status-success" />
                  ) : (
                    <Copy className="size-3.5" />
                  )}
                </Button>
              </div>
            </PopoverContent>
          </Popover>

          {session.worktreeReady ? (
            <span
              data-testid="task-console-ai-git-ready-badge"
              className="ml-1 inline-flex shrink-0 items-center gap-1 rounded-full bg-status-success/10 px-2 py-0.5 text-[11px] font-medium text-status-success"
            >
              <CheckCircle2 className="size-3 shrink-0" />
              <span>
                {session.readyBranch
                  ? t('settings.taskConsole.env.aiReadyWithBranch', 'Git ready · {{branch}}', {
                      branch: session.readyBranch
                    })
                  : t('settings.taskConsole.env.aiReady', 'Git ready')}
              </span>
            </span>
          ) : session.syncingEnv ? (
            <span className="ml-1 inline-flex shrink-0 items-center gap-1 text-[11px] text-muted-foreground">
              <Loader2 className="size-3 animate-spin" />
              <span>{t('settings.taskConsole.env.aiSyncingWorktree', 'Binding Worktree…')}</span>
            </span>
          ) : null}
        </div>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              size="icon-sm"
              variant="ghost-muted"
              data-testid="task-console-ai-git-close-btn"
              aria-label={t('settings.taskConsole.env.aiCloseSession', 'End setup')}
              disabled={session.syncingEnv}
              onClick={() => void requestCloseAiGitInit(session.key)}
              className="shrink-0"
            >
              <X className="size-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom" align="end">
            {t('settings.taskConsole.env.aiCloseSession', 'End setup')}
          </TooltipContent>
        </Tooltip>
      </header>

      <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-background">
        {session.startError ? (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-destructive/30 bg-destructive/10 px-4 py-2 text-xs text-destructive">
            <span className="min-w-0 break-words">{session.startError}</span>
            <Button type="button" size="xs" variant="outline" onClick={handleRetryStart}>
              <RefreshCw className="size-3" />
              {t('settings.taskConsole.env.aiDialogRetry', 'Retry')}
            </Button>
          </div>
        ) : null}
        {session.setupError ? (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-destructive/30 bg-destructive/10 px-4 py-2 text-xs text-destructive">
            <span className="min-w-0 break-words">{session.setupError}</span>
            <Button
              type="button"
              size="xs"
              variant="outline"
              disabled={session.syncingEnv}
              onClick={() => void syncAiGitInitEnv(session.key)}
            >
              <RefreshCw className="size-3" />
              {t('settings.taskConsole.env.aiDialogRetry', 'Retry')}
            </Button>
          </div>
        ) : null}
        {session.sessionId && session.sessionAgent ? (
          <NativeChatView
            key={session.sessionId}
            mode="structured"
            tabId={`ai-git-init:${session.sessionId}`}
            sessionId={session.sessionId}
            target={LOCAL_RUNTIME_TARGET}
            agent={session.sessionAgent}
            isVisible={visible}
            isFocusedGroup={visible}
          />
        ) : (
          <div className="flex flex-1 items-center justify-center gap-2 p-6 text-xs text-muted-foreground">
            {session.starting ? <Loader2 className="size-4 animate-spin" /> : null}
            <span>
              {session.starting
                ? t('settings.taskConsole.env.aiDialogStarting', 'Starting setup session…')
                : t('settings.taskConsole.env.aiDialogTitle', 'AI Git setup')}
            </span>
          </div>
        )}
      </div>
    </section>
  )
}

export function TaskConsoleAiGitInitStatusCard({
  compact,
  focused,
  onView,
  onStop
}: {
  compact?: boolean
  focused: boolean
  onView?: () => void
  onStop?: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const showView = !focused && Boolean(onView)
  return (
    <div
      role="status"
      data-testid="task-console-env-ai-running-banner"
      className={`rounded-lg border border-primary/30 bg-primary/5 ${compact ? 'space-y-2 p-2 text-[11px]' : 'flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs'}`}
    >
      <div className="flex min-w-0 items-start gap-2">
        <Loader2 className="mt-0.5 size-3.5 shrink-0 animate-spin text-primary" />
        <div className="min-w-0 space-y-0.5">
          <p className="font-medium text-foreground">
            {t('settings.taskConsole.env.aiInProgressTitle', 'AI is setting up Git…')}
          </p>
          <p className="text-muted-foreground">
            {focused
              ? t(
                  'settings.taskConsole.env.aiInProgressFocusedHint',
                  'Confirm in the chat on the right. Worktree will bind automatically once done.'
                )
              : t(
                  'settings.taskConsole.env.aiInProgressBackgroundHint',
                  'Running in the background. Status will update automatically once done.'
                )}
          </p>
        </div>
      </div>
      {showView || onStop ? (
        <div
          className={
            compact
              ? 'flex items-center justify-end gap-1.5 border-t border-border/50 pt-1.5'
              : 'flex shrink-0 items-center gap-1.5'
          }
        >
          {showView ? (
            <Button
              type="button"
              size={compact ? 'xs' : 'sm'}
              variant="outline"
              data-testid="task-console-env-ai-view-btn"
              onClick={onView}
              className={compact ? 'min-w-0 flex-1' : 'shrink-0'}
            >
              <Sparkles className="size-3.5" />
              {t('settings.taskConsole.env.aiViewProgress', 'View progress')}
            </Button>
          ) : null}
          {onStop ? (
            <Button
              type="button"
              size={compact ? 'xs' : 'sm'}
              variant={compact ? 'outline' : 'ghost-muted'}
              data-testid="task-console-env-ai-stop-btn"
              onClick={onStop}
              className="shrink-0"
            >
              <Square className="size-2.5 fill-current" />
              {compact && showView
                ? t('settings.taskConsole.env.aiStopShort', 'Stop')
                : t('settings.taskConsole.env.aiStopButton', 'Stop setup')}
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
