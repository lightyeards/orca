import type { TaskConsoleProjectEnvStatus } from '../../../../shared/task-console/task-console-types'
import type { Repo } from '../../../../shared/repository/repo-types'
import { useEffect, useMemo, useState } from 'react'
import { useAppStore } from '@/store'
import { withoutHiddenRepos } from '../../../../shared/project/catalog/hidden-projects'

export function useTaskConsoleProjects() {
  const repos = useAppStore((state) => state.repos)
  const activeRepoId = useAppStore((state) => state.activeRepoId)
  const [refreshKey, setRefreshKey] = useState(0)
  const [refreshState, setRefreshState] = useState<'checking' | 'idle' | 'failed'>('checking')
  const projects = useMemo(() => withoutHiddenRepos(repos), [repos])

  useEffect(() => {
    let current = true
    const state = useAppStore.getState()
    void state
      .fetchReposForAllHosts()
      .then(() => state.awaitLocalRepoCatalogSettlement())
      .then(
        () => {
          if (current) {
            setRefreshState('idle')
          }
        },
        () => {
          if (current) {
            setRefreshState('failed')
          }
        }
      )
    return () => {
      current = false
    }
  }, [refreshKey])

  return {
    projects,
    activeRepoId,
    refreshState,
    refresh: () => {
      setRefreshState('checking')
      setRefreshKey((key) => key + 1)
    }
  }
}

export function usePickedProjectEnv(picked: Repo | undefined, scanKey: number) {
  const [envStatus, setEnvStatus] = useState<TaskConsoleProjectEnvStatus | null>(null)
  const [settingUpEnv, setSettingUpEnv] = useState(false)
  const [envError, setEnvError] = useState<string | null>(null)

  const pickedId = picked?.id
  const pickedPath = picked?.path
  const pickedKind = picked?.kind

  useEffect(() => {
    const api = window.api?.taskConsole
    if (!pickedId || !pickedPath || !api?.inspectProjectEnv) {
      setEnvStatus(null)
      return
    }
    let active = true
    setEnvStatus(null)
    setEnvError(null)
    void api
      .inspectProjectEnv({ repoId: pickedId, repoPath: pickedPath })
      .then((status) => {
        if (active) {
          setEnvStatus(status)
        }
      })
      .catch((reason) => {
        if (active) {
          setEnvStatus({
            repoId: pickedId,
            repoPath: pickedPath,
            gitAvailable: true,
            isGitRepo: false,
            hasInitialCommit: false,
            branch: '',
            repoKind: pickedKind === 'folder' ? 'folder' : 'git',
            worktreeReady: false,
            issues: ['check-failed'],
            detail: reason instanceof Error ? reason.message : String(reason)
          })
        }
      })
    return () => {
      active = false
    }
  }, [pickedId, pickedKind, pickedPath, scanKey])

  return { envStatus, setEnvStatus, envError, setEnvError, settingUpEnv, setSettingUpEnv }
}
