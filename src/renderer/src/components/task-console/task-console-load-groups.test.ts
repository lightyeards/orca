import { afterEach, expect, it, vi } from 'vitest'
import type { TaskConsoleGroup } from '../../../../shared/task-console/task-console-types'
import { useTaskConsoleStore } from './task-console-store'

const initialState = useTaskConsoleStore.getInitialState()
afterEach(() => {
  vi.unstubAllGlobals()
  useTaskConsoleStore.setState(initialState, true)
})

it('keeps a newly created group selected when the previous search returns late', async () => {
  const group: TaskConsoleGroup = {
    id: 'new',
    title: 'New group',
    workspaceId: 'one',
    repoId: 'repo',
    repoPath: 'C:\\repo',
    baseBranch: 'main',
    masterAgent: 'claude',
    masterSessionId: null,
    createdAt: 1,
    updatedAt: 1
  }
  const oldSearch = Promise.withResolvers<TaskConsoleGroup[]>()
  vi.stubGlobal('window', {
    api: {
      taskConsole: {
        listGroups: async ({ query }: { query: string }) => (query ? oldSearch.promise : [group]),
        getGroupDetail: async () => ({ group, tasks: [], messages: [] })
      }
    }
  })

  const store = useTaskConsoleStore.getState()
  store.setSearchQuery('old filter')
  await store.showCreatedGroup(group)
  oldSearch.resolve([])
  await Promise.resolve()
  await Promise.resolve()

  expect(useTaskConsoleStore.getState()).toMatchObject({
    activeGroupId: 'new',
    detail: { group },
    groups: [group],
    searchQuery: ''
  })
})
