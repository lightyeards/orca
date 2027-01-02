import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, realpathSync, readFileSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, basename } from 'node:path'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { registerHooks } from 'node:module'
import { chromium } from 'playwright-core'
import { setTimeout as delay } from 'node:timers/promises'
import { parseArgs } from 'node:util'

const fixtures = new URL('../../../../tests/e2e/desktop/electron-fixtures/', import.meta.url)
// Node 24 reads TypeScript directly, but these fixture modules omit sibling extensions.
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL?.startsWith(fixtures.href) && specifier.startsWith('./')) {
      const sibling = new URL(`${specifier}.ts`, context.parentURL)
      if (existsSync(sibling)) {
        return { url: sibling.href, shortCircuit: true }
      }
    }
    return nextResolve(specifier, context)
  }
})
const { createElectronHomeIsolation } = await import(
  new URL('electron-home-isolation.ts', fixtures)
)
const { cleanupE2EDaemons, waitForExit } = await import(
  new URL('electron-process-shutdown.ts', fixtures)
)
hooks.deregister()
const { values: args } = parseArgs({
  options: {
    exe: { type: 'string' },
    scenario: { type: 'string' },
    width: { type: 'string', default: '1440' },
    height: { type: 'string', default: '960' }
  }
})
if (process.platform !== 'win32') {
  throw new Error('This runner targets Orca for Windows')
}
const exe = realpathSync.native(
  args.exe ?? join(process.env.LOCALAPPDATA, 'Programs/orca/Orca.exe')
)
if (basename(exe).toLowerCase() !== 'orca.exe' || !existsSync(join(exe, '../resources/app.asar'))) {
  throw new Error('Expected installed or unpacked Orca.exe')
}
const viewport = { width: Number(args.width), height: Number(args.height) }
if (!Object.values(viewport).every((v) => Number.isInteger(v) && v > 0 && v <= 8192)) {
  throw new Error('Invalid viewport')
}
const scenarioPath = args.scenario
  ? resolve(args.scenario)
  : fileURLToPath(new URL('./smoke.mjs', import.meta.url))
const scenario = (await import(pathToFileURL(scenarioPath).href)).default
if (typeof scenario !== 'function') {
  throw new Error('Expected a default async scenario function')
}
const temp = realpathSync.native(tmpdir())
const root = mkdtempSync(join(temp, 'orca-bg-'))
const profile = join(root, 'profile')
const workspace = join(root, 'workspace')
mkdirSync(workspace)
const { env, isolatedHome } = createElectronHomeIsolation({
  inheritedEnv: process.env,
  launchEnv: {},
  extraEnv: {},
  userDataDir: profile
})
for (const key of Object.keys(env)) {
  if (/^(ORCA_|GIT_|ELECTRON_|NODE_OPTIONS$|APPDATA$|LOCALAPPDATA$)/i.test(key)) {
    delete env[key]
  }
}
Object.assign(env, {
  ORCA_E2E_USER_DATA_DIR: profile,
  ORCA_E2E_HOME_DIR: isolatedHome,
  ORCA_BACKGROUND_LAUNCH: '1',
  ORCA_E2E_HEADLESS: '1',
  APPDATA: join(isolatedHome, 'AppData/Roaming'),
  LOCALAPPDATA: join(isolatedHome, 'AppData/Local')
})
let proc, browser, page, timer, failure, result
const abort = new AbortController()
const cancel = () => abort.abort(new Error('Cancelled'))
process.once('SIGINT', cancel)
process.once('SIGTERM', cancel)
async function run() {
  proc = spawn(
    exe,
    [
      '--remote-debugging-address=127.0.0.1',
      '--remote-debugging-port=0',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding'
    ],
    { env, cwd: root, windowsHide: true, stdio: 'ignore' }
  )
  proc.once('error', (error) => abort.abort(error))
  const portFile = join(profile, 'DevToolsActivePort')
  let ws
  for (let i = 0; i < 300; i++) {
    abort.signal.throwIfAborted()
    if (proc.exitCode !== null) {
      throw new Error('Orca exited before CDP was ready')
    }
    if (existsSync(portFile)) {
      const [port, endpoint] = readFileSync(portFile, 'utf8').split(/\r?\n/)
      if (/^\d+$/.test(port) && /^\/devtools\/browser\/[\da-f-]+$/i.test(endpoint)) {
        ws = `ws://127.0.0.1:${port}${endpoint}`
        break
      }
    }
    await delay(150)
  }
  if (!ws) {
    throw new Error('No CDP endpoint in isolated profile')
  }
  browser = await chromium.connectOverCDP(ws, { timeout: 15000 })
  for (let i = 0; i < 200; i++) {
    abort.signal.throwIfAborted()
    page = browser
      .contexts()
      .flatMap((c) => c.pages())
      .find((p) => p.url().endsWith('/resources/app.asar/out/renderer/index.html'))
    if (page) {
      break
    }
    await delay(150)
  }
  if (!page) {
    throw new Error('Packaged Orca renderer missing')
  }
  page.setDefaultTimeout(20000)
  await page.setViewportSize(viewport)
  await page.waitForFunction(() => !!window.api?.app?.quit)
  return scenario({ page, workspace, viewport, env, signal: abort.signal })
}
try {
  timer = setTimeout(() => abort.abort(new Error('Test exceeded 180 seconds')), 180000)
  result = await Promise.race([
    run(),
    new Promise((_, reject) =>
      abort.signal.addEventListener('abort', () => reject(abort.signal.reason), { once: true })
    )
  ])
} catch (error) {
  failure = error
} finally {
  await cleanup()
}
async function cleanup() {
  clearTimeout(timer)
  if (page && !page.isClosed()) {
    await Promise.race([
      page
        .evaluate(() => {
          setTimeout(() => window.api.app.quit(), 50)
        })
        .catch(() => {}),
      delay(1500)
    ])
  }
  if (proc?.pid && !(await waitForExit(proc, 10000))) {
    proc.kill()
    await waitForExit(proc, 5000)
    failure ??= new Error('Test instance did not quit normally')
  }

  await cleanupE2EDaemons(profile)
  await Promise.race([browser?.close().catch(() => {}), delay(1500)])
  if (realpathSync.native(root) !== root || !root.startsWith(join(temp, 'orca-bg-'))) {
    throw new Error('Unexpected temporary directory')
  }
  rmSync(root, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 })
}
if (failure) {
  throw failure
}
console.log(
  JSON.stringify({ passed: true, exe, viewport, scenario: basename(scenarioPath), result }, null, 2)
)
