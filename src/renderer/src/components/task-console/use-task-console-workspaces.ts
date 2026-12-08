import { useEffect, useMemo, useState } from 'react'
import { useAppStore } from '@/store'
import { selectWorktreesByRepo } from '@/store/workspaces/catalog/workspace-record-fields'
import {
  isLocalGitProject,
  taskConsoleWorkspaceOptions,
  type TaskConsoleWorkspaceOption
} from './task-console-workspace-options'

export function useTaskConsoleWorkspaces(open: boolean) {
  const repos = useAppStore((state) => state.repos)
  const worktrees = useAppStore(selectWorktreesByRepo)
  const activeWorktreeId = useAppStore((state) => state.activeWorktreeId)
  const workspaceComposerOpen = useAppStore(
    (state) => state.activeModal === 'new-workspace-composer'
  )
  const [refreshKey, setRefreshKey] = useState(0)
  const [refreshState, setRefreshState] = useState<'idle' | 'checking' | 'failed'>('idle')
  const options = useMemo(() => taskConsoleWorkspaceOptions(repos, worktrees), [repos, worktrees])

  useEffect(() => {
    if (!open || workspaceComposerOpen) {
      return
    }
    let current = true
    setRefreshState('checking')
    const refresh = async (): Promise<void> => {
      try {
        await useAppStore.getState().fetchRepos({ runtimeEnvironmentId: null, throwOnError: true })
        const state = useAppStore.getState()
        const projects = state.repos.filter(isLocalGitProject)
        let ok = true
        // This uses the same coalesced refresh and store updates as the Workspaces sidebar.
        for (let index = 0; current && index < projects.length; index += 4) {
          const batch = await Promise.all(
            projects
              .slice(index, index + 4)
              .map((project) => state.fetchWorktrees(project.id, { forceLocalOwner: true }))
          )
          ok = batch.every(Boolean) && ok
        }
        if (current) {
          setRefreshState(ok ? 'idle' : 'failed')
        }
      } catch {
        if (current) {
          setRefreshState('failed')
        }
      }
    }
    void refresh()
    return () => {
      current = false
    }
  }, [open, refreshKey, workspaceComposerOpen])

  return {
    options,
    activeWorktreeId,
    refreshState,
    refresh: () => setRefreshKey((key) => key + 1),
    openComposer: (option: TaskConsoleWorkspaceOption | undefined) => {
      const { openModal } = useAppStore.getState()
      openModal('new-workspace-composer', {
        initialRepoId: option?.repoId,
        telemetrySource: 'sidebar'
      })
    }
  }
}
