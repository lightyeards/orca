import { callStructuredAgentSession } from '@/runtime/native-chat/requests/structured-agent-session-call'
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type {
  TaskConsoleAgentProfile,
  TaskConsoleAttachment,
  TaskConsoleEffortLevel,
  TaskConsoleGroup
} from '../../../../shared/task-console/task-console-types'

export const LOCAL_RUNTIME_TARGET: RuntimeClientTarget = { kind: 'local' }

export function buildAttachmentBody(attachments: TaskConsoleAttachment[]): {
  path: string
  mimeType: string
  name: string
}[] {
  return attachments.map((att) => ({
    path: att.localPath,
    mimeType: att.mimeType,
    name: att.fileName
  }))
}

export function resolveProfileByHandle(
  handle: string,
  profiles: readonly TaskConsoleAgentProfile[]
): TaskConsoleAgentProfile | null {
  const lower = handle.trim().toLowerCase()
  return profiles.find((p) => p.handle.toLowerCase() === lower) ?? null
}

export async function createStructuredSessionSafe(params: {
  agent: string
  cwd: string
  worktreeId?: string | null
  title: string
  model?: string | null
  effort?: TaskConsoleEffortLevel
  envOverrides?: Record<string, string>
}): Promise<{ sessionId: string | null; surface: 'native-chat' | 'terminal' }> {
  try {
    const result = await callStructuredAgentSession<{
      ok?: boolean
      value?: { sessionId?: string }
      sessionId?: string
    }>(LOCAL_RUNTIME_TARGET, 'agentSession.create', {
      agent: params.agent,
      cwd: params.cwd,
      ...(params.worktreeId ? { worktreeId: params.worktreeId } : {}),
      title: params.title,
      ...(params.model ? { model: params.model } : {}),
      ...(params.effort ? { effort: params.effort } : {}),
      ...(params.envOverrides && Object.keys(params.envOverrides).length > 0
        ? { env: params.envOverrides }
        : {})
    })
    const sessionId = result?.value?.sessionId ?? result?.sessionId ?? null
    if (sessionId) {
      return { sessionId, surface: 'native-chat' }
    }
  } catch {
    // Fallback to terminal surface when the selected agent does not support native structured chat.
  }
  return { sessionId: null, surface: 'terminal' }
}

export async function sendTurnToSessionSafe(params: {
  sessionId: string
  text: string
  attachments: TaskConsoleAttachment[]
  model?: string | null
  effort?: TaskConsoleEffortLevel
}): Promise<boolean> {
  try {
    const clientOperationId = `tc_op_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
    await callStructuredAgentSession(LOCAL_RUNTIME_TARGET, 'agentSession.send', {
      sessionId: params.sessionId,
      clientOperationId,
      ...(params.model || params.effort
        ? {
            options: {
              ...(params.model ? { model: params.model } : {}),
              ...(params.effort ? { effort: params.effort } : {})
            }
          }
        : {}),
      body: {
        text: params.text,
        ...(params.attachments.length > 0
          ? { attachments: buildAttachmentBody(params.attachments) }
          : {})
      }
    })
    return true
  } catch {
    return false
  }
}

export async function ensureMasterSession(
  group: TaskConsoleGroup,
  profiles: readonly TaskConsoleAgentProfile[]
): Promise<string | null> {
  if (group.masterSessionId) {
    return group.masterSessionId
  }
  const profile = resolveProfileByHandle(group.masterAgent, profiles)
  const created = await createStructuredSessionSafe({
    agent: profile?.baseAgent ?? group.masterAgent,
    cwd: group.repoPath,
    worktreeId: group.workspaceId,
    title: `总控 · ${group.title}`,
    model: profile?.defaultModel ?? null,
    effort: profile?.effort ?? 'high',
    envOverrides: profile?.envOverrides
  })
  if (created.sessionId && window.api?.taskConsole) {
    await window.api.taskConsole.updateGroup({
      groupId: group.id,
      patch: { masterSessionId: created.sessionId }
    })
  }
  return created.sessionId
}
