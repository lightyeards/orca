import { taskConsoleWorkspaceHint } from '../../../../shared/task-console/task-console-workspace-hint'
import { sayAgentSessionFailureTranslated } from '@/components/native-chat/messages/notices/agent-session-failure-words-text'
import { translate } from '@/i18n/i18n'
import { agentSessionSendSubmission } from '../../../../shared/agent-session/agent-session-wire'
import { readAgentSessionFailureFact } from '../../../../shared/agent-session/failures/agent-session-failure'
import { agentSessionFailureSentence } from '../../../../shared/agent-session/failures/agent-session-failure-words'
import type {
  TaskConsoleAgentProfile,
  TaskConsoleAttachment,
  TaskConsoleGroup
} from '../../../../shared/task-console/task-console-types'
import { resolveMasterSelection } from './task-console-master-config'
import { ensureMasterSession, sendTaskConsoleTurn } from './task-console-session-runtime'
import { useTaskConsoleStore } from './task-console-store'

export async function sendTaskConsoleMasterMessage(
  group: TaskConsoleGroup,
  profiles: readonly TaskConsoleAgentProfile[],
  prompt: string,
  attachments: TaskConsoleAttachment[]
): Promise<void> {
  const { baseAgent, model } = resolveMasterSelection(group, profiles)
  try {
    const result = await sendTaskConsoleTurn({
      sessionId: await ensureMasterSession(group, profiles),
      agent: baseAgent,
      model: model || null,
      text: [
        group.outerWorkspacePath && taskConsoleWorkspaceHint(group.outerWorkspacePath),
        prompt || '请查看图片并协助处理。'
      ]
        .filter(Boolean)
        .join('\n\n'),
      attachments
    })
    const submission = agentSessionSendSubmission(result)
    if (submission?.dispatchState === 'rejected') {
      const failure = readAgentSessionFailureFact(submission.rejection)
      throw new Error(
        failure
          ? agentSessionFailureSentence(failure, 'rejection', {}, sayAgentSessionFailureTranslated)
          : (submission.reason ?? '')
      )
    }
  } catch (error) {
    const notice = await window.api.taskConsole.appendMessage({
      groupId: group.id,
      senderKind: 'system',
      senderAlias: 'master',
      content: translate(
        'settings.taskConsole.masterChat.sendProblem',
        'Problem sending to the master agent. {{detail}}',
        { detail: error instanceof Error ? error.message : String(error) }
      ).trim()
    })
    useTaskConsoleStore.getState().appendMessageLocal(notice)
  }
}
