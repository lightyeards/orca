import { AlertTriangle, CheckCircle2, FolderGit2, RefreshCw, Search, Wrench } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import type { TaskConsoleProjectEnvStatus } from '../../../../shared/task-console/task-console-types'

function canAutoSetupEnv(status: TaskConsoleProjectEnvStatus): boolean {
  return (
    status.gitAvailable &&
    (!status.hasNestedGit || status.hasInitialCommit) &&
    !status.worktreeReady &&
    !status.issues.includes('git-tree-unreadable') &&
    !status.issues.includes('check-failed')
  )
}

function issueDescription(
  status: TaskConsoleProjectEnvStatus,
  t: ReturnType<typeof useTranslate>
): string {
  const { issues } = status
  if (status.hasNestedGit && !status.hasInitialCommit) {
    return t(
      'settings.taskConsole.env.nestedBlocked',
      'This workspace contains nested repositories. Automatic initialization is disabled. Select a valid repository when creating a collection.'
    )
  }
  if (issues.includes('git-missing')) {
    return t(
      'settings.taskConsole.env.gitMissing',
      'Local Git was not found. Install Git to enable isolated Worktree branches.'
    )
  }
  if (issues.includes('not-git-repo')) {
    return t(
      'settings.taskConsole.env.notGitRepo',
      'This folder is not a Git repository yet, so tasks cannot use isolated Worktrees.'
    )
  }
  if (issues.includes('no-initial-commit')) {
    return t(
      'settings.taskConsole.env.noInitialCommit',
      'This Git repository has no initial commit yet, so Worktree branches cannot be created.'
    )
  }
  if (issues.includes('base-branch-missing')) {
    return t(
      'settings.taskConsole.env.baseBranchMissing',
      'The bound base branch ({{branch}}) could not be found in this repository, so a Worktree cannot be created from it.',
      { branch: status.detail || status.branch || '?' }
    )
  }
  if (issues.includes('git-tree-unreadable')) {
    return t(
      'settings.taskConsole.env.gitTreeUnreadable',
      'Git cannot read the repository tree objects for this branch, so isolated Worktrees cannot be created until the repository is repaired.'
    )
  }
  if (issues.includes('check-failed')) {
    return t(
      'settings.taskConsole.env.checkFailed',
      'Failed to verify the Git / Worktree environment. Recheck before creating isolated Worktrees.'
    )
  }
  return t(
    'settings.taskConsole.env.unbound',
    'This folder is still bound in shared-folder mode instead of Git Worktree mode.'
  )
}

function showDiagnosticDetail(status: TaskConsoleProjectEnvStatus): boolean {
  return Boolean(
    status.detail &&
    (status.issues.includes('git-tree-unreadable') || status.issues.includes('check-failed'))
  )
}

export function TaskConsoleNestedRepos({
  status,
  disabled,
  onSwitch
}: {
  status: TaskConsoleProjectEnvStatus
  disabled: boolean
  onSwitch: (path: string) => void
}): React.JSX.Element | null {
  const t = useTranslate()
  if (!status.nestedRepos?.length) {
    return null
  }
  return (
    <div className="min-w-0 space-y-1.5 rounded-lg border border-border bg-muted/30 p-2">
      <p className="font-medium">
        {t('settings.taskConsole.env.nestedFound', 'Git repositories in this workspace')}
      </p>
      <p className="text-muted-foreground">
        {t(
          'settings.taskConsole.env.nestedHint',
          'Switch to use a child repository for tasks. Agents receive the outer path for locating scripts. Worktrees only include committed files.'
        )}
      </p>
      <div className="scrollbar-sleek max-h-40 space-y-1 overflow-y-auto">
        {status.nestedRepos.map((repo) => (
          <Button
            key={repo.path}
            type="button"
            variant="outline"
            size="sm"
            className="w-full min-w-0 justify-start"
            disabled={disabled}
            title={`${repo.path} · ${repo.branch}`}
            onClick={() => onSwitch(repo.path)}
          >
            <FolderGit2 className="size-3.5 shrink-0" />
            <span className="truncate">
              {t('settings.taskConsole.env.switchRepo', 'Switch to {{path}}', {
                path: repo.relativePath
              })}
            </span>
            <span className="ml-auto max-w-[40%] truncate text-muted-foreground">
              {repo.branch}
            </span>
          </Button>
        ))}
      </div>
    </div>
  )
}

