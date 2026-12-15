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
