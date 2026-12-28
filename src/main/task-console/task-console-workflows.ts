import type {
  SaveTaskConsoleWorkflow,
  TaskConsoleWorkflowKey,
  TaskConsoleWorkflowRecord
} from '../../shared/task-console/task-console-types'
import type { TaskConsoleStore } from './task-console-db'

function workflowKey({ groupId, kind }: TaskConsoleWorkflowKey): string {
  if (
    !/^tcg_[a-zA-Z0-9_-]{1,64}$/.test(groupId) ||
    (kind !== 'plan' &&
      kind !== 'flagship' &&
      kind !== 'discussion' &&
      kind !== 'overview' &&
      kind !== 'decisions' &&
      kind !== 'mailbox')
  ) {
    throw new Error('无效的任务总控工作流。')
  }
  return `${groupId}:${kind}`
}

export function taskConsoleWorkflows({ db, snapshot, persist }: TaskConsoleStore) {
  function getWorkflow(input: TaskConsoleWorkflowKey): TaskConsoleWorkflowRecord | null {
    const key = workflowKey(input)
    if (!db) {
      return snapshot.workflows?.[key] ?? null
    }
    const row = db
      .prepare(
        'SELECT revision, value_json FROM task_console_workflows WHERE group_id = ? AND kind = ?'
      )
      .get(input.groupId, input.kind)
    return typeof row?.revision === 'number' && typeof row.value_json === 'string'
      ? { revision: row.revision, value: JSON.parse(row.value_json) }
      : null
  }

  function saveWorkflow(input: SaveTaskConsoleWorkflow): TaskConsoleWorkflowRecord {
    const key = workflowKey(input)
    const { groupId, kind, expectedRevision, value } = input
    const json = JSON.stringify(value)
    if (
      !Number.isSafeInteger(expectedRevision) ||
      expectedRevision < 0 ||
      !json ||
      Buffer.byteLength(json) > 1024 * 1024
    ) {
      throw new Error('工作流修订号无效，或草稿超过 1 MiB。')
    }
    const revision = expectedRevision + 1
    const conflict = () => new Error('工作流已在其他窗口更新。请重新加载后再操作。')
    if (db) {
      const result =
        expectedRevision === 0
          ? db
              .prepare(
                'INSERT INTO task_console_workflows (group_id, kind, revision, value_json) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING'
              )
              .run(groupId, kind, revision, json)
          : db
              .prepare(
                'UPDATE task_console_workflows SET revision = ?, value_json = ? WHERE group_id = ? AND kind = ? AND revision = ?'
              )
              .run(revision, json, groupId, kind, expectedRevision)
      if (Number(result.changes) !== 1) {
        throw conflict()
      }
      return { revision, value }
    }
    if (!snapshot.groups.some((group) => group.id === groupId)) {
      throw new Error('任务集合体已不存在。')
    }
    const records = (snapshot.workflows ??= {})
    const previous = records[key]
    if ((previous?.revision ?? 0) !== expectedRevision) {
      throw conflict()
    }
    const next = { revision, value: JSON.parse(json) }
    records[key] = next
    try {
      persist()
    } catch (error) {
      if (previous) {
        records[key] = previous
      } else {
        delete records[key]
      }
      throw error
    }
    return next
  }

  return { getWorkflow, saveWorkflow }
}