export function TaskConsoleProjectEnvBanner({
  status,
  settingUp,
  setupError,
  compact,
  onSetup,
  onRefresh
}: {
  status: TaskConsoleProjectEnvStatus
  settingUp: boolean
  setupError?: string | null
  compact?: boolean
  onSetup: () => void
  onRefresh?: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const canAutoSetup = canAutoSetupEnv(status)

  if (status.worktreeReady) {
    return (
      <div className="flex items-center gap-1.5 rounded-md border border-border/70 bg-muted/30 px-2.5 py-1.5 text-[11px] text-muted-foreground">
        <CheckCircle2 className="size-3.5 shrink-0 text-status-success" />
        <span className="truncate">
          {t('settings.taskConsole.env.ready', 'Git & Worktree ready ({{branch}})', {
            branch: status.branch
          })}
        </span>
      </div>
    )
  }

  return (
    <div
      role="status"
      data-testid="task-console-env-banner"
      className={`rounded-lg border border-status-warning/40 bg-status-warning/10 ${compact ? 'space-y-1.5 p-2 text-[11px]' : 'flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs'}`}
    >
      <div className="flex min-w-0 items-start gap-2">
        <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-status-warning" />
        <div className="min-w-0 space-y-0.5">
          <p className="font-medium text-foreground">
            {t('settings.taskConsole.env.notReadyTitle', 'Git / Worktree environment not ready')}
          </p>
          <p className="text-muted-foreground">{issueDescription(status, t)}</p>
          {canAutoSetup && !status.hasInitialCommit ? (
            <p className="text-muted-foreground">
              {t(
                'settings.taskConsole.env.initialFiles',
                'Setup commits all files Git includes in this folder. Check .gitignore first.'
              )}
            </p>
          ) : null}
          {showDiagnosticDetail(status) ? (
            <p className="break-all font-mono text-[11px] text-muted-foreground">{status.detail}</p>
          ) : null}
          {setupError ? <p className="text-destructive">{setupError}</p> : null}
        </div>
      </div>
      {canAutoSetup ? (
        <Button
          type="button"
          size={compact ? 'xs' : 'sm'}
          variant="outline"
          data-testid="task-console-env-setup-btn"
          disabled={settingUp}
          onClick={onSetup}
          className="shrink-0"
        >
          <FolderGit2 className="size-3.5" />
          {settingUp
            ? t('settings.taskConsole.env.settingUp', 'Setting up Git…')
            : t('settings.taskConsole.env.setupButton', 'Initialize Git environment')}
        </Button>
      ) : onRefresh ? (
        <Button
          type="button"
          size={compact ? 'xs' : 'sm'}
          variant="outline"
          data-testid="task-console-env-recheck-btn"
          disabled={settingUp}
          onClick={onRefresh}
          className="shrink-0"
        >
          <RefreshCw className="size-3.5" />
          {t('settings.taskConsole.env.recheckButton', 'Recheck environment')}
        </Button>
      ) : null}
    </div>
  )
}

export function TaskConsoleEnvPreflightGate({
  status,
  isPlan,
  settingUp,
  setupError,
  onSetupAndRun,
  onRefresh,
  onRunAsCheck,
  onRunShared,
  onCancel
}: {
  status: TaskConsoleProjectEnvStatus
  isPlan: boolean
  settingUp: boolean
  setupError?: string | null
  onSetupAndRun: () => void
  onRefresh?: () => void
  onRunAsCheck?: () => void
  onRunShared?: () => void
  onCancel: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const canAutoSetup = canAutoSetupEnv(status)
  return (
    <div
      role="alert"
      data-testid="task-console-env-preflight-gate"
      className="mb-2 space-y-2 rounded-xl border border-status-warning/50 bg-status-warning/10 p-3 text-xs"
    >
      <div className="flex items-start gap-2">
        <AlertTriangle className="mt-0.5 size-4 shrink-0 text-status-warning" />
        <div className="min-w-0 space-y-0.5">
          <p className="font-medium text-foreground">
            {isPlan
              ? t(
                  'settings.taskConsole.env.planRequiresGit',
                  'Multi-task plans require Git Worktree isolation first'
                )
              : t(
                  'settings.taskConsole.env.gateTitle',
                  'Set up Git & Worktree before dispatching code-edit tasks'
                )}
          </p>
          <p className="text-muted-foreground">{issueDescription(status, t)}</p>
          {canAutoSetup && !status.hasInitialCommit ? (
            <p className="text-muted-foreground">
              {t(
                'settings.taskConsole.env.initialFiles',
                'Setup commits all files Git includes in this folder. Check .gitignore first.'
              )}
            </p>
          ) : null}
          {showDiagnosticDetail(status) ? (
            <p className="break-all font-mono text-[11px] text-muted-foreground">{status.detail}</p>
          ) : null}
          {setupError ? <p className="text-destructive">{setupError}</p> : null}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {canAutoSetup ? (
          <Button
            type="button"
            size="sm"
            data-testid="task-console-preflight-setup-btn"
            disabled={settingUp}
            onClick={onSetupAndRun}
          >
            <FolderGit2 className="size-3.5" />
            {settingUp
              ? t('settings.taskConsole.env.settingUp', 'Setting up Git…')
              : t('settings.taskConsole.env.setupAndContinue', 'Initialize Git & continue')}
          </Button>
        ) : onRefresh ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            data-testid="task-console-preflight-recheck-btn"
            disabled={settingUp}
            onClick={onRefresh}
          >
            <RefreshCw className="size-3.5" />
            {t('settings.taskConsole.env.recheckButton', 'Recheck environment')}
          </Button>
        ) : null}
        {!isPlan && onRunAsCheck ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={settingUp}
            onClick={onRunAsCheck}
          >
            <Search className="size-3.5" />
            {t('settings.taskConsole.env.switchToCheck', 'Run as read-only check')}
          </Button>
        ) : null}
        {!isPlan && onRunShared ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={settingUp}
            onClick={onRunShared}
          >
            <Wrench className="size-3.5" />
            {t('settings.taskConsole.env.continueShared', 'Continue in shared folder')}
          </Button>
        ) : null}
        <Button
          type="button"
          size="sm"
          variant="ghost-muted"
          disabled={settingUp}
          onClick={onCancel}
          className="ml-auto"
        >
          {t('settings.taskConsole.groupForm.cancel', 'Cancel')}
        </Button>
      </div>
    </div>
  )
}

