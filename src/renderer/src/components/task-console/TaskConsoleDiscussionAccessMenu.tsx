import { useEffect, useState } from 'react'
import {
  ChevronDown,
  Clock,
  FilePlus2,
  ImagePlus,
  LoaderCircle,
  Plus,
  Shield,
  Sparkles,
  X
} from 'lucide-react'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { agentChatPermissionModes } from '../../../../shared/agent-launch/permissions/agent-chat-permission-support'
import type {
  TaskConsoleAgentProfile,
  TaskConsoleAttachment,
  TaskConsolePendingPrompt
} from '../../../../shared/task-console/task-console-types'
import { discussionOperationId, type DiscussionTopic } from './task-console-discussion-state'
import {
  DEFAULT_DISCUSSION_ACCESS_MODE,
  type DiscussionAccessMode
} from './task-console-discussion-runtime'
import { FLAGSHIP_MAX_FILE_SIZE } from './task-console-flagship'
import {
  formatTaskConsoleDiscussionElapsed,
  resolveTaskConsoleDiscussionRunPhase
} from './task-console-discussion-run-status'

function imageData(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}

export async function readDiscussionMaterials(
  groupId: string,
  files: readonly File[],
  images: boolean,
  t: Translate
): Promise<Pick<DiscussionTopic, 'attachments' | 'references'>> {
  const attachments: TaskConsoleAttachment[] = []
  const references: DiscussionTopic['references'] = []
  for (const file of files) {
    if (images) {
      if (!file.type.startsWith('image/') || file.size > 8 * 1024 * 1024) {
        throw new Error(
          t('settings.taskConsole.discussionImageLimit', 'Select images up to 8 MiB each.')
        )
      }
      const { previewDataUrl: _preview, ...reference } =
        await window.api.taskConsole.saveAttachment({
          groupId,
          fileName: file.name,
          mimeType: file.type,
          base64Data: await imageData(file)
        })
      attachments.push(reference)
      continue
    }
    if (file.size > FLAGSHIP_MAX_FILE_SIZE) {
      throw new Error(
        t(
          'settings.taskConsole.flagshipFileSize',
          '{{name}} exceeds 16 KB. Paste the relevant excerpt into Test evidence.',
          { name: file.name }
        )
      )
    }
    const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
    if (text.includes('\0')) {
      throw new Error(
        t('settings.taskConsole.flagshipNotText', '{{name}} cannot be previewed as text.', {
          name: file.name
        })
      )
    }
    references.push({
      id: discussionOperationId(),
      label: file.name,
      text: `${file.name}\n\n${text}`
    })
  }
  return { attachments, references }
}

export function TaskConsoleDiscussionMaterialChips({
  attachments,
  references,
  disabled,
  onRemoveAttachment,
  onRemoveReference
}: {
  attachments: readonly TaskConsoleAttachment[]
  references: readonly DiscussionTopic['references'][number][]
  disabled: boolean
  onRemoveAttachment: (id: string) => void
  onRemoveReference: (id: string) => void
}): React.JSX.Element | null {
  const t = useTranslate()
  if (attachments.length === 0 && references.length === 0) {
    return null
  }
  return (
    <div className="mb-2 flex flex-wrap gap-1.5">
      {attachments.map(({ id, fileName }) => (
        <span
          key={id}
          className="inline-flex max-w-52 items-center gap-1 rounded-full border border-border bg-muted/60 px-2.5 py-0.5 text-[11px] text-foreground"
        >
          <ImagePlus className="size-3 shrink-0 text-muted-foreground" />
          <span className="truncate">{fileName}</span>
          <button
            type="button"
            disabled={disabled}
            aria-label={t('settings.taskConsole.flagshipRemoveImage', 'Remove {{name}}', {
              name: fileName
            })}
            className="rounded-full p-0.5 text-muted-foreground hover:text-foreground"
            onClick={() => onRemoveAttachment(id)}
          >
            <X className="size-3" />
          </button>
        </span>
      ))}
      {references.map(({ id, label }) => (
        <span
          key={id}
          className="inline-flex max-w-52 items-center gap-1 rounded-full border border-border bg-muted/60 px-2.5 py-0.5 text-[11px] text-foreground"
        >
          <FilePlus2 className="size-3 shrink-0 text-muted-foreground" />
          <span className="truncate">{label}</span>
          <button
            type="button"
            disabled={disabled}
            aria-label={t('settings.taskConsole.discussionRemoveReference', 'Remove reference')}
            className="rounded-full p-0.5 text-muted-foreground hover:text-foreground"
            onClick={() => onRemoveReference(id)}
          >
            <X className="size-3" />
          </button>
        </span>
      ))}
    </div>
  )
}

