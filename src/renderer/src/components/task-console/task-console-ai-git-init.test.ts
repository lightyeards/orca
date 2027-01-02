import { beforeEach, describe, expect, it, vi } from 'vitest'
import type * as SessionRuntime from './task-console-session-runtime'
import type {
  TaskConsoleAgentProfile,
  TaskConsoleRoutingConfig
} from '../../../../shared/task-console/task-console-types'

const sessionMocks = vi.hoisted(() => ({
  createTaskConsoleSession: vi.fn(),
  sendTaskConsoleTurn: vi.fn(),
  callStructuredAgentSession: vi.fn(),
  closeStructuredAgentSession: vi.fn(),
  fetchReposForAllHosts: vi.fn(),
  awaitLocalRepoCatalogSettlement: vi.fn(),
  fetchWorktrees: vi.fn()
}))

vi.mock('@/store', () => ({
  useAppStore: {
    getState: () => ({
      fetchReposForAllHosts: sessionMocks.fetchReposForAllHosts,
      awaitLocalRepoCatalogSettlement: sessionMocks.awaitLocalRepoCatalogSettlement,
      fetchWorktrees: sessionMocks.fetchWorktrees
    })
  }
}))

vi.mock('@/runtime/native-chat/requests/structured-agent-session-call', () => ({
  callStructuredAgentSession: sessionMocks.callStructuredAgentSession
}))
vi.mock('@/runtime/native-chat/requests/structured-agent-session-close', () => ({
  closeStructuredAgentSession: sessionMocks.closeStructuredAgentSession
}))
vi.mock('./task-console-session-runtime', async (importOriginal) => {
  const actual = await importOriginal<typeof SessionRuntime>()
  return {
    ...actual,
    createTaskConsoleSession: sessionMocks.createTaskConsoleSession,
    sendTaskConsoleTurn: sessionMocks.sendTaskConsoleTurn
  }
})

import { aiGitInitSessionKey, resolveAiGitInitConfig } from './task-console-ai-git-init'
import { useTaskConsoleStore } from './task-console-store'

const BASE_ROUTING: TaskConsoleRoutingConfig = {
  suggestAgent: 'master',
  suggestModel: '',
  autoAgent: 'local-rules',
  autoModel: ''
}

function makeProfile(overrides: Partial<TaskConsoleAgentProfile>): TaskConsoleAgentProfile {
  return {
    id: 'tcp_1',
    handle: 'claudeds',
    displayName: 'Claude DS',
    avatar: 'bot',
    systemPrompt: '',
    promptMdPath: null,
    baseAgent: 'claude',
    defaultModel: 'deepseek-v4.1-flash',
    effort: '',
    permissionMode: 'default',
    envOverrides: {},
    createdAt: 1,
    updatedAt: 1,
    ...overrides
  }
}

