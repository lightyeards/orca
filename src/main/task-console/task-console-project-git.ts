import { lstat, realpath } from 'node:fs/promises'
import { join } from 'node:path'
import { discoverNestedGitRoots } from '../runtime/workspaces/source-control/nested-git-root-discovery'
import { gitExecFileAsync } from '../git/command-runner/git-exec-file'
import type { TaskConsoleProjectEnvStatus } from '../../shared/task-console/task-console-types'

export async function readGitHeadState(
  cwd: string,
  requireRoot = false
): Promise<{
  isGitRepo: boolean
  hasInitialCommit: boolean
  branch: string
}> {
  try {
    const inside = await gitExecFileAsync(['rev-parse', '--is-inside-work-tree', '--show-prefix'], {
      cwd,
      hostGit: true
    })
    if (
      inside.stdout.split(/\r?\n/)[0] !== 'true' ||
      (requireRoot && inside.stdout.trim() !== 'true')
    ) {
      return { isGitRepo: false, hasInitialCommit: false, branch: '' }
    }
  } catch {
    return { isGitRepo: false, hasInitialCommit: false, branch: '' }
  }

  let hasInitialCommit = false
  try {
    await gitExecFileAsync(['rev-parse', '--verify', 'HEAD'], { cwd, hostGit: true })
    hasInitialCommit = true
  } catch {
    hasInitialCommit = false
  }

  let branch = ''
  if (hasInitialCommit) {
    try {
      branch = (
        await gitExecFileAsync(['symbolic-ref', '--short', 'HEAD'], { cwd, hostGit: true })
      ).stdout.trim()
    } catch {
      try {
        branch = (
          await gitExecFileAsync(['rev-parse', 'HEAD'], { cwd, hostGit: true })
        ).stdout.trim()
      } catch {
        branch = ''
      }
    }
  }
  return { isGitRepo: true, hasInitialCommit, branch }
}

export async function hasGitIdentity(cwd: string): Promise<boolean> {
  try {
    const [name, email] = await Promise.all([
      gitExecFileAsync(['config', 'user.name'], { cwd, hostGit: true }),
      gitExecFileAsync(['config', 'user.email'], { cwd, hostGit: true })
    ])
    return Boolean(name.stdout.trim() && email.stdout.trim())
  } catch {
    return false
  }
}

function extractGitErrorDetail(error: unknown): string {
  const stderr =
    typeof error === 'object' && error !== null && 'stderr' in error
      ? String(error.stderr ?? '')
      : ''
  const raw = stderr.trim() || (error instanceof Error ? error.message : String(error))
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  const important = lines.find((line) => /^(fatal|error):/i.test(line)) ?? lines[0] ?? ''
  return important.slice(0, 220)
}

export async function verifyWorktreeStartPoint(
  cwd: string,
  baseBranch?: string
): Promise<{
  issue?: 'base-branch-missing' | 'git-tree-unreadable'
  detail?: string
}> {
  const trimmedBase = baseBranch?.trim()
  const targetRef = trimmedBase || 'HEAD'
  let commitOid = ''
  try {
    commitOid = (
      await gitExecFileAsync(['rev-parse', '--verify', '--quiet', `${targetRef}^{commit}`], {
        cwd,
        hostGit: true
      })
    ).stdout.trim()
  } catch (error) {
    return trimmedBase
      ? { issue: 'base-branch-missing', detail: trimmedBase }
      : { issue: 'git-tree-unreadable', detail: extractGitErrorDetail(error) }
  }
  if (!commitOid) {
    return trimmedBase
      ? { issue: 'base-branch-missing', detail: trimmedBase }
      : { issue: 'git-tree-unreadable', detail: targetRef }
  }
  try {
    // Traversing all tree objects catches missing/corrupt trees before git worktree add fails mid-dispatch.
    await gitExecFileAsync(['ls-tree', '-r', '-d', '--name-only', commitOid], {
      cwd,
      hostGit: true,
      maxBuffer: 16 * 1024 * 1024
    })
    return {}
  } catch (error) {
    return { issue: 'git-tree-unreadable', detail: extractGitErrorDetail(error) }
  }
}

export async function inspectNestedProjects(cwd: string, maxDepth: number) {
  const roots = (await discoverNestedGitRoots(cwd, { maxDepth })).filter(
    (root) => root.relativePath !== '.'
  )
  const nestedRepos: NonNullable<TaskConsoleProjectEnvStatus['nestedRepos']> = []
  for (const { rootPath, relativePath } of roots) {
    const state = await readGitHeadState(rootPath, true)
    if (!state.branch || (await verifyWorktreeStartPoint(rootPath)).issue) {
      continue
    }
    // Git expands Windows 8.3 aliases when registering the selected repository.
    const path =
      process.platform === 'win32' ? await realpath(rootPath).catch(() => null) : rootPath
    if (path) {
      nestedRepos.push({ path, relativePath, branch: state.branch })
    }
  }
  return roots.length ? { hasNestedGit: true, nestedRepos } : {}
}

export async function checkInitialFiles(cwd: string): Promise<void> {
  const options = { cwd, hostGit: true as const, maxBuffer: 1024 * 1024, timeout: 15000 }
  const { stdout } = await gitExecFileAsync(
    ['ls-files', '--cached', '--others', '--exclude-standard', '-z'],
    options
  )
  const paths = stdout.split('\0').filter(Boolean)
  const tooLarge =
    '目录超过 5000 个文件或 256 MiB。请先配置 .gitignore 或手动选择文件完成首次提交，然后重新检测。'
  if (paths.length > 5000) {
    throw new Error(tooLarge)
  }
  let bytes = 0
  for (let i = 0; i < paths.length; i += 32) {
    const sizes = await Promise.all(
      paths.slice(i, i + 32).map(async (path) => {
        const entry = await lstat(join(cwd, path))
        if (entry.isDirectory()) {
          throw new Error('检测到嵌套目录仓库，请手动选择首次提交的文件。')
        }
        return entry.size
      })
    )
    bytes += sizes.reduce((total, size) => total + size, 0)
    if (bytes > 256 * 1024 * 1024) {
      throw new Error(tooLarge)
    }
  }
}
