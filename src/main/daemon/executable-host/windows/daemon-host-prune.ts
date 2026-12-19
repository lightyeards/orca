import { randomBytes } from 'node:crypto'
import { readdir, rename, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { getAppEnvironment } from '../../../../shared/app-lifecycle/app-environment'
import type { PinnedDaemonVersionsEvidence } from './daemon-host-pinned-versions'
import {
  daemonHostStagingName,
  reclaimAbandonedDaemonHostStaging,
  reclaimUnownedDaemonHostDir
} from './daemon-host-reclaim'
import { getDaemonHostRootDir, isPackagedElectronWin32 } from './daemon-host-relocation'
import { readDaemonHostBuildMarker } from './daemon-host-build-inventory'
import { removeDaemonHostTree } from './daemon-host-tree-walk'

const SAME_VERSION_BUILD_GRACE_MS = 10 * 60_000

/** Pass `recheck` to re-read pid evidence right before each delete, so a version pinned since the snapshot survives. */
export async function pruneOldDaemonHosts(
  evidence: PinnedDaemonVersionsEvidence,
  recheck?: () => Promise<PinnedDaemonVersionsEvidence>
): Promise<void> {
  if (!isPackagedElectronWin32()) {
    return
  }
  // Decide on version dirs first: awaiting staging cleanup before them would let the pid evidence go stale.
  // A prune already running owns the same dirs; joining it avoids a second whole-tree walk.
  inFlightVersionPrune ??= pruneSupersededVersions(evidence, recheck).finally(() => {
    inFlightVersionPrune = null
  })
  await inFlightVersionPrune
  await pruneSupersededSameVersionBuilds()
  await pruneDaemonHostStaging()
}

let inFlightVersionPrune: Promise<void> | null = null
let inFlightSameVersionBuildPrune: Promise<void> | null = null
let inFlightStagingPrune: Promise<void> | null = null

function exitedIn(evidence: PinnedDaemonVersionsEvidence, version: string): boolean {
  // Only a complete runtime-directory listing permits treating unrecorded versions as unowned.
  return (
    evidence.status === 'complete' &&
    (evidence.versionLiveness.get(version) ?? { status: 'exited' }).status === 'exited'
  )
}

// Cross-process race left: a version can still publish between this re-check and the delete; a shared lock would close it.
async function pruneSupersededVersions(
  evidence: PinnedDaemonVersionsEvidence,
  recheck: (() => Promise<PinnedDaemonVersionsEvidence>) | undefined
): Promise<void> {
  if (evidence.status === 'unverifiable') {
    console.warn(`[daemon] Skipping daemon-host prune: ${evidence.reason}`)
    return
  }
  const version = getAppEnvironment().getVersion()
  const root = getDaemonHostRootDir()
  let entries
  try {
    entries = await readdir(root, { withFileTypes: true })
  } catch {
    return
  }
  for (const entry of entries) {
    // A published current-version build can belong to a daemon that has not written its pid yet.
    if (!entry.isDirectory() || entry.name === version) {
      continue
    }
    if (!exitedIn(evidence, entry.name) || (recheck && !exitedIn(await recheck(), entry.name))) {
      continue
    }
    await reclaimUnownedDaemonHostDir({ status: 'exited' }, join(root, entry.name))
  }
}

/** Reclaim older build-* mirrors under the current version after local rebuilds; atomic rename skips any dir held open by a live daemon. */
export async function pruneSupersededSameVersionBuilds(nowMs = Date.now()): Promise<void> {
  if (!isPackagedElectronWin32()) {
    return
  }
  inFlightSameVersionBuildPrune ??= runSameVersionBuildPrune(nowMs).finally(() => {
    inFlightSameVersionBuildPrune = null
  })
  await inFlightSameVersionBuildPrune
}

async function runSameVersionBuildPrune(nowMs: number): Promise<void> {
  const versionRoot = join(getDaemonHostRootDir(), getAppEnvironment().getVersion())
  const entries = await readdir(versionRoot, { withFileTypes: true }).catch(() => [])
  const buildDirs = entries.filter(
    (entry) => entry.isDirectory() && entry.name.startsWith('build-')
  )
  if (buildDirs.length <= 1) {
    return
  }
  const stamped = await Promise.all(
    buildDirs.map(async (entry) => {
      const fullPath = join(versionRoot, entry.name)
      const marker = await readDaemonHostBuildMarker(fullPath).catch(() => null)
      const parsedCompleted = marker ? Date.parse(marker.completedAt) : Number.NaN
      const mtimeMs = Number.isFinite(parsedCompleted)
        ? parsedCompleted
        : await stat(fullPath).then(
            (info) => info.mtimeMs,
            () => nowMs
          )
      return { name: entry.name, fullPath, mtimeMs }
    })
  )
  stamped.sort((left, right) => right.mtimeMs - left.mtimeMs)
  const newestBuildName = stamped[0]?.name ?? null
  for (const candidate of stamped) {
    if (
      candidate.name === newestBuildName ||
      nowMs - candidate.mtimeMs < SAME_VERSION_BUILD_GRACE_MS
    ) {
      continue
    }
    // Atomic rename fails on Windows if any running process holds an image/handle inside the directory, leaving it untouched.
    const stagedPath = join(
      versionRoot,
      daemonHostStagingName(process.pid, randomBytes(6).toString('hex'))
    )
    try {
      await rename(candidate.fullPath, stagedPath)
    } catch {
      continue
    }
    await removeDaemonHostTree(stagedPath).catch(() => {
      // Interrupted removals are reclaimed as abandoned staging on a later launch.
    })
  }
}

/** Reclaim only copies whose writer positively exited, independently of daemon pid publication. */
export async function pruneDaemonHostStaging(): Promise<void> {
  if (!isPackagedElectronWin32()) {
    return
  }
  // The launcher and provider init both start this; one walk serves both.
  inFlightStagingPrune ??= reclaimAbandonedDaemonHostStaging(
    join(getDaemonHostRootDir(), getAppEnvironment().getVersion())
  ).finally(() => {
    inFlightStagingPrune = null
  })
  await inFlightStagingPrune
}
