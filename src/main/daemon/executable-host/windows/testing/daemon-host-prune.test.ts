import { existsSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { setAppEnvironment } from '../../../../../shared/app-lifecycle/app-environment'
import type * as ReclaimModule from '../daemon-host-reclaim'

const reclaim = vi.hoisted(() => ({ calls: 0, release: () => {} }))
const relocation = vi.hoisted(() => ({ rootDir: '/daemon-host-root' }))

vi.mock('../daemon-host-reclaim', async (importOriginal) => {
  const actual = await importOriginal<typeof ReclaimModule>()
  return {
    ...actual,
    reclaimUnownedDaemonHostDir: vi.fn(async () => {}),
    reclaimAbandonedDaemonHostStaging: vi.fn(() => {
      reclaim.calls += 1
      return new Promise<void>((resolve) => {
        reclaim.release = resolve
      })
    })
  }
})
vi.mock('../daemon-host-relocation', () => ({
  getDaemonHostRootDir: () => relocation.rootDir,
  isPackagedElectronWin32: () => true
}))

import { pruneDaemonHostStaging, pruneSupersededSameVersionBuilds } from '../daemon-host-prune'

beforeEach(() => {
  setAppEnvironment({
    getPath: () => '/user-data',
    getAppPath: () => '/app.asar',
    getVersion: () => '9.9.9',
    isPackaged: () => true,
    onWillQuit: () => {},
    exit: () => {},
    getAppMetrics: () => []
  })
})

afterEach(() => {
  reclaim.calls = 0
  relocation.rootDir = '/daemon-host-root'
})

it('runs one staging walk for overlapping callers and a fresh one after it settles', async () => {
  const launcher = pruneDaemonHostStaging()
  const providerInit = pruneDaemonHostStaging()
  expect(reclaim.calls).toBe(1)
  reclaim.release()
  await Promise.all([launcher, providerInit])

  const later = pruneDaemonHostStaging()
  expect(reclaim.calls).toBe(2)
  reclaim.release()
  await later
})

it('prunes old same-version build-* mirrors while keeping newest and recent builds', async () => {
  const root = mkdtempSync(join(tmpdir(), 'orca-prune-same-ver-'))
  try {
    const versionRoot = join(root, '9.9.9')
    const oldBuild = join(versionRoot, 'build-old111')
    const recentBuild = join(versionRoot, 'build-recent')
    const newestBuild = join(versionRoot, 'build-newest')
    for (const dir of [oldBuild, recentBuild, newestBuild]) {
      mkdirSync(dir, { recursive: true })
      writeFileSync(join(dir, 'Orca.exe'), 'x')
    }
    const nowMs = Date.UTC(2026, 11, 19, 12, 0, 0)
    const oldTime = new Date(nowMs - 60 * 60_000).toISOString()
    const recentTime = new Date(nowMs - 2 * 60_000).toISOString()
    const newestTime = new Date(nowMs - 30_000).toISOString()
    utimesSync(oldBuild, new Date(oldTime), new Date(oldTime))
    utimesSync(recentBuild, new Date(recentTime), new Date(recentTime))
    utimesSync(newestBuild, new Date(newestTime), new Date(newestTime))

    relocation.rootDir = root

    await pruneSupersededSameVersionBuilds(nowMs)

    expect(existsSync(oldBuild)).toBe(false)
    expect(existsSync(recentBuild)).toBe(true)
    expect(existsSync(newestBuild)).toBe(true)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
