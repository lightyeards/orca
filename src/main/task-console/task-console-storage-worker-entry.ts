import { parentPort } from 'node:worker_threads'
import { installWorkerSendLedger } from '../worker-threads/worker-send-ledger'
import {
  openTaskConsoleStorage,
  type TaskConsoleStorage,
  type TaskConsoleStorageRequest,
  type TaskConsoleStorageResponse
} from './task-console-storage-operations'

installWorkerSendLedger('orca-task-console-storage')

const stores = new Map<string, TaskConsoleStorage>()

function run(request: TaskConsoleStorageRequest): TaskConsoleStorageResponse {
  const { baseDir, id, operation, args } = request
  try {
    let store = stores.get(baseDir)
    if (!store) {
      store = openTaskConsoleStorage(baseDir)
      stores.set(baseDir, store)
    }
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the client pairs the operation name and arguments using its storage signature.
    const call = store[operation] as (...parameters: unknown[]) => unknown
    const value = call(...args)
    return { id, ok: true, value }
  } catch (error) {
    return { id, ok: false, error: error instanceof Error ? error.message : String(error) }
  }
}

const port = parentPort
if (port) {
  port.on('message', (request: TaskConsoleStorageRequest) => port.postMessage(run(request)))
  port.on('close', () => {
    for (const store of stores.values()) {
      store.close()
    }
  })
}
