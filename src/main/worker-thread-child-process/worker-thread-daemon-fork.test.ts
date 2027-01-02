import { EventEmitter } from 'node:events'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { MessageChannel } from 'node:worker_threads'
import { afterEach, describe, expect, it } from 'vitest'
import type { WorkerRequestTransport } from '../worker-threads/worker-thread-transport'
import { WORKER_CHILD_ABANDONED_CODE } from './worker-thread-child-process'
import { serveWorkerThreadChildProcesses } from './worker-thread-child-process-server'
import { forkDaemonOnWorkerThread } from './worker-thread-daemon-fork'

describe('forkDaemonOnWorkerThread', () => {
  const tempDirs: string[] = []

  afterEach(() => {
    for (const dir of tempDirs.splice(0)) {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('forks a daemon over IPC on the worker, forwards stderr/message, and detaches cleanly', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'orca-daemon-fork-test-'))
    tempDirs.push(dir)
    const entry = join(dir, 'fake-daemon.cjs')
    writeFileSync(
      entry,
      `process.stderr.write('booting\\n');
       process.send({ type: 'ready', pid: process.pid });
       setTimeout(() => process.exit(0), 2000).unref();`
    )

    const { port1, port2 } = new MessageChannel()
    serveWorkerThreadChildProcesses(port2)
    let terminated = false
    const emitter = new EventEmitter()
    const transport: WorkerRequestTransport = {
      on: (event, listener) => emitter.on(event, listener),
      off: (event, listener) => emitter.off(event, listener),
      removeAllListeners: () => emitter.removeAllListeners(),
      postMessage: (message) => port1.postMessage(message),
      terminate: async () => {
        terminated = true
        port1.close()
        port2.close()
        return 0
      },
      unref: () => {
        port1.unref()
        port2.unref()
      }
    }
    port1.on('message', (event) => emitter.emit('message', event))

    const child = forkDaemonOnWorkerThread(
      {
        modulePath: entry,
        args: [],
        cwd: dir,
        env: { ...process.env },
        execPath: process.execPath,
        execArgv: []
      },
      () => transport
    )
    expect(child).not.toBeNull()
    let stderr = ''
    child!.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8')
    })

    const ready = await new Promise<{ type: string; pid: number }>((resolve, reject) => {
      child!.once('message', (msg) => resolve(msg as { type: string; pid: number }))
      child!.once('error', reject)
    })

    expect(ready.type).toBe('ready')
    expect(child!.pid).toBe(ready.pid)
    expect(stderr).toContain('booting')

    child!.disconnect()
    child!.unref()
    await new Promise<void>((resolve) => setTimeout(resolve, 50))
    expect(child!.isDetachedFromWorker()).toBe(true)
    expect(terminated).toBe(true)

    try {
      process.kill(ready.pid, 'SIGKILL')
    } catch {
      /* already exited */
    }
  })

  it('surfaces ERR_ORCA_WORKER_CHILD_ABANDONED when the ephemeral worker exits before spawning', async () => {
    const emitter = new EventEmitter()
    const transport: WorkerRequestTransport = {
      on: (event, listener) => emitter.on(event, listener),
      off: (event, listener) => emitter.off(event, listener),
      removeAllListeners: () => emitter.removeAllListeners(),
      postMessage: () => {
        queueMicrotask(() => emitter.emit('exit', 1))
      },
      terminate: async () => 0,
      unref: () => {}
    }

    const child = forkDaemonOnWorkerThread(
      {
        modulePath: 'missing.js',
        args: [],
        cwd: tmpdir(),
        env: {}
      },
      () => transport
    )
    const error = await new Promise<NodeJS.ErrnoException>((resolve) => {
      child!.once('error', resolve)
    })
    expect(error.code).toBe(WORKER_CHILD_ABANDONED_CODE)
    expect(child!.pid).toBeUndefined()
  })
})
