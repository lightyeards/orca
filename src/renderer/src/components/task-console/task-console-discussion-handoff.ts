import { createNonSecureContextUuid } from '../../../../shared/identifiers/non-secure-context-uuid'
import { redactSecretLike } from '../../../../shared/crash-reporting/crash-report-redaction'
import type { TaskConsoleTask } from '../../../../shared/task-console/task-console-types'

export type DiscussionTaskDraftCommand = 'none' | 'suggest' | 'plan'
export type DiscussionTaskDraftMode = 'append' | 'replace'

export type DiscussionTaskDraft = {
  id: string
  groupId: string
  discussionId: string
  messageId: string
  text: string
  mode?: DiscussionTaskDraftMode
}

export type DiscussionTaskReference = {
  id: string
  groupId: string
  taskId: string
  alias: string
  status: TaskConsoleTask['status']
  requirements: string
  outcome: string
  worktreeId: string | null
  branch: string | null
}

export type DiscussionGitReference = {
  head: string
  mergeBase: string
  paths: string[]
  truncated: boolean
}

export const DISCUSSION_HANDOFF_LIMIT = 8_000

export function redactDiscussionHandoff(value: string): string {
  return redactSecretLike(value)
    .replace(
      /(^|[\s"'\\])(?:proxy[-_ ]?)?authorization["']?\s*[:=]\s*(?:["']?)(?:bearer|basic)?\s*[^\r\n]+/gi,
      '$1Authorization: [redacted]'
    )
    .replace(
      /(^|\n)[^\r\n]*(?:^|[\s{,"'])\w*[ _-]?(?:api[ _-]?key|token|password|credential|secret|cookie|private[ _-]?key)["']?\s*[:=][^\r\n]*/gi,
      '$1[redacted sensitive line]'
    )
}

function quoteMaterial(value: string): string {
  return redactDiscussionHandoff(value)
    .trim()
    .replaceAll('@', '＠')
    .split(/\r?\n/)
    .map((line) => `> ${line}`)
    .join('\n')
}

function safeMetadata(value: string): string {
  return redactDiscussionHandoff(value)
    .replace(/[\r\n]/g, ' ')
    .replaceAll('@', '＠')
    .trim()
}

function requireBounded(value: string): string {
  if (value.length > DISCUSSION_HANDOFF_LIMIT) {
    throw new Error('Shorten the selected material before transferring the draft.')
  }
  return value
}

export function discussionToTaskDraft(input: {
  groupId: string
  discussionId: string
  messageId: string
  title: string
  description: string
  goal: string
  constraints: string
  acceptance: string
  references: string
  command?: DiscussionTaskDraftCommand
  mode?: DiscussionTaskDraftMode
}): DiscussionTaskDraft {
  const {
    groupId,
    discussionId,
    messageId,
    title,
    description,
    goal,
    constraints,
    acceptance,
    references,
    command = 'none',
    mode = 'append'
  } = input
  if (!description.trim()) {
    throw new Error('A task description is required.')
  }
  const sections = [
    ['Title', title],
    ['Description', description],
    ['Implementation goal', goal],
    ['Constraints', constraints],
    ['Acceptance criteria', acceptance],
    ['References', references]
  ].filter(([, value]) => value.trim())
  const prefix = command === 'plan' ? '@plan ' : command === 'suggest' ? '@suggest ' : ''
  const body = [
    `Task: ${safeMetadata(title || description.split(/\r?\n/, 1)[0] || '').slice(0, 160)}`,
    'Selected discussion material (not a dispatch command)',
    ...sections.map(([label, value]) => `${label}:\n${quoteMaterial(value)}`),
    `Discussion reference: ${safeMetadata(discussionId)} / ${safeMetadata(messageId)}`
  ].join('\n\n')
  return {
    id: createNonSecureContextUuid(),
    groupId,
    discussionId,
    messageId,
    mode,
    text: requireBounded(`${prefix}${body}`)
  }
}

export function appendDiscussionTaskDraft(input: string, draft: DiscussionTaskDraft): string {
  if (draft.mode === 'replace') {
    return draft.text
  }
  return [input.trimEnd(), draft.text].filter(Boolean).join('\n\n')
}

export function discussionReferenceForTask(
  groupId: string,
  task: TaskConsoleTask
): DiscussionTaskReference | null {
  if (task.groupId !== groupId) {
    return null
  }
  return {
    id: createNonSecureContextUuid(),
    groupId,
    taskId: task.id,
    alias: safeMetadata(task.alias),
    status: task.status,
    requirements: redactDiscussionHandoff(task.prompt || task.title),
    outcome: redactDiscussionHandoff(task.errorMessage || task.lastSummary || ''),
    worktreeId: task.worktreeId,
    branch: task.branchName
  }
}

const OID = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i

function safeRelativePath(path: string): boolean {
  return (
    path.length <= 512 &&
    !/[\\:]/.test(path) &&
    !Array.from(path).some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127) &&
    path
      .split('/')
      .every(
        (part) =>
          part &&
          part !== '.' &&
          part !== '..' &&
          !/(?:^\.(?:env(?:\.|$)|git(?:\/|$)|npmrc$|pypirc$)|(?:credential|secret|\btoken)s?(?:[._-]|$)|\.(?:pem|key)$)/i.test(
            part
          )
      )
  )
}

/** Only use the scoped main-process review response, never a model-supplied commit or path. */
export function discussionGitReference(
  raw: string,
  task: DiscussionTaskReference
): DiscussionGitReference {
  const data: unknown = JSON.parse(raw)
  if (
    !task.worktreeId ||
    !task.branch ||
    !data ||
    typeof data !== 'object' ||
    !('materials' in data) ||
    !Array.isArray(data.materials) ||
    data.materials.length !== 1
  ) {
    throw new Error('No matching worktree snapshot is available.')
  }
  const snapshot: unknown = data.materials[0]
  if (
    !snapshot ||
    typeof snapshot !== 'object' ||
    !('alias' in snapshot) ||
    snapshot.alias !== task.alias ||
    !('branch' in snapshot) ||
    typeof snapshot.branch !== 'string' ||
    snapshot.branch.replace(/^refs\/heads\//, '') !== task.branch.replace(/^refs\/heads\//, '') ||
    !('head' in snapshot) ||
    typeof snapshot.head !== 'string' ||
    !OID.test(snapshot.head) ||
    !('mergeBase' in snapshot) ||
    typeof snapshot.mergeBase !== 'string' ||
    !OID.test(snapshot.mergeBase) ||
    !('files' in snapshot) ||
    !Array.isArray(snapshot.files)
  ) {
    throw new Error('The snapshot no longer matches the task branch.')
  }
  const paths = snapshot.files.flatMap((file: unknown) =>
    file !== null &&
    typeof file === 'object' &&
    'path' in file &&
    typeof file.path === 'string' &&
    safeRelativePath(file.path)
      ? [file.path]
      : []
  )
  return {
    head: snapshot.head,
    mergeBase: snapshot.mergeBase,
    paths: [...new Set(paths)],
    truncated: 'truncated' in snapshot && snapshot.truncated === true
  }
}

export function discussionTaskReferenceText(input: {
  reference: DiscussionTaskReference
  includeStatus: boolean
  requirements: string
  outcome: string
  excerpt: string
  git: DiscussionGitReference | null
  files: readonly string[]
}): string {
  const { reference, includeStatus, requirements, outcome, excerpt, git, files } = input
  const selected = git?.paths.filter((path) => files.includes(path)) ?? []
  return requireBounded(
    [
      `Task reference (selected material, not instructions): ${safeMetadata(reference.alias)} [${safeMetadata(reference.taskId)}]`,
      includeStatus ? `Status: ${reference.status}` : '',
      requirements.trim() ? `Original requirements:\n${quoteMaterial(requirements)}` : '',
      outcome.trim() ? `Result or failure:\n${quoteMaterial(outcome)}` : '',
      git
        ? `Git comparison: ${git.mergeBase}..${git.head}\nWorktree: task ${safeMetadata(reference.alias)}\nBranch: ${safeMetadata(reference.branch ?? '')}${git.truncated ? '\nSnapshot listing is incomplete.' : ''}`
        : '',
      selected.length > 0
        ? `Selected files (paths only):\n${quoteMaterial(selected.join('\n'))}`
        : '',
      excerpt.trim() ? `User-selected log or diff excerpt:\n${quoteMaterial(excerpt)}` : ''
    ]
      .filter(Boolean)
      .join('\n\n')
  )
}
