import { taskConsoleWorkspaceHint } from '../../shared/task-console/task-console-workspace-hint'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type {
  ResolvedTaskConsolePromptLayers,
  TaskConsoleGlobalPromptConfig
} from '../../shared/task-console/task-console-types'

const PROJECT_MD_CANDIDATES = ['AGENTS.md', 'AGENT.md', 'CLAUDE.md'] as const
const GLOBAL_MD_FILENAME = 'GLOBAL_AGENTS.md'

function readNonEmptyFile(filePath: string | null | undefined): string | null {
  if (!filePath?.trim()) {
    return null
  }
  try {
    if (!existsSync(filePath)) {
      return null
    }
    const content = readFileSync(filePath, 'utf8').trim()
    return content.length > 0 ? content : null
  } catch {
    return null
  }
}

export function getGlobalPromptMdPath(baseDir: string): string {
  return join(baseDir, GLOBAL_MD_FILENAME)
}

export function readGlobalPromptConfig(baseDir: string): TaskConsoleGlobalPromptConfig {
  const path = getGlobalPromptMdPath(baseDir)
  return {
    globalPromptMdPath: path,
    globalPromptContent: readNonEmptyFile(path) ?? ''
  }
}

export function saveGlobalPromptConfig(
  baseDir: string,
  content: string
): TaskConsoleGlobalPromptConfig {
  mkdirSync(baseDir, { recursive: true })
  const path = getGlobalPromptMdPath(baseDir)
  writeFileSync(path, content, 'utf8')
  return {
    globalPromptMdPath: path,
    globalPromptContent: content.trim()
  }
}

/**
 * Resolve the 3-tier prompt hierarchy with strict precedence:
 *   1. Project-level markdown (`<worktreePath>/AGENTS.md` | `AGENT.md` | `CLAUDE.md`) [HIGHEST]
 *   2. Console / Profile-level markdown & systemPrompt
 *   3. Global fallback markdown (`<userData>/task-console/GLOBAL_AGENTS.md`) [LOWEST]
 */
export function resolveTaskConsolePromptLayers(params: {
  baseDir: string
  worktreePath?: string | null
  outerWorkspacePath?: string
  groupPromptMdPath?: string | null
  profilePromptMdPath?: string | null
  profileSystemPrompt?: string | null
}): ResolvedTaskConsolePromptLayers {
  // Tier 1: Project-level .md (highest priority)
  let projectMd: { path: string; content: string } | null = null
  if (params.worktreePath?.trim()) {
    for (const candidate of PROJECT_MD_CANDIDATES) {
      const fullPath = join(params.worktreePath, candidate)
      const content = readNonEmptyFile(fullPath)
      if (content) {
        projectMd = { path: fullPath, content }
        break
      }
    }
  }

  // Tier 2: Console / Profile-level .md + inline system prompt
  const consoleParts: string[] = []
  const consoleSources: string[] = []

  const groupMdContent = readNonEmptyFile(params.groupPromptMdPath)
  if (groupMdContent && params.groupPromptMdPath) {
    consoleSources.push(params.groupPromptMdPath)
    consoleParts.push(groupMdContent)
  }

  const profileMdContent = readNonEmptyFile(params.profilePromptMdPath)
  if (profileMdContent && params.profilePromptMdPath) {
    consoleSources.push(params.profilePromptMdPath)
    consoleParts.push(profileMdContent)
  }

  const inlinePrompt = params.profileSystemPrompt?.trim()
  if (inlinePrompt) {
    consoleSources.push('console:systemPrompt')
    consoleParts.push(inlinePrompt)
  }

  const consoleMd =
    consoleParts.length > 0
      ? { source: consoleSources.join(' + '), content: consoleParts.join('\n\n') }
      : null

  // Tier 3: Global fallback .md (lowest priority)
  const globalPath = getGlobalPromptMdPath(params.baseDir)
  const globalContent = readNonEmptyFile(globalPath)
  const globalMd = globalContent ? { path: globalPath, content: globalContent } : null

  const sections: string[] = []
  if (params.outerWorkspacePath) {
    sections.push(taskConsoleWorkspaceHint(params.outerWorkspacePath))
  }
  if (projectMd || consoleMd || globalMd) {
    sections.push(
      '[提示词优先级声明] 以下规范若存在冲突，严格按「1. 项目下 Markdown > 2. 控制台/智能体设置 Markdown > 3. 全局通用 Markdown」优先级覆盖执行。'
    )
  }
  if (projectMd) {
    sections.push(`## [优先级 1 · 最高] 项目规范 (${projectMd.path})\n${projectMd.content}`)
  }
  if (consoleMd) {
    sections.push(`## [优先级 2] 控制台/智能体规范 (${consoleMd.source})\n${consoleMd.content}`)
  }
  if (globalMd) {
    sections.push(`## [优先级 3 · 兜底] 全局通用规范 (${globalMd.path})\n${globalMd.content}`)
  }

  return {
    projectMd,
    consoleMd,
    globalMd,
    composedSystemBlock: sections.join('\n\n')
  }
}