export function TaskConsoleDiscussionStatusBanner({
  busyDistill,
  activeRun,
  waitingPrompt,
  onStop
}: {
  busyDistill: boolean
  activeRun: {
    sessionId: string
    turnId?: string
    modelLabel: string
    startedAt?: number
    activityText?: string | null
  } | null
  waitingPrompt?: TaskConsolePendingPrompt | null
  onStop: () => void
}): React.JSX.Element | null {
  const t = useTranslate()
  const [now, setNow] = useState(() => Date.now())
  const timerSessionId = activeRun?.sessionId
  const timerStartedAt = activeRun?.startedAt
  useEffect(() => {
    if (!timerSessionId) {
      return undefined
    }
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [timerSessionId, timerStartedAt])

  const phase = resolveTaskConsoleDiscussionRunPhase({
    busyDistill,
    active: Boolean(activeRun),
    waitingPrompt,
    activityText: activeRun?.activityText
  })
  if (!phase) {
    return null
  }
  const waiting = phase.kind === 'waiting-approval' || phase.kind === 'waiting-answer'
  const modelPrefix = activeRun?.modelLabel ? `${activeRun.modelLabel} · ` : ''
  const label =
    phase.kind === 'preparing-context'
      ? t('settings.taskConsole.discussionPreparingContext', 'Preparing context…')
      : phase.kind === 'waiting-approval'
        ? `${modelPrefix}${t(
            'auto.components.NativeChatResumeOnRestartModal.activityApproval',
            'Waiting for your approval: {{value0}}',
            { value0: phase.title }
          )}`
        : phase.kind === 'waiting-answer'
          ? `${modelPrefix}${t(
              'auto.components.NativeChatResumeOnRestartModal.activityQuestion',
              'Waiting for your answer: {{value0}}',
              { value0: phase.title }
            )}`
          : phase.kind === 'activity'
            ? `${modelPrefix}${phase.text}`
            : t('settings.taskConsole.discussionRespondingModel', '{{model}} is responding…', {
                model: activeRun?.modelLabel ?? ''
              })
  const elapsed = formatTaskConsoleDiscussionElapsed(now, activeRun?.startedAt)
  return (
    <div
      role="status"
      className="mx-auto flex w-full max-w-2xl items-center gap-3 rounded-full border border-border/80 bg-card px-3.5 py-1.5 text-xs shadow-xs"
    >
      {waiting ? (
        <Shield className="size-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
      ) : (
        <LoaderCircle className="size-3.5 shrink-0 animate-spin text-status-success" />
      )}
      <span
        className={
          waiting
            ? 'min-w-0 flex-1 truncate font-medium text-amber-600 dark:text-amber-400'
            : 'min-w-0 flex-1 truncate font-medium text-foreground'
        }
      >
        {label}
      </span>
      {elapsed ? (
        <span className="flex shrink-0 items-center gap-1 tabular-nums text-muted-foreground">
          <Clock className="size-3" />
          {elapsed}
        </span>
      ) : null}
      {activeRun ? (
        <button
          type="button"
          className="shrink-0 text-[11px] font-medium text-muted-foreground hover:text-foreground"
          onClick={onStop}
        >
          {t('settings.taskConsole.discussionStop', 'Stop generating')}
        </button>
      ) : null}
    </div>
  )
}

export function TaskConsoleDiscussionLeftTools({
  activeProfile,
  accessMode,
  disabled,
  pending,
  hasSelection,
  onAttachImage,
  onAttachFile,
  onInsertDistill,
  onAccessModeChange
}: {
  activeProfile: TaskConsoleAgentProfile | null
  accessMode?: DiscussionAccessMode
  disabled: boolean
  pending: boolean
  hasSelection: boolean
  onAttachImage: () => void
  onAttachFile: () => void
  onInsertDistill: () => void
  onAccessModeChange: (mode: DiscussionAccessMode) => void
}): React.JSX.Element {
  const t = useTranslate()
  const supportedModes = activeProfile
    ? (agentChatPermissionModes(activeProfile.baseAgent)?.modes ?? ['ask'])
    : ['ask']
  const currentMode: DiscussionAccessMode = accessMode ?? DEFAULT_DISCUSSION_ACCESS_MODE

  const labels: Record<DiscussionAccessMode, string> = {
    'look-around': t('settings.taskConsole.discussionAccessReadOnly', 'Read project'),
    'reply-only': t('settings.taskConsole.discussionAccessReplyOnly', 'Reply only'),
    ask: t('settings.taskConsole.discussionAccessAsk', 'Ask approval'),
    'full-access': t('settings.taskConsole.discussionAccessFull', 'Full access')
  }

  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            disabled={disabled}
            aria-label={t('settings.taskConsole.discussionAddMenu', 'Add attachment or command')}
            className="flex size-8 shrink-0 items-center justify-center rounded-full border border-border/80 bg-muted/40 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-50"
          >
            <Plus className="size-4" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent side="top" align="start" className="w-52">
          <DropdownMenuItem onSelect={onAttachImage}>
            <ImagePlus className="size-4" />
            {t('settings.taskConsole.discussionAttachImage', 'Attach image')}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={onAttachFile}>
            <FilePlus2 className="size-4" />
            {t('settings.taskConsole.discussionAttachFile', 'Attach text or code file')}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem disabled={pending} onSelect={onInsertDistill}>
            <Sparkles className="size-4" />
            {t('settings.taskConsole.distillCommand', 'Prepare context (@distill)')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            data-testid="discussion-permission-trigger"
            disabled={disabled || pending || !hasSelection}
            className="flex items-center gap-1 rounded-full px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-50"
          >
            <Shield className="size-3.5 shrink-0" />
            <span className="truncate">{labels[currentMode]}</span>
            <ChevronDown className="size-3 shrink-0" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent side="top" align="start" className="w-60">
          <DropdownMenuRadioGroup
            value={currentMode}
            onValueChange={(value) => onAccessModeChange(value as DiscussionAccessMode)}
          >
            <DropdownMenuRadioItem value="look-around">
              <div className="flex flex-col">
                <span>{labels['look-around']}</span>
                <span className="text-[11px] text-muted-foreground">
                  {t(
                    'settings.taskConsole.discussionAccessReadOnlyDesc',
                    'Can read project files and git status without editing'
                  )}
                </span>
              </div>
            </DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="reply-only">
              <div className="flex flex-col">
                <span>{labels['reply-only']}</span>
                <span className="text-[11px] text-muted-foreground">
                  {t(
                    'settings.taskConsole.discussionAccessReplyOnlyDesc',
                    'Pure Q&A without tool calls'
                  )}
                </span>
              </div>
            </DropdownMenuRadioItem>
            {supportedModes.includes('ask') ? (
              <DropdownMenuRadioItem value="ask">
                <div className="flex flex-col">
                  <span>{labels.ask}</span>
                  <span className="text-[11px] text-muted-foreground">
                    {t(
                      'settings.taskConsole.discussionAccessAskDesc',
                      'Ask before modifying files or running commands'
                    )}
                  </span>
                </div>
              </DropdownMenuRadioItem>
            ) : null}
            {supportedModes.includes('full-access') ? (
              <DropdownMenuRadioItem value="full-access">
                <div className="flex flex-col">
                  <span>{labels['full-access']}</span>
                  <span className="text-[11px] text-muted-foreground">
                    {t(
                      'settings.taskConsole.discussionAccessFullDesc',
                      'Full tool access in the current directory'
                    )}
                  </span>
                </div>
              </DropdownMenuRadioItem>
            ) : null}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}
