import type { AgentSessionModelCatalogResult } from '../../../../shared/agent-session/agent-session-wire'
import {
  TASK_CONSOLE_CC_SWITCH_SOURCE,
  TASK_CONSOLE_DSH_CC_SWITCH_SOURCE
} from '../../../../shared/task-console/task-console-env-overrides'
import { callStructuredAgentSession } from '@/runtime/native-chat/requests/structured-agent-session-call'
import { toRuntimeWorktreeSelector } from '@/runtime/rpc/targets/runtime-worktree-selector'
import {
  supportedTaskConsoleEffort,
  taskConsoleModelEfforts,
  taskConsoleProviderEfforts
} from './task-console-effort-catalog'

const LOCAL_TARGET = { kind: 'local' } as const

export async function resolveTaskConsoleLaunchEffort({
  agent,
  worktreeId,
  model,
  effort,
  overrides
}: {
  agent: string
  worktreeId: string
  model?: string | null
  effort?: string
  overrides?: Record<string, string>
}): Promise<string> {
  if (!effort || effort === 'default') {
    return ''
  }
  try {
    const dshSourceId = agent === 'dsh' && overrides?.[TASK_CONSOLE_DSH_CC_SWITCH_SOURCE]
    if (dshSourceId) {
      const providers = await window.api.taskConsole.listCCSwitchProviders('dsh')
      const source = providers.find(({ id }) => id === dshSourceId)
      return supportedTaskConsoleEffort(effort, taskConsoleProviderEfforts(source, model ?? ''))
    }
    // Another credential scope's catalog cannot vouch for model capabilities on this bridge.
    if (
      overrides?.[TASK_CONSOLE_CC_SWITCH_SOURCE] ||
      overrides?.ANTHROPIC_BASE_URL ||
      overrides?.ANTHROPIC_API_KEY ||
      overrides?.ANTHROPIC_AUTH_TOKEN ||
      overrides?.CLAUDE_CONFIG_DIR
    ) {
      return ''
    }
    const request = {
      agent,
      worktree: toRuntimeWorktreeSelector(worktreeId),
      ...(model ? { selectedModel: model } : {})
    }
    const options = { signal: AbortSignal.timeout(1200) }
    const read = (waitForListing: boolean) =>
      callStructuredAgentSession<AgentSessionModelCatalogResult>(
        LOCAL_TARGET,
        'agentSession.modelCatalog',
        { ...request, ...(waitForListing ? { waitForListing } : {}) },
        options
      )
    const initial = await read(false)
    const catalog = initial.listingInProgress ? await read(true) : initial
    return catalog.origin !== 'unknown' &&
      !catalog.listingInProgress &&
      (model || catalog.listingNamesConfiguredModel !== false)
      ? supportedTaskConsoleEffort(effort, taskConsoleModelEfforts(catalog.models, model ?? ''))
      : ''
  } catch {
    return ''
  }
}
