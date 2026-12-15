import {
  currentWorkerEntryLayout,
  resolveWorkerThreadEntryPath
} from '../worker-threads/worker-thread-entry-path'
import { WorkerThreadRequestQueue } from '../worker-threads/worker-thread-request-queue'
import { spawnWorkerThread } from '../worker-threads/worker-thread-spawn'
import type {
  TaskConsoleStorage,
  TaskConsoleStorageOperation,
  TaskConsoleStorageRequest,
  TaskConsoleStorageResponse
} from './task-console-storage-operations'

const queue = new WorkerThreadRequestQueue<TaskConsoleStorageRequest, TaskConsoleStorageResponse>({
  factory: () =>
    spawnWorkerThread(
      resolveWorkerThreadEntryPath(
        currentWorkerEntryLayout(__dirname),
        'task-console-storage-worker-entry.js'
      ),
      { name: 'orca-task-console-storage' }
    ),
  idleTeardownMs: 60_000,
  maxConsecutiveDeaths: 2,
  awaitRetirement: true,
  createUnavailableError: (message) => new Error(message),
  describeTimeout: (ms) => `Task Console storage stopped responding after ${ms}ms`,
  describeExit: (code) => `Task Console storage exited with code ${code}`,
  describeCrashLoop: (error) => `Task Console storage repeatedly exited: ${error}`,
  onUnavailable: (error) => console.warn('Task Console storage is unavailable', error)
})

export async function callTaskConsoleStorage<K extends TaskConsoleStorageOperation>(
  baseDir: string,
  operation: K,
  ...args: Parameters<TaskConsoleStorage[K]>
): Promise<Awaited<ReturnType<TaskConsoleStorage[K]>>> {
  const timeoutMs = operation === 'readTokenFile' ? 60_000 : 15_000
  const response = await queue.dispatch((id) => ({ id, baseDir, operation, args }), timeoutMs)
  if (!response.ok) {
    throw new Error(response.error)
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the worker returns the resolved value of this named operation.
  return response.value as Awaited<ReturnType<TaskConsoleStorage[K]>>
}
