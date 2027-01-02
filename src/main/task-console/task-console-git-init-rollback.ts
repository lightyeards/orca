import { lstat, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { normalizeRuntimePathForComparison } from '../../shared/file-access/cross-platform-path'
import type {
  TaskConsoleAiGitInitRollbackChange,
  TaskConsoleAiGitInitRollbackInspection,
  TaskConsoleAiGitInitRollbackResult
} from '../../shared/task-console/task-console-types'
import type { Store } from '../persistence/loading-store/store'

const MAX_SNAPSHOT_GITIGNORE_BYTES = 1024 * 1024

type GitignoreSnapshot =
  | { existed: false }
  | { existed: true; restorable: true; bytes: Buffer }
  | { existed: true; restorable: false }

type AiGitInitSnapshot = {
  repoPath: string
  hadGit: boolean
  gitignore: GitignoreSnapshot
}

const snapshots = new Map<string, AiGitInitSnapshot>()

function isEnoent(reason: unknown): boolean {
  return Boolean(
    reason && typeof reason === 'object' && 'code' in reason && reason.code === 'ENOENT'
  )
}

async function safeLstat(targetPath: string) {
  try {
    return await lstat(targetPath)
  } catch (reason) {
    if (isEnoent(reason)) {
      return null
    }
    throw reason
  }
}

function resolveRollbackRepoPath(params: {
  store?: Store
  repoId: string
  repoPath: string
}): string | null {
  if (params.store) {
    // Trust only registered repository paths from the main-process catalog.
    return params.store.getRepo(params.repoId)?.path ?? null
  }
  return params.repoPath || null
}

async function inspectSnapshotChanges(
  snapshot: AiGitInitSnapshot
): Promise<TaskConsoleAiGitInitRollbackChange[]> {
  const changes: TaskConsoleAiGitInitRollbackChange[] = []
  if (!snapshot.hadGit) {
    const gitStat = await safeLstat(join(snapshot.repoPath, '.git'))
    if (gitStat) {
      changes.push({ path: '.git/', kind: 'created' })
    }
  }

  const gitignorePath = join(snapshot.repoPath, '.gitignore')
  const gitignoreStat = await safeLstat(gitignorePath)
  if (!snapshot.gitignore.existed) {
    if (gitignoreStat && !gitignoreStat.isDirectory()) {
      changes.push({ path: '.gitignore', kind: 'created' })
    }
  } else if (snapshot.gitignore.restorable) {
    if (!gitignoreStat) {
      changes.push({ path: '.gitignore', kind: 'modified' })
    } else if (gitignoreStat.isFile()) {
      const current = await readFile(gitignorePath)
      if (!current.equals(snapshot.gitignore.bytes)) {
        changes.push({ path: '.gitignore', kind: 'modified' })
      }
    }
  }

  return changes
}

export async function captureAiGitInitSnapshot(params: {
  store?: Store
  repoId: string
  repoPath: string
}): Promise<{ captured: boolean }> {
  const targetPath = resolveRollbackRepoPath(params)
  if (!targetPath) {
    return { captured: false }
  }
  const key = normalizeRuntimePathForComparison(targetPath)
  // Keep the earliest pre-init baseline across retries until the setup session ends.
  if (snapshots.has(key)) {
    return { captured: true }
  }

  const gitStat = await safeLstat(join(targetPath, '.git'))
  const gitignorePath = join(targetPath, '.gitignore')
  const gitignoreStat = await safeLstat(gitignorePath)

  let gitignore: GitignoreSnapshot
  if (!gitignoreStat) {
    gitignore = { existed: false }
  } else if (gitignoreStat.isFile() && gitignoreStat.size <= MAX_SNAPSHOT_GITIGNORE_BYTES) {
    gitignore = { existed: true, restorable: true, bytes: await readFile(gitignorePath) }
  } else {
    gitignore = { existed: true, restorable: false }
  }

  snapshots.set(key, {
    repoPath: targetPath,
    hadGit: Boolean(gitStat),
    gitignore
  })
  return { captured: true }
}

export async function inspectAiGitInitRollback(params: {
  store?: Store
  repoId: string
  repoPath: string
}): Promise<TaskConsoleAiGitInitRollbackInspection> {
  const targetPath = resolveRollbackRepoPath(params)
  if (!targetPath) {
    return { hasChanges: false, changes: [] }
  }
  const snapshot = snapshots.get(normalizeRuntimePathForComparison(targetPath))
  if (!snapshot) {
    return { hasChanges: false, changes: [] }
  }
  const changes = await inspectSnapshotChanges(snapshot)
  return { hasChanges: changes.length > 0, changes }
}

export async function rollbackAiGitInit(params: {
  store?: Store
  repoId: string
  repoPath: string
  clearOnly?: boolean
}): Promise<TaskConsoleAiGitInitRollbackResult> {
  const targetPath = resolveRollbackRepoPath(params)
  if (!targetPath) {
    return {
      rolledBack: false,
      reverted: [],
      ...(params.clearOnly ? {} : { error: 'Project repository not found.' })
    }
  }
  const key = normalizeRuntimePathForComparison(targetPath)
  if (params.clearOnly) {
    snapshots.delete(key)
    return { rolledBack: false, reverted: [] }
  }

  const snapshot = snapshots.get(key)
  if (!snapshot) {
    return { rolledBack: false, reverted: [] }
  }

  const reverted: TaskConsoleAiGitInitRollbackChange[] = []
  try {
    const changes = await inspectSnapshotChanges(snapshot)
    if (changes.some((item) => item.path === '.git/')) {
      const gitPath = join(snapshot.repoPath, '.git')
      if (await safeLstat(gitPath)) {
        await rm(gitPath, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 })
        reverted.push({ path: '.git/', kind: 'created' })
      }
    }

    const gitignoreChange = changes.find((item) => item.path === '.gitignore')
    if (gitignoreChange) {
      const gitignorePath = join(snapshot.repoPath, '.gitignore')
      const currentStat = await safeLstat(gitignorePath)
      if (!snapshot.gitignore.existed) {
        if (currentStat && !currentStat.isDirectory()) {
          await rm(gitignorePath, { force: true, maxRetries: 3, retryDelay: 100 })
          reverted.push({ path: '.gitignore', kind: 'created' })
        }
      } else if (snapshot.gitignore.restorable) {
        if (currentStat && (currentStat.isSymbolicLink() || currentStat.isDirectory())) {
          throw new Error('Refused to overwrite non-regular .gitignore target.')
        }
        await writeFile(gitignorePath, snapshot.gitignore.bytes)
        reverted.push({ path: '.gitignore', kind: 'modified' })
      }
    }

    snapshots.delete(key)
    return { rolledBack: reverted.length > 0, reverted }
  } catch (reason) {
    return {
      rolledBack: reverted.length > 0,
      reverted,
      error: reason instanceof Error ? reason.message : String(reason)
    }
  }
}
