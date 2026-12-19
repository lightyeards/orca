import type { ChildProcess } from 'node:child_process'
import { forkProcess } from '@orca/process-host/fork-process'
import type {
  WorkerThreadChildErrorPayload,
  WorkerThreadChildEvent,
  WorkerThreadDaemonForkSpec
} from './worker-thread-child-process-protocol'

type DaemonForkPort = {
  postMessage(event: WorkerThreadChildEvent, transferList?: ArrayBuffer[]): void
}

export function toWorkerThreadErrorPayload(error: unknown): WorkerThreadChildErrorPayload {
  if (!(error instanceof Error)) {
    return { message: String(error) }
  }
  const { code, errno, syscall, path }: NodeJS.ErrnoException = error
  return {
    message: error.message,
    ...(typeof code === 'string' ? { code } : {}),
    ...(typeof errno === 'number' ? { errno } : {}),
    ...(typeof syscall === 'string' ? { syscall } : {}),
    ...(typeof path === 'string' ? { path } : {})
  }
}

/** Runs detached daemon fork() on the worker thread so Windows CreateProcessW/Defender scans never block main. */
export function createWorkerThreadDaemonForkServer(port: DaemonForkPort): {
  forkDaemon: (id: number, spec: WorkerThreadDaemonForkSpec) => void
  detachDaemon: (id: number) => void
} {
  const daemons = new Map<number, { child: ChildProcess; cleanup: () => void }>()

  const detachDaemon = (id: number): void => {
    const entry = daemons.get(id)
    if (!entry) {
      port.postMessage({ type: 'daemon-detached', id })
      return
    }
    daemons.delete(id)
    entry.cleanup()
    try {
      entry.child.stderr?.destroy()
    } catch {
      /* already closed */
    }
    try {
      if (entry.child.connected) {
        entry.child.disconnect()
      }
    } catch {
      /* already disconnected */
    }
    entry.child.unref()
    port.postMessage({ type: 'daemon-detached', id })
  }

  const forkDaemon = (id: number, spec: WorkerThreadDaemonForkSpec): void => {
    let child: ChildProcess
    try {
      child = forkProcess({
        modulePath: spec.modulePath,
        args: spec.args,
        cwd: spec.cwd,
        env: spec.env,
        detached: true,
        stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
        ...(spec.execPath ? { execPath: spec.execPath } : {}),
        ...(spec.execArgv ? { execArgv: spec.execArgv } : {})
      })
    } catch (error) {
      port.postMessage({ type: 'daemon-error', id, error: toWorkerThreadErrorPayload(error) })
      return
    }
    port.postMessage({ type: 'daemon-spawned', id, pid: child.pid })

    const onStderr = (chunk: Buffer): void => {
      const bytes = new Uint8Array(chunk)
      port.postMessage({ type: 'daemon-stderr', id, chunk: bytes }, [bytes.buffer])
    }
    const onStderrError = (): void => {}
    const onMessage = (message: unknown): void => {
      port.postMessage({ type: 'daemon-message', id, message })
    }
    const onError = (error: Error): void => {
      port.postMessage({ type: 'daemon-error', id, error: toWorkerThreadErrorPayload(error) })
    }
    const onExit = (code: number | null, signal: NodeJS.Signals | null): void => {
      cleanup()
      daemons.delete(id)
      port.postMessage({ type: 'daemon-exit', id, code, signal })
    }
    const cleanup = (): void => {
      child.stderr?.off('data', onStderr)
      child.stderr?.off('error', onStderrError)
      child.off('message', onMessage)
      child.off('error', onError)
      child.off('exit', onExit)
    }

    child.stderr?.on('data', onStderr)
    child.stderr?.on('error', onStderrError)
    child.on('message', onMessage)
    child.on('error', onError)
    child.on('exit', onExit)
    daemons.set(id, { child, cleanup })
  }

  return { forkDaemon, detachDaemon }
}
