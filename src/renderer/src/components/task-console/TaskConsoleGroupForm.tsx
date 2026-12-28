import { useState } from 'react'
import { Folder, FolderGit2, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '@/store'
import { selectWorktreesByRepo } from '@/store/workspaces/catalog/workspace-record-fields'
import { isRepoOnCatalogHost } from '../../../../shared/execution-host/execution-host'
import { getRepoHostIdentity } from '../../../../shared/repository/repo-host-identity'
import { isFolderRepo } from '../../../../shared/repository/repo-kind'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'

import { DEFAULT_CONSOLE_AGENTS } from './task-console-dispatcher'
import { aiGitInitSessionKey } from './task-console-ai-git-init'
import { normalizeRuntimePathForComparison } from '../../../../shared/file-access/cross-platform-path'
import { getRepoMainWorktreeId } from '../../../../shared/worktree/id'
import { TaskConsoleNestedRepos, TaskConsoleProjectEnvBanner } from './TaskConsoleProjectEnvBanner'
import { useTaskConsoleStore } from './task-console-store'
import { resolveTaskConsoleProjectBinding } from './task-console-projects'
import { usePickedProjectEnv, useTaskConsoleProjects } from './use-task-console-projects'

export function TaskConsoleGroupForm({ onClose }: { onClose: () => void }): React.JSX.Element {
  const t = useTranslate()
  const profiles = useTaskConsoleStore((state) => state.profiles)
  const { projects, activeRepoId, refreshState, refresh } = useTaskConsoleProjects()
  const [outerWorkspacePath, setOuterWorkspacePath] = useState<string>()
  const [scanKey, setScanKey] = useState(0)
  const [title, setTitle] = useState('')
  const [selectedProjectId, setSelectedProjectId] = useState('')
  const balancedProfileId = useTaskConsoleStore((state) => state.routingConfig.balancedProfileId)
  const projectEnvRevision = useTaskConsoleStore((state) => state.projectEnvRevision)
  const openAiGitInit = useTaskConsoleStore((state) => state.openAiGitInit)
  const [selectedMasterAgent, setMasterAgent] = useState<string | null>(null)
  const masterAgent =
    selectedMasterAgent ?? profiles.find(({ id }) => id === balancedProfileId)?.handle ?? 'claude'
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const localProjects = projects.filter(isRepoOnCatalogHost)
  const picked = selectedProjectId
    ? localProjects.find((repo) => getRepoHostIdentity(repo) === selectedProjectId)
    : (localProjects.find((repo) => repo.id === activeRepoId) ?? localProjects[0])

  const { envStatus, setEnvStatus, envError, setEnvError, settingUpEnv, setSettingUpEnv } =
    usePickedProjectEnv(picked, scanKey + projectEnvRevision)
  const busy = submitting || settingUpEnv

  const switchRepo = async (path: string): Promise<void> => {
    if (!picked || busy) {
      return
    }
    setSettingUpEnv(true)
    setError(null)
    try {
      const existing = localProjects.find(
        (repo) =>
          normalizeRuntimePathForComparison(repo.path) === normalizeRuntimePathForComparison(path)
      )
      const repo =
        existing ??
        (await useAppStore.getState().addRepoPath(path, 'git', { runtimeEnvironmentId: null }))
      if (
        !repo ||
        normalizeRuntimePathForComparison(repo.path) !== normalizeRuntimePathForComparison(path)
      ) {
        setError(
          t(
            'settings.taskConsole.groupForm.checkoutUnavailable',
            'Orca could not open this project’s checkout. Check the project and try again.'
          )
        )
      } else {
        setOuterWorkspacePath(picked.path)
        setSelectedProjectId(getRepoHostIdentity(repo))
        setEnvStatus(null)
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    }
    setSettingUpEnv(false)
  }

  const setupPickedEnv = async (): Promise<boolean> => {
    const api = window.api?.taskConsole
    if (!picked || !api?.setupGitEnv || busy) {
      return false
    }
    setSettingUpEnv(true)
    setEnvError(null)
    try {
      const result = await api.setupGitEnv({ repoId: picked.id, repoPath: picked.path })
      setEnvStatus(result.status)
      const syncedGroups = result.updatedGroups?.length
        ? result.updatedGroups
        : result.group
          ? [result.group]
          : []
      for (const updated of syncedGroups) {
        useTaskConsoleStore.getState().upsertGroup(updated)
      }
      if (result.error) {
        setEnvError(result.error)
        return false
      }
      const appState = useAppStore.getState()
      await appState.fetchReposForAllHosts()
      await appState.awaitLocalRepoCatalogSettlement()
      await appState.fetchWorktrees(picked.id, { forceLocalOwner: true })
      return result.status.worktreeReady
    } catch (reason) {
      setEnvError(reason instanceof Error ? reason.message : String(reason))
      return false
    } finally {
      setSettingUpEnv(false)
    }
  }

  const create = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault()
    if (!picked || busy) {
      return
    }
    const api = window.api?.taskConsole
    if (!api) {
      setError(
        t(
          'settings.taskConsole.groupForm.storageUnavailable',
          'Open Orca desktop to create a collection.'
        )
      )
      return
    }
    setError(null)
    setSubmitting(true)
    try {
      const folder = isFolderRepo(picked)
      const refreshed =
        folder ||
        (await useAppStore.getState().fetchWorktrees(picked.id, { forceLocalOwner: true }))
      const stateAfterRefresh = useAppStore.getState()
      const repo = stateAfterRefresh.repos.find(
        (candidate) => candidate.id === picked.id && isRepoOnCatalogHost(candidate)
      )
      const aiInitReady = Boolean(
        useTaskConsoleStore.getState().aiGitInitSessions[aiGitInitSessionKey(picked.path)]
          ?.worktreeReady
      )
      const binding =
        refreshed &&
        repo &&
        isFolderRepo(repo) === folder &&
        resolveTaskConsoleProjectBinding(
          repo,
          folder ? [] : (selectWorktreesByRepo(stateAfterRefresh)[repo.id] ?? []),
          { allowUnbornGit: Boolean(envStatus && !envStatus.hasInitialCommit && !aiInitReady) }
        )
      if (!binding) {
        setError(
          t(
            'settings.taskConsole.groupForm.checkoutUnavailable',
            'Orca could not open this project’s checkout. Check the project and try again.'
          )
        )
        setSubmitting(false)
        return
      }
      const state = useTaskConsoleStore.getState()
      const group = await api.createGroup({
        title:
          title.trim() ||
          t('settings.taskConsole.groupForm.defaultTitle', 'Collection {{number}}', {
            number: state.groups.length + 1
          }),
        ...binding,
        outerWorkspacePath,
        masterAgent
      })
      onClose()
      await state.showCreatedGroup(group)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    }
    setSubmitting(false)
  }

  const titleLabel = t('settings.taskConsole.groupForm.title', 'Collection name')
  const projectLabel = t('settings.taskConsole.groupForm.project', 'Project')
  const remoteLabel = t('settings.taskConsole.groupForm.remote', 'Remote')
  return (
    <form
      data-testid="task-console-create-group-form"
      onSubmit={(event) => void create(event)}
      className="space-y-2 border-b border-border bg-muted/40 p-3 text-xs"
    >
      <Input
        data-testid="task-console-group-title-input"
        type="text"
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        aria-label={titleLabel}
        placeholder={titleLabel}
        disabled={busy}
        autoFocus
      />
      <Select
        value={picked ? getRepoHostIdentity(picked) : ''}
        onValueChange={(value) => {
          setOuterWorkspacePath(undefined)
          setSelectedProjectId(value)
          setError(null)
        }}
        disabled={projects.length === 0 || busy}
      >
        <SelectTrigger
          size="sm"
          density="compact"
          data-testid="task-console-project-select"
          aria-label={projectLabel}
          className="w-full min-w-0"
        >
          <SelectValue
            placeholder={
              refreshState === 'checking'
                ? t('settings.taskConsole.groupForm.syncing', 'Syncing projects…')
                : t('settings.taskConsole.groupForm.pickProject', 'Select a project')
            }
          >
            {picked ? (
              <span className="flex min-w-0 items-center gap-2" title={picked.path}>
                {isFolderRepo(picked) ? (
                  <Folder className="size-4 shrink-0" />
                ) : (
                  <FolderGit2 className="size-4 shrink-0" />
                )}
                <span className="min-w-0 truncate">{picked.displayName}</span>
              </span>
            ) : undefined}
          </SelectValue>
        </SelectTrigger>
        <SelectContent position="popper" align="start" className="max-w-96">
          <SelectGroup>
            <SelectLabel>{t('settings.taskConsole.groupForm.projects', 'Projects')}</SelectLabel>
            {projects.map((repo) => {
              const itemId = getRepoHostIdentity(repo)
              const local = isRepoOnCatalogHost(repo)
              return (
                <SelectItem key={itemId} value={itemId} title={repo.path} disabled={!local}>
                  {isFolderRepo(repo) ? (
                    <Folder className="size-4" />
                  ) : (
                    <FolderGit2 className="size-4" />
                  )}
                  <span className="min-w-0 truncate">{repo.displayName}</span>
                  {!local ? (
                    <span className="text-xs text-muted-foreground">{remoteLabel}</span>
                  ) : null}
                </SelectItem>
              )
            })}
          </SelectGroup>
        </SelectContent>
      </Select>
      <div className="flex flex-wrap items-center justify-between gap-1">
        <Button
          size="xs"
          variant="ghost"
          type="button"
          disabled={busy}
          onClick={() => useAppStore.getState().openModal('add-repo')}
        >
          <Plus className="size-4" />
          {t('settings.taskConsole.groupForm.addProject', 'Add project')}
        </Button>
        <Button
          size="xs"
          variant="ghost"
          type="button"
          disabled={busy || refreshState === 'checking'}
          onClick={() => {
            refresh()
            setScanKey((key) => key + 1)
          }}
        >
          {refreshState === 'checking'
            ? t('settings.taskConsole.groupForm.syncing', 'Syncing projects…')
            : t('settings.taskConsole.groupForm.refresh', 'Refresh projects')}
        </Button>
      </div>
      <Select value={masterAgent} onValueChange={setMasterAgent} disabled={busy}>
        <SelectTrigger
          size="sm"
          density="compact"
          data-testid="task-console-master-agent-select"
          aria-label={t('settings.taskConsole.groupForm.masterAgent', 'Master Agent or preset')}
          className="w-full min-w-0"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent position="popper" align="start" className="max-w-96">
          {profiles.length > 0 ? (
            <SelectGroup>
              <SelectLabel>
                {t('settings.taskConsole.groupForm.masterPreset', 'Master preset')}
              </SelectLabel>
              {profiles.map((profile) => (
                <SelectItem key={profile.id} value={profile.handle}>
                  @{profile.handle} {profile.defaultModel ? `· ${profile.defaultModel}` : ''}
                </SelectItem>
              ))}
            </SelectGroup>
          ) : null}
          <SelectGroup>
            <SelectLabel>
              {t('settings.taskConsole.groupForm.masterAgentList', 'Master Agent')}
            </SelectLabel>
            {DEFAULT_CONSOLE_AGENTS.map((agent) => (
              <SelectItem key={agent} value={agent}>
                {agent}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
      {outerWorkspacePath ? (
        <p className="break-all text-muted-foreground">
          {t('settings.taskConsole.env.outerPath', 'Outer workspace for scripts · {{path}}', {
            path: outerWorkspacePath
          })}
        </p>
      ) : null}
      {refreshState === 'failed' ? (
        <p role="status" className="text-muted-foreground">
          {t(
            'settings.taskConsole.groupForm.refreshFailed',
            'Could not refresh projects. Try again.'
          )}
        </p>
      ) : !localProjects.length && refreshState !== 'checking' ? (
        <p className="text-muted-foreground">
          {t(
            'settings.taskConsole.groupForm.needLocalProject',
            'Add a local project to create a collection.'
          )}
        </p>
      ) : picked && envStatus?.repoId === picked.id && envStatus.repoPath === picked.path ? (
        <>
          <TaskConsoleNestedRepos
            status={envStatus}
            disabled={busy}
            onSwitch={(path) => void switchRepo(path)}
          />
          {envStatus.nestedRepos?.length && !envStatus.hasInitialCommit ? (
            envError ? (
              <p className="break-all text-destructive">{envError}</p>
            ) : null
          ) : (
            <TaskConsoleProjectEnvBanner
              status={envStatus}
              settingUp={settingUpEnv || submitting}
              setupError={envError}
              compact
              onSetup={() => void setupPickedEnv()}
              onAiSetup={() => {
                setEnvError(null)
                openAiGitInit({
                  repoId: picked.id,
                  repoPath: picked.path,
                  repoName: picked.displayName,
                  worktreeId: getRepoMainWorktreeId(picked),
                  isGitRepo: Boolean(envStatus?.isGitRepo),
                  fallbackAgent: masterAgent
                })
              }}
              onRefresh={() => setScanKey((key) => key + 1)}
            />
          )}
        </>
      ) : picked && isFolderRepo(picked) ? (
        <p className="text-muted-foreground">
          {t(
            'settings.taskConsole.groupForm.folderHint',
            'Tasks in a folder project may share its files.'
          )}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="break-words text-destructive">
          {error}
        </p>
      ) : null}
      <div className="flex justify-end gap-1.5 border-t border-border/60 pt-2">
        <Button
          type="button"
          size="sm"
          variant="ghost"
          data-testid="task-console-create-group-collapse-btn"
          onClick={onClose}
          disabled={busy}
        >
          {t('settings.taskConsole.groupForm.collapse', 'Collapse form')}
        </Button>
        <Button
          data-testid="task-console-create-group-submit"
          type="submit"
          size="sm"
          disabled={
            !picked ||
            busy ||
            Boolean(envStatus?.hasNestedGit && !envStatus.hasInitialCommit && !isFolderRepo(picked))
          }
        >
          {submitting
            ? t('settings.taskConsole.groupForm.creating', 'Creating…')
            : t('settings.taskConsole.groupForm.create', 'Create collection')}
        </Button>
      </div>
    </form>
  )
}
