import { afterEach, expect, it, vi } from 'vitest'
import type {
  TaskConsoleGroupDetail,
  TaskConsoleTask,
  UpdateTaskConsoleTaskPatch
} from '../../../../shared/task-console/task-console-types'
import { dispatchTaskConsoleMessage } from './task-console-dispatcher'
import { recoverFailedTask } from './task-console-recovery'
import { useTaskConsoleStore } from './task-console-store'

const mocks = vi.hoisted(() => ({ create: vi.fn(), send: vi.fn(), history: vi.fn() }))
vi.mock('./task-console-session-runtime', async () => ({
  resolveProfileByHandle: (await import('./task-console-session-operation')).resolveProfileByHandle,
  assertTaskConsoleFollowupSession: vi.fn(),
  createTaskConsoleSession: mocks.create,
  sendTaskConsoleTurn: mocks.send,
  readTaskConsoleHistory: mocks.history
}))
vi.mock('./task-console-master-send', () => ({ sendTaskConsoleMasterMessage: vi.fn() }))
vi.mock('./task-console-suggestions', () => ({ createTaskConsoleSuggestion: vi.fn() }))

function setup() {
  const groupId = 'g'
  const task: TaskConsoleTask = {
    id: 't',
    groupId,
    agent: 'claude',
    alias: 'claudeds0001',
    title: 'Inspect',
    profileId: 'p',
    model: 'm',
    effort: '',
    taskKind: 'work',
    status: 'error',
    prompt: '根据日志检查报错原因，只做检查，不要修改代码。',
    worktreeId: null,
    worktreePath: null,
    branchName: null,
    sessionId: null,
    lastSummary: null,
    archived: true,
    tabId: 'tab',
    surface: 'native-chat',
    errorMessage: 'unable to read tree',
    createdAt: 1,
    updatedAt: 2
  }
  const image = {
    id: 'pic',
    localPath: 'image.png',
    fileName: 'image.png',
    mimeType: 'image/png',
    sizeBytes: 42
  }
  const detail: TaskConsoleGroupDetail = {
    group: {
      id: groupId,
      title: 'demo',
      repoId: 'r',
      repoPath: 'repo',
      workspaceId: 'main',
      baseBranch: 'main',
      masterAgent: 'claude',
      masterSessionId: null,
      createdAt: 1,
      updatedAt: 1
    },
    tasks: [task],
    messages: [
      {
        id: 'a',
        groupId,
        taskId: task.id,
        content: task.prompt,
        senderKind: 'user',
        senderAlias: 'user',
        activityKind: 'dispatch',
        targetAlias: task.alias,
        attachments: [image],
        createdAt: 1
      }
    ]
  }
  const profiles = [
    {
      id: 'p',
      baseAgent: 'claude',
      handle: 'claudeds',
      defaultModel: 'm',
      updatedAt: 2,
      envOverrides: {}
    }
  ]
  let current = task
  const api = {
    getGroupDetail: async () => ({ ...detail, tasks: [current] }),
    listPlanProfiles: async () => profiles,
    recoverTask: vi.fn(({ checkOnly }) => {
      current = {
        ...current,
        taskKind: checkOnly ? 'reference' : 'work',
        archived: false,
        status: 'running',
        errorMessage: null,
        sessionId: null
      }
      return current
    }),
    resolvePromptLayers: async () => ({ composedSystemBlock: '' }),
    updateTask: vi.fn(({ patch }: { patch: UpdateTaskConsoleTaskPatch }) => {
      current = { ...current, ...patch }
      return current
    }),
    appendMessage: vi.fn((data) => ({ ...data, id: 'b', createdAt: 3 })),
    getSessionCCSwitchProvider: async () => null
  }
  const createTree = vi.fn()
  vi.stubGlobal('window', {
    api: {
      taskConsole: api,
      worktrees: {
        create: createTree,
        listDetected: async () => ({
          authoritative: true,
          worktrees: [{ id: 'tree', branch: 'refs/heads/task/branch', path: 'repo/work' }]
        })
      }
    }
  })
  useTaskConsoleStore.setState({ detail, activeGroupId: groupId })
  mocks.create.mockResolvedValue({ sessionId: 'fresh', effort: '' })
  mocks.send.mockResolvedValue({ submission: { dispatchState: 'accepted' } })
  return {
    api,
    task,
    createTree,
    image,
    send: () =>
      dispatchTaskConsoleMessage({
        groupId,
        rawInput: '@claudeds0001 继续',
        attachments: [],
        onPlan: vi.fn()
      })
  }
}
afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetAllMocks()
  useTaskConsoleStore.setState(useTaskConsoleStore.getInitialState())
})
it('retries the archived no-worktree task as an inspection with its original attachment', async () => {
  const { send, task, api, image, createTree } = setup()
  await send()
  expect(api.recoverTask).toHaveBeenCalledWith(expect.objectContaining({ checkOnly: true }))
  expect(createTree).not.toHaveBeenCalled()
  expect(mocks.create).toHaveBeenCalledWith(
    expect.objectContaining({ worktreeId: 'main', readOnlyMode: 'look-around' })
  )
  expect(mocks.send).toHaveBeenCalledWith(
    expect.objectContaining({
      sessionId: 'fresh',
      text: expect.stringContaining(task.prompt),
      attachments: [image]
    })
  )
  expect(useTaskConsoleStore.getState().detail?.tasks).toMatchObject([
    { id: 't', archived: false, status: 'running', sessionId: 'fresh' }
  ])
  expect(api.appendMessage).toHaveBeenCalledTimes(1)
})
it('blocks simultaneous retries and does not log a rejected follow-up as sent', async () => {
  const { task, api, send } = setup()
  mocks.send.mockResolvedValue({ submission: { dispatchState: 'rejected', reason: 'refused' } })
  const first = send()
  await expect(recoverFailedTask(task)).rejects.toThrow()
  await expect(first).rejects.toThrow('refused')
  expect(mocks.send).toHaveBeenCalledTimes(1)
  expect(api.appendMessage).not.toHaveBeenCalled()
  expect(useTaskConsoleStore.getState().detail?.tasks[0]).toMatchObject({
    status: 'error',
    errorMessage: 'refused'
  })
})
it('keeps a development task isolated when worktree creation fails again', async () => {
  const { task, createTree, send } = setup()
  task.prompt = '实现列表筛选'
  createTree.mockRejectedValue(new Error('git failure'))
  await expect(send()).rejects.toThrow('git failure')
  expect(mocks.create).not.toHaveBeenCalled()
  expect(mocks.send).not.toHaveBeenCalled()
})
it('does not dispatch through a missing profile', async () => {
  const { task, api } = setup()
  task.profileId = 'missing'
  await expect(recoverFailedTask(task)).rejects.toThrow()
  expect(api.recoverTask).not.toHaveBeenCalled()
})

it('replaces a failed session without creating another workspace', async () => {
  const { task, send, createTree } = setup()
  Object.assign(task, {
    prompt: '更新组件',
    sessionId: 'old',
    worktreeId: 'tree',
    worktreePath: 'repo/work',
    branchName: 'task/branch'
  })
  mocks.history.mockResolvedValue({ submissions: [], latestTurn: { turn: { state: 'finished' } } })
  await send()
  expect(createTree).not.toHaveBeenCalled()
  expect(mocks.create).toHaveBeenCalledWith(
    expect.objectContaining({ worktreeId: 'tree', model: 'm' })
  )
  expect(mocks.send).toHaveBeenCalledWith(
    expect.objectContaining({ sessionId: 'fresh', text: expect.stringContaining(task.prompt) })
  )
})
it('prevents a new session if the old turn is still running', async () => {
  const { task, send, api } = setup()
  task.sessionId = 'old'
  mocks.history.mockResolvedValue({ submissions: [], latestTurn: { turn: { state: 'running' } } })
  await expect(send()).rejects.toThrow('原会话')
  expect(api.recoverTask).not.toHaveBeenCalled()
  expect(mocks.create).not.toHaveBeenCalled()
})
