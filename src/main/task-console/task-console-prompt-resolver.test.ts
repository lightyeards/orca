import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  readGlobalPromptConfig,
  resolveTaskConsolePromptLayers,
  saveGlobalPromptConfig
} from './task-console-prompt-resolver'

describe('task-console-prompt-resolver (project > console > global)', () => {
  let baseDir: string
  let projectDir: string

  beforeEach(() => {
    baseDir = mkdtempSync(join(tmpdir(), 'orca-tc-global-'))
    projectDir = mkdtempSync(join(tmpdir(), 'orca-tc-proj-'))
  })

  afterEach(() => {
    rmSync(baseDir, { recursive: true, force: true })
    rmSync(projectDir, { recursive: true, force: true })
  })

  it('orders project AGENTS.md > console .md/systemPrompt > global GLOBAL_AGENTS.md', () => {
    saveGlobalPromptConfig(baseDir, '全局规范：始终使用中文回复。')
    expect(readGlobalPromptConfig(baseDir).globalPromptContent).toContain('全局规范')

    const consoleMdPath = join(baseDir, 'backend-profile.md')
    writeFileSync(consoleMdPath, '控制台规范：所有接口必须补充单测。', 'utf8')
    writeFileSync(join(projectDir, 'AGENTS.md'), '项目规范：必须使用 pnpm run tc 校验。', 'utf8')

    const resolved = resolveTaskConsolePromptLayers({
      baseDir,
      worktreePath: projectDir,
      profilePromptMdPath: consoleMdPath,
      profileSystemPrompt: '角色补充：优先保持最小改动。'
    })

    expect(resolved.projectMd?.content).toContain('pnpm run tc')
    expect(resolved.consoleMd?.content).toContain('所有接口必须补充单测')
    expect(resolved.consoleMd?.content).toContain('优先保持最小改动')
    expect(resolved.globalMd?.content).toContain('全局规范')

    const p1Idx = resolved.composedSystemBlock.indexOf('[优先级 1 · 最高]')
    const p2Idx = resolved.composedSystemBlock.indexOf('[优先级 2]')
    const p3Idx = resolved.composedSystemBlock.indexOf('[优先级 3 · 兜底]')
    expect(p1Idx).toBeGreaterThan(-1)
    expect(p2Idx).toBeGreaterThan(p1Idx)
    expect(p3Idx).toBeGreaterThan(p2Idx)
  })

  it('falls back to CLAUDE.md when AGENTS.md is absent, and gracefully handles missing layers', () => {
    writeFileSync(join(projectDir, 'CLAUDE.md'), '项目 CLAUDE 规范', 'utf8')
    const resolved = resolveTaskConsolePromptLayers({
      baseDir,
      worktreePath: projectDir
    })
    expect(resolved.projectMd?.path).toMatch(/CLAUDE\.md$/)
    expect(resolved.consoleMd).toBeNull()
    expect(resolved.globalMd).toBeNull()
  })
})
