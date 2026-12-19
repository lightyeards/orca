import { EventEmitter } from 'node:events'
import type { WorkerRequestTransport } from '../worker-threads/worker-thread-transport'
import { unrefTimer } from '../../shared/timers/unref-timer'
import { createChildProcessWorker } from './child-process-worker-factory'
import { WORKER_CHILD_ABANDONED_CODE, workerDisabled } from './worker-thread-child-process'
import { toWorkerChildError } from './worker-thread-child-stdin'
import type {
  WorkerThreadChildEvent,
  WorkerThreadDaemonForkSpec
} from './worker-thread-child-process-protocol'

const DETACH_TERMINATE_FALLBACK_MS = 500
const DAEMON_REQUEST_ID = 1

export type DaemonForkWorkerFactory = () => WorkerRequestTransport

/** Ephemeral stand-in for a detached daemon forked on a dedicated worker thread so CreateProcessW never blocks main. */
export class WorkerDaemonChildProcess extends EventEmitter {
  pid: number | undefined = undefined
  exitCode: number | null = null
  signalCode: NodeJS.Signals | null = null
  connected = true
  private detachedFromWorker = false
  private workerClosed = false
  private detachTimer: ReturnType<typeof setTimeout> | null = null
  private workerError: string | null = null

  readonly stderr: EventEmitter & { destroy(): void } = Object.assign(new EventEmitter(), {
    destroy: (): void => {}
  })

  constructor(private readonly worker: WorkerRequestTransport) {
    super()
    worker.unref?.()
    worker.on('message', this.onMessage)
    worker.on('error', this.onWorkerError)
    worker.on('exit', this.onWorkerExit)
  }

  isDetachedFromWorker(): boolean {
    return this.detachedFromWorker || !this.connected
  }

  disconnect(): void {
    if (!this.connected) {
      return
    }
    this.connected = false
    if (this.workerClosed) {
      this.detachedFromWorker = true
      return
    }
    try {
      this.worker.postMessage({ type: 'detach-daemon', id: DAEMON_REQUEST_ID })
    } catch {
      this.finishDetach()
      return
    }
    this.detachTimer = setTimeout(() => this.finishDetach(), DETACH_TERMINATE_FALLBACK_MS)
    unrefTimer(this.detachTimer)
  }

  unref(): void {
    // The ephemeral worker is already unref'd and terminates on detach.
  }

  kill(signal?: NodeJS.Signals): boolean {
    if (this.pid === undefined || this.exitCode !== null || this.signalCode !== null) {
      return false
    }
    try {
      process.kill(this.pid, signal)
      return true
    } catch {
      return false
    }
  }

  private readonly onMessage = (raw: unknown): void => {
    const event = raw as WorkerThreadChildEvent
    if (event.type === 'ready' || !('id' in event) || event.id !== DAEMON_REQUEST_ID) {
      return
    }
    switch (event.type) {
      case 'daemon-spawned':
        this.pid = event.pid
        this.emit('spawn')
        return
      case 'daemon-stderr':
        this.stderr.emit(
          'data',
          Buffer.from(event.chunk.buffer, event.chunk.byteOffset, event.chunk.byteLength)
        )
        return
      case 'daemon-message':
        this.emit('message', event.message)
        return
      case 'daemon-error':
        if (this.listenerCount('error') > 0) {
          this.emit('error', toWorkerChildError(event.error))
        }
        return
      case 'daemon-exit':
        this.exitCode = event.code
        this.signalCode = event.signal
        this.connected = false
        this.emit('exit', event.code, event.signal)
        this.closeWorker()
        return
      case 'daemon-detached':
        this.finishDetach()
    }
  }

  private readonly onWorkerError = (error: Error): void => {
    this.workerError ??= error.message
  }

  private readonly onWorkerExit = (code: number): void => {
    if (this.detachedFromWorker || this.workerClosed) {
      return
    }
    const message =
      this.workerError === null
        ? `Daemon fork worker exited with code ${code}`
        : `Daemon fork worker failed: ${this.workerError}`
    this.closeWorker()
    if (this.exitCode === null && this.signalCode === null && this.listenerCount('error') > 0) {
      this.emit('error', Object.assign(new Error(message), { code: WORKER_CHILD_ABANDONED_CODE }))
    }
  }

  private finishDetach(): void {
    this.detachedFromWorker = true
    this.closeWorker()
  }

  private closeWorker(): void {
    if (this.workerClosed) {
      return
    }
    this.workerClosed = true
    if (this.detachTimer) {
      clearTimeout(this.detachTimer)
      this.detachTimer = null
    }
    this.worker.off('message', this.onMessage)
    this.worker.off('error', this.onWorkerError)
    this.worker.off('exit', this.onWorkerExit)
    this.worker.removeAllListeners()
    void this.worker.terminate().catch(() => {})
  }
}

/** Polls a detached worker-forked daemon PID until ESRCH; returns a stop callback when active. */
export function watchDetachedWorkerDaemonExit(
  child: unknown,
  onExit: () => void
): (() => void) | null {
  if (!(child instanceof WorkerDaemonChildProcess) || !child.isDetachedFromWorker() || !child.pid) {
    return null
  }
  const pid = child.pid
  const timer = setInterval(() => {
    try {
      process.kill(pid, 0)
    } catch (error) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        error.code === 'ESRCH'
      ) {
        onExit()
      }
    }
  }, 25)
  unrefTimer(timer)
  return () => clearInterval(timer)
}

/** Forks a detached daemon on an ephemeral worker thread so slow CreateProcessW scans never freeze main or stall the shared CLI spawner. */
export function forkDaemonOnWorkerThread(
  spec: WorkerThreadDaemonForkSpec,
  factory?: DaemonForkWorkerFactory
): WorkerDaemonChildProcess | null {
  if (!factory && workerDisabled()) {
    return null
  }
  const createWorker = factory ?? createChildProcessWorker
  let worker: WorkerRequestTransport
  try {
    worker = createWorker()
  } catch {
    return null
  }
  const child = new WorkerDaemonChildProcess(worker)
  try {
    worker.postMessage({ type: 'fork-daemon', id: DAEMON_REQUEST_ID, spec })
  } catch {
    child.disconnect()
    return null
  }
  return child
}