export function TaskConsoleComposerEnvSection({
  preflightPending,
  envStatus,
  settingUpEnv,
  envError,
  onSetupEnv,
  onRefreshEnv,
  onSetupAndRun,
  onRunAsCheck,
  onRunShared,
  onCancelPreflight
}: {
  preflightPending: { isPlan: boolean } | null
  envStatus?: TaskConsoleProjectEnvStatus | null
  settingUpEnv: boolean
  envError?: string | null
  onSetupEnv?: () => Promise<boolean>
  onRefreshEnv?: () => void
  onSetupAndRun: () => void
  onRunAsCheck: () => void
  onRunShared: () => void
  onCancelPreflight: () => void
}): React.JSX.Element | null {
  if (!envStatus || envStatus.worktreeReady) {
    return null
  }
  if (preflightPending) {
    return (
      <TaskConsoleEnvPreflightGate
        status={envStatus}
        isPlan={preflightPending.isPlan}
        settingUp={settingUpEnv}
        setupError={envError}
        onSetupAndRun={onSetupAndRun}
        onRefresh={onRefreshEnv}
        onRunAsCheck={preflightPending.isPlan ? undefined : onRunAsCheck}
        onRunShared={preflightPending.isPlan ? undefined : onRunShared}
        onCancel={onCancelPreflight}
      />
    )
  }
  if (!onSetupEnv && !onRefreshEnv) {
    return null
  }
  return (
    <div className="mb-2">
      <TaskConsoleProjectEnvBanner
        status={envStatus}
        settingUp={settingUpEnv}
        setupError={envError}
        onSetup={() => void onSetupEnv?.()}
        onRefresh={onRefreshEnv}
      />
    </div>
  )
}