describe('task-console-ai-git-init', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    sessionMocks.callStructuredAgentSession.mockResolvedValue({ ok: true })
    sessionMocks.closeStructuredAgentSession.mockResolvedValue(undefined)
    sessionMocks.sendTaskConsoleTurn.mockResolvedValue({
      submission: { dispatchState: 'accepted' }
    })
    useTaskConsoleStore.setState({
      profiles: [],
      routingConfig: BASE_ROUTING,
      aiGitInitSessions: {},
      activeAiGitInitKey: null,
      pendingCancelAiGitInit: null,
      projectEnvRevision: 0
    })
  })

  it('prefers saved aiGitInitAgent and aiGitInitModel, falling back when deleted', () => {
    const profile = makeProfile({ id: 'tcp_1', handle: 'claudeds' })
    const balanced = makeProfile({ id: 'tcp_2', handle: 'balanced', baseAgent: 'dsh' })

    expect(
      resolveAiGitInitConfig({
        routingConfig: {
          ...BASE_ROUTING,
          aiGitInitAgent: 'codex',
          aiGitInitModel: 'gpt-5.4-mini',
          balancedProfileId: balanced.id
        },
        profiles: [profile, balanced],
        fallbackAgent: profile.handle
      })
    ).toEqual({ agent: 'codex', model: 'gpt-5.4-mini' })

    expect(
      resolveAiGitInitConfig({
        routingConfig: {
          ...BASE_ROUTING,
          aiGitInitAgent: 'deleted-profile',
          aiGitInitModel: 'old-model',
          balancedProfileId: balanced.id
        },
        profiles: [profile, balanced],
        fallbackAgent: profile.handle,
        fallbackModel: 'deepseek-v4.1'
      })
    ).toEqual({ agent: 'claudeds', model: 'deepseek-v4.1' })

    expect(
      resolveAiGitInitConfig({
        routingConfig: { ...BASE_ROUTING, balancedProfileId: balanced.id },
        profiles: [balanced]
      })
    ).toEqual({ agent: 'balanced', model: null })
  })

  it('normalizes Windows path casing and separators to the same session key', () => {
    expect(aiGitInitSessionKey('G:\\MyAI\\github-video-factory\\')).toBe(
      aiGitInitSessionKey('g:/myai/github-video-factory')
    )
  })

  it('disposes stale in-flight session when restarted with a new agent and model', async () => {
    let resolveFirst!: (value: { sessionId: string; effort: string }) => void
    const firstPromise = new Promise<{ sessionId: string; effort: string }>((resolve) => {
      resolveFirst = resolve
    })
    sessionMocks.createTaskConsoleSession
      .mockReturnValueOnce(firstPromise)
      .mockResolvedValueOnce({ sessionId: 'sess-second', effort: '' })

    const store = useTaskConsoleStore.getState()
    store.openAiGitInit({
      repoId: 'repo-1',
      repoPath: 'G:\\MyAI\\demo',
      worktreeId: 'repo-1::G:\\MyAI\\demo',
      isGitRepo: false,
      fallbackAgent: 'claude'
    })
    const key = aiGitInitSessionKey('G:\\MyAI\\demo')
    await vi.waitFor(() => {
      expect(sessionMocks.createTaskConsoleSession).toHaveBeenCalledTimes(1)
    })
    store.restartAiGitInit(key, { agent: 'codex', model: 'gpt-5.4-mini' })

    await vi.waitFor(() => {
      expect(useTaskConsoleStore.getState().aiGitInitSessions[key]?.sessionId).toBe('sess-second')
    })

    resolveFirst({ sessionId: 'sess-first', effort: '' })
    await vi.waitFor(() => {
      expect(sessionMocks.callStructuredAgentSession).toHaveBeenCalledWith(
        { kind: 'local' },
        'agentSession.delete',
        { sessionId: 'sess-first' }
      )
    })
    expect(useTaskConsoleStore.getState().aiGitInitSessions[key]?.sessionId).toBe('sess-second')
    expect(useTaskConsoleStore.getState().aiGitInitSessions[key]?.agent).toBe('codex')
    expect(useTaskConsoleStore.getState().aiGitInitSessions[key]?.model).toBe('gpt-5.4-mini')
    expect(sessionMocks.createTaskConsoleSession).toHaveBeenLastCalledWith(
      expect.objectContaining({
        agent: 'codex',
        model: 'gpt-5.4-mini'
      })
    )
  })

  it('auto-binds Orca Worktree only after the agent creates an initial commit', async () => {
    const inspectProjectEnv = vi
      .fn()
      .mockResolvedValueOnce({
        repoId: 'repo-1',
        repoPath: 'G:\\MyAI\\demo',
        gitAvailable: true,
        isGitRepo: false,
        hasInitialCommit: false,
        branch: '',
        repoKind: 'folder',
        worktreeReady: false,
        issues: ['not-git-repo', 'folder-registration']
      })
      .mockResolvedValueOnce({
        repoId: 'repo-1',
        repoPath: 'G:\\MyAI\\demo',
        gitAvailable: true,
        isGitRepo: true,
        hasInitialCommit: true,
        branch: 'main',
        repoKind: 'folder',
        worktreeReady: false,
        issues: ['folder-registration']
      })
    const setupGitEnv = vi.fn().mockResolvedValue({
      status: {
        repoId: 'repo-1',
        repoPath: 'G:\\MyAI\\demo',
        gitAvailable: true,
        isGitRepo: true,
        hasInitialCommit: true,
        branch: 'main',
        repoKind: 'git',
        worktreeReady: true,
        issues: []
      },
      initializedGit: false,
      createdInitialCommit: false,
      upgradedRepo: true
    })
    Object.defineProperty(globalThis, 'window', {
      value: { api: { taskConsole: { inspectProjectEnv, setupGitEnv } } },
      configurable: true
    })
    sessionMocks.createTaskConsoleSession.mockResolvedValue({ sessionId: 'sess-1', effort: '' })
    sessionMocks.fetchReposForAllHosts.mockResolvedValue(undefined)
    sessionMocks.awaitLocalRepoCatalogSettlement.mockResolvedValue(undefined)
    sessionMocks.fetchWorktrees.mockResolvedValue(true)

    const store = useTaskConsoleStore.getState()
    store.openAiGitInit({
      repoId: 'repo-1',
      repoPath: 'G:\\MyAI\\demo',
      worktreeId: 'repo-1::G:\\MyAI\\demo',
      isGitRepo: false,
      fallbackAgent: 'claude'
    })
    const key = aiGitInitSessionKey('G:\\MyAI\\demo')

    // Turn 1: agent only scanned read-only -> must not auto-bind yet
    expect(await store.syncAiGitInitEnv(key)).toBe(false)
    expect(setupGitEnv).not.toHaveBeenCalled()
    expect(useTaskConsoleStore.getState().aiGitInitSessions[key]?.worktreeReady).toBe(false)

    // Turn 2: agent ran git init + initial commit -> auto-binds Worktree and bumps revision
    expect(await store.syncAiGitInitEnv(key)).toBe(true)
    expect(setupGitEnv).toHaveBeenCalledWith({
      repoId: 'repo-1',
      repoPath: 'G:\\MyAI\\demo'
    })
    const nextState = useTaskConsoleStore.getState()
    expect(nextState.aiGitInitSessions[key]?.worktreeReady).toBe(true)
    expect(nextState.aiGitInitSessions[key]?.readyBranch).toBe('main')
    expect(nextState.projectEnvRevision).toBe(1)
  })

  it('auto-binds collections created during AI init even when repo inspection already reports worktreeReady', async () => {
    const midInitGroup = {
      id: 'tcg_mid',
      title: 'Mid-init collection',
      workspaceId: 'repo-1::G:\\MyAI\\demo',
      repoId: 'repo-1',
      repoPath: 'G:\\MyAI\\demo',
      baseBranch: '',
      masterAgent: 'claude',
      masterModel: null,
      masterEffort: null,
      masterSessionId: null,
      createdAt: 1,
      updatedAt: 1
    }
    const boundGroup = { ...midInitGroup, baseBranch: 'main' }

    const inspectProjectEnv = vi.fn().mockResolvedValue({
      repoId: 'repo-1',
      repoPath: 'G:\\MyAI\\demo',
      gitAvailable: true,
      isGitRepo: true,
      hasInitialCommit: true,
      branch: 'main',
      repoKind: 'git',
      worktreeReady: true,
      issues: []
    })
    const setupGitEnv = vi.fn().mockResolvedValue({
      status: {
        repoId: 'repo-1',
        repoPath: 'G:\\MyAI\\demo',
        gitAvailable: true,
        isGitRepo: true,
        hasInitialCommit: true,
        branch: 'main',
        repoKind: 'git',
        worktreeReady: true,
        issues: []
      },
      group: null,
      updatedGroups: [boundGroup],
      initializedGit: false,
      createdInitialCommit: false,
      upgradedRepo: false
    })
    Object.defineProperty(globalThis, 'window', {
      value: { api: { taskConsole: { inspectProjectEnv, setupGitEnv } } },
      configurable: true
    })
    sessionMocks.createTaskConsoleSession.mockResolvedValue({ sessionId: 'sess-2', effort: '' })
    sessionMocks.fetchReposForAllHosts.mockResolvedValue(undefined)
    sessionMocks.awaitLocalRepoCatalogSettlement.mockResolvedValue(undefined)
    sessionMocks.fetchWorktrees.mockResolvedValue(true)

    useTaskConsoleStore.setState({
      groups: [midInitGroup],
      detail: { group: midInitGroup, tasks: [], messages: [] }
    })

    const store = useTaskConsoleStore.getState()
    store.openAiGitInit({
      repoId: 'repo-1',
      repoPath: 'G:\\MyAI\\demo',
      worktreeId: 'repo-1::G:\\MyAI\\demo',
      isGitRepo: true,
      fallbackAgent: 'claude'
    })
    const key = aiGitInitSessionKey('G:\\MyAI\\demo')

    expect(await store.syncAiGitInitEnv(key)).toBe(true)
    expect(setupGitEnv).toHaveBeenCalledWith({
      repoId: 'repo-1',
      repoPath: 'G:\\MyAI\\demo'
    })
    const nextState = useTaskConsoleStore.getState()
    expect(nextState.groups[0]?.baseBranch).toBe('main')
    expect(nextState.detail?.group.baseBranch).toBe('main')
    expect(nextState.projectEnvRevision).toBe(1)
  })

  it('closes immediately when no disk changes exist, and prompts without killing session when .git or .gitignore changed', async () => {
    const captureAiGitInitSnapshot = vi.fn().mockResolvedValue({ captured: true })
    const inspectAiGitInitRollback = vi
      .fn()
      .mockResolvedValueOnce({ hasChanges: false, changes: [] })
      .mockResolvedValueOnce({
        hasChanges: true,
        changes: [
          { path: '.git/', kind: 'created' },
          { path: '.gitignore', kind: 'created' }
        ]
      })
    const callOrder: string[] = []
    sessionMocks.callStructuredAgentSession.mockImplementation(async () => {
      callOrder.push('disposeSession')
      return { ok: true }
    })
    const rollbackAiGitInit = vi.fn().mockImplementation(async (input: { clearOnly?: boolean }) => {
      callOrder.push(input.clearOnly ? 'clearSnapshot' : 'rollbackDisk')
      return {
        rolledBack: !input.clearOnly,
        reverted: input.clearOnly
          ? []
          : [
              { path: '.git/', kind: 'created' },
              { path: '.gitignore', kind: 'created' }
            ]
      }
    })
    Object.defineProperty(globalThis, 'window', {
      value: {
        api: {
          taskConsole: {
            captureAiGitInitSnapshot,
            inspectAiGitInitRollback,
            rollbackAiGitInit
          }
        }
      },
      configurable: true
    })
    sessionMocks.createTaskConsoleSession
      .mockResolvedValueOnce({ sessionId: 'sess-clean', effort: '' })
      .mockResolvedValueOnce({ sessionId: 'sess-dirty', effort: '' })
    sessionMocks.fetchReposForAllHosts.mockResolvedValue(undefined)
    sessionMocks.fetchWorktrees.mockResolvedValue(true)

    const store = useTaskConsoleStore.getState()
    const key = aiGitInitSessionKey('G:\\MyAI\\demo')

    // 1. Clean disk -> closes immediately with no dialog
    store.openAiGitInit({
      repoId: 'repo-1',
      repoPath: 'G:\\MyAI\\demo',
      repoName: 'demo',
      worktreeId: 'repo-1::G:\\MyAI\\demo',
      isGitRepo: false,
      fallbackAgent: 'claude'
    })
    await vi.waitFor(() => {
      expect(useTaskConsoleStore.getState().aiGitInitSessions[key]?.sessionId).toBe('sess-clean')
    })
    await store.requestCloseAiGitInit(key)
    expect(useTaskConsoleStore.getState().pendingCancelAiGitInit).toBeNull()
    expect(useTaskConsoleStore.getState().aiGitInitSessions[key]).toBeUndefined()

    // 2. Dirty disk -> opens confirmation dialog without killing the session; dismiss keeps running
    callOrder.length = 0
    store.openAiGitInit({
      repoId: 'repo-1',
      repoPath: 'G:\\MyAI\\demo',
      repoName: 'demo',
      worktreeId: 'repo-1::G:\\MyAI\\demo',
      isGitRepo: false,
      fallbackAgent: 'claude'
    })
    await vi.waitFor(() => {
      expect(useTaskConsoleStore.getState().aiGitInitSessions[key]?.sessionId).toBe('sess-dirty')
    })
    await store.requestCloseAiGitInit(key)
    expect(useTaskConsoleStore.getState().pendingCancelAiGitInit?.changes).toEqual([
      { path: '.git/', kind: 'created' },
      { path: '.gitignore', kind: 'created' }
    ])
    expect(useTaskConsoleStore.getState().aiGitInitSessions[key]?.sessionId).toBe('sess-dirty')
    expect(callOrder).toEqual([])

    store.dismissCancelAiGitInit()
    expect(useTaskConsoleStore.getState().pendingCancelAiGitInit).toBeNull()
    expect(useTaskConsoleStore.getState().aiGitInitSessions[key]?.sessionId).toBe('sess-dirty')

    // 3. Re-trigger cancel and confirm rollback -> disposes session BEFORE rolling back disk
    inspectAiGitInitRollback.mockResolvedValueOnce({
      hasChanges: true,
      changes: [
        { path: '.git/', kind: 'created' },
        { path: '.gitignore', kind: 'created' }
      ]
    })
    await store.requestCloseAiGitInit(key)
    const outcome = await store.confirmCloseAiGitInit('rollback')
    expect(outcome).toEqual({
      ok: true,
      reverted: [
        { path: '.git/', kind: 'created' },
        { path: '.gitignore', kind: 'created' }
      ]
    })
    expect(callOrder).toEqual(['disposeSession', 'rollbackDisk'])
    expect(useTaskConsoleStore.getState().aiGitInitSessions[key]).toBeUndefined()
    expect(useTaskConsoleStore.getState().pendingCancelAiGitInit).toBeNull()
  })
})
