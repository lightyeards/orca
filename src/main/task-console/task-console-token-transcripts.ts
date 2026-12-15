import type { AgentSessionRecord } from '../../shared/agent-session/lifecycle/agent-session-record'
import { toWindowsWslUncPath } from '../../shared/file-access/wsl-paths'
import type { TaskConsoleTokenUsage } from '../../shared/task-console/task-console-token-usage'
import { parseForHost } from '../ai-vault/scanners/opencode/reader-transport/session-scanner-opencode-sqlite-worker-spawn'
import { CLAUDE_CLI_CONVERSATIONS } from '../claude/claude-cli-conversations'
import { CODEX_CLI_CONVERSATIONS } from '../codex/history/journal-views/codex-cli-conversations'
import { DSH_TRANSCRIPT_IMPORT } from '../dsh/dsh-transcript-import'
import { OPENCODE_TRANSCRIPT_IMPORT } from '../opencode/transcripts/opencode-transcript-import'
import type { StructuredAgentTranscriptImport } from '../native-chat/conversation-adoption/structured-agent-cli-conversations'
import { callTaskConsoleStorage } from './task-console-storage-client'

function transcriptReader(provider: string): StructuredAgentTranscriptImport | null {
  switch (provider) {
    case 'claude':
      return CLAUDE_CLI_CONVERSATIONS.transcriptImport
    case 'codex':
      return CODEX_CLI_CONVERSATIONS.transcriptImport
    case 'dsh':
      return DSH_TRANSCRIPT_IMPORT
    case 'opencode':
      return OPENCODE_TRANSCRIPT_IMPORT
  }
  return null
}

async function locateConversation(
  reader: StructuredAgentTranscriptImport,
  record: AgentSessionRecord,
  nativeId: string,
  cwd: string
): Promise<string | null> {
  const homes = await reader.accountHomeCandidates({
    settings: {},
    selectedAccountHome: record.launchedAccount?.accountHome ?? record.accountHome
  })
  const paths = new Set<string>()
  for (const accountHome of homes) {
    const directory = reader.conversationStore({ accountHome, launchEnv: process.env })
    if (!directory) {
      continue
    }
    const distro = record.location.wslDistro
    const store =
      process.platform === 'win32' && distro && directory.startsWith('/')
        ? toWindowsWslUncPath(directory, distro)
        : directory
    if (paths.has(store)) {
      continue
    }
    paths.add(store)
    if (reader.readableContext.kind === 'container') {
      // The SQLite worker looks up the exact session in the account's database.
      return store
    }
    const path = await reader.findTranscript({
      providerSessionId: nativeId,
      store,
      launchEnv: process.env,
      workspaceCwd: cwd
    })
    if (path) {
      return path
    }
  }
  return null
}

export async function readTaskConsoleTranscriptTokens(
  baseDir: string,
  record: AgentSessionRecord,
  provider: string,
  nativeId: string,
  workspacePath: string
): Promise<TaskConsoleTokenUsage | undefined> {
  const reader = transcriptReader(provider)
  const path =
    reader &&
    (await locateConversation(reader, record, nativeId, record.launchDirectory ?? workspacePath))
  if (!path) {
    return undefined
  }
  if (provider === 'claude' || provider === 'codex' || provider === 'dsh') {
    return callTaskConsoleStorage(baseDir, 'readTokenFile', provider, path, nativeId)
  }
  const usage = await parseForHost({
    dbPath: path,
    sessionId: nativeId,
    platform: process.platform
  })
  return usage && usage.totalTokens > 0 ? { total: usage.totalTokens } : undefined
}
