import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import SyncDatabase, { isSqliteAvailable } from '../sqlite/sync-database'
import { SCHEMA_SQL, type PersistedSnapshot } from './task-console-db-schema'
import { taskConsoleGroups } from './task-console-groups'
import { taskConsoleProfiles } from './task-console-profiles'
import { taskConsoleTasks } from './task-console-tasks'
import { taskConsoleWorkflows } from './task-console-workflows'
import { taskConsoleTokenStorage } from './task-console-token-storage'

export type TaskConsoleStore = {
  db: SyncDatabase | null
  snapshot: PersistedSnapshot
  persist: () => void
}

function loadSnapshot(path: string): PersistedSnapshot {
  const empty = { profiles: [], groups: [], tasks: [], messages: [] }
  if (!existsSync(path)) {
    return empty
  }
  try {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the JSON fallback is written by the store and missing collections are normalized below.
    const parsed = JSON.parse(readFileSync(path, 'utf8')) as Partial<PersistedSnapshot>
    return {
      routingConfig: parsed.routingConfig,
      workflows: parsed.workflows,
      deletedTasks: parsed.deletedTasks,
      profiles: Array.isArray(parsed.profiles) ? parsed.profiles : [],
      groups: Array.isArray(parsed.groups) ? parsed.groups : [],
      tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
      messages: Array.isArray(parsed.messages) ? parsed.messages : [],
      sessionEnvOverrides:
        parsed.sessionEnvOverrides && typeof parsed.sessionEnvOverrides === 'object'
          ? parsed.sessionEnvOverrides
          : {}
    }
  } catch {
    return empty
  }
}

export function openTaskConsoleDatabase(baseDir: string) {
  mkdirSync(baseDir, { recursive: true })
  const path = join(baseDir, 'task-console.json')
  const db = isSqliteAvailable()
    ? new SyncDatabase(join(baseDir, 'task-console.db'), { timeout: 5000 })
    : null
  if (db) {
    db.exec('PRAGMA journal_mode = WAL;')
    db.exec('PRAGMA foreign_keys = ON;')
    db.exec('BEGIN IMMEDIATE;')
    try {
      db.exec(SCHEMA_SQL)
      const groupColumns = new Set(
        // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: PRAGMA table_info rows expose a string name column.
        (db.prepare('PRAGMA table_info(task_console_groups)').all() as { name: string }[]).map(
          (col) => col.name
        )
      )
      if (!groupColumns.has('outer_workspace_path')) {
        db.exec('ALTER TABLE task_console_groups ADD COLUMN outer_workspace_path TEXT;')
      }
      if (!groupColumns.has('master_model')) {
        db.exec('ALTER TABLE task_console_groups ADD COLUMN master_model TEXT;')
      }
      if (!groupColumns.has('master_effort')) {
        db.exec('ALTER TABLE task_console_groups ADD COLUMN master_effort TEXT;')
      }
      const archivedColumn = db
        .prepare("SELECT 1 FROM pragma_table_info('task_console_tasks') WHERE name = 'is_archived'")
        .get()
      if (!archivedColumn) {
        db.exec('ALTER TABLE task_console_tasks ADD COLUMN is_archived INTEGER NOT NULL DEFAULT 0;')
      }
      if (
        !db
          .prepare(
            "SELECT 1 FROM pragma_table_info('task_console_tasks') WHERE name = 'token_history_json'"
          )
          .get()
      ) {
        db.exec(
          "ALTER TABLE task_console_tasks ADD COLUMN token_history_json TEXT NOT NULL DEFAULT '{}';"
        )
      }
      if (
        !db
          .prepare(
            "SELECT 1 FROM pragma_table_info('task_console_tasks') WHERE name = 'execution_turn_ms_json'"
          )
          .get()
      ) {
        db.exec(
          "ALTER TABLE task_console_tasks ADD COLUMN execution_turn_ms_json TEXT NOT NULL DEFAULT '{}';"
        )
      }
      if (
        !db
          .prepare(
            "SELECT 1 FROM pragma_table_info('task_console_messages') WHERE name = 'activity_kind'"
          )
          .get()
      ) {
        db.exec('ALTER TABLE task_console_messages ADD COLUMN activity_kind TEXT;')
      }
      db.exec('COMMIT;')
    } catch (error) {
      db.close()
      throw error
    }
  }
  const snapshot = db ? { profiles: [], groups: [], tasks: [], messages: [] } : loadSnapshot(path)
  const store: TaskConsoleStore = {
    db,
    snapshot,
    persist: () => {
      const temporary = `${path}.tmp`
      writeFileSync(temporary, JSON.stringify(snapshot, null, 2), 'utf8')
      renameSync(temporary, path)
    }
  }
  return {
    ...taskConsoleProfiles(store),
    ...taskConsoleGroups(store),
    ...taskConsoleTasks(store),
    ...taskConsoleTokenStorage(store),
    ...taskConsoleWorkflows(store),
    close: () => db?.close()
  }
}

export type TaskConsoleDatabase = ReturnType<typeof openTaskConsoleDatabase>
