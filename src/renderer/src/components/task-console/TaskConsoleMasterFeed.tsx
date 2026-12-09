import { useLayoutEffect, useRef } from 'react'
import { ArrowUpRight } from 'lucide-react'
import CommentMarkdown from '@/components/comment-markdown/CommentMarkdown'
import { useTranslate } from '@/i18n/use-translate'
import type {
  TaskConsoleAgentProfile,
  TaskConsoleGroup,
  TaskConsoleMessage,
  TaskConsoleTask
} from '../../../../shared/task-console/task-console-types'
import { TaskConsoleAgentAvatar } from './TaskConsoleAgentAvatar'
import { TaskConsoleMessageTime } from './TaskConsoleMessageTime'

export function TaskConsoleMasterFeed({
  group,
  tasks,
  profiles,
  messages,
  visible,
  working,
  onJump
}: {
  group: TaskConsoleGroup
  tasks: readonly TaskConsoleTask[]
  profiles: readonly TaskConsoleAgentProfile[]
  messages: readonly TaskConsoleMessage[]
  visible: boolean
  working: boolean
  onJump: (task: TaskConsoleTask) => void
}): React.JSX.Element {
  const t = useTranslate()
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const followLatest = useRef(true)

  useLayoutEffect(() => {
    const scroll = scrollRef.current
    if (visible && followLatest.current && scroll) {
      scroll.scrollTop = scroll.scrollHeight
    }
  }, [messages, visible, working])

  return (
    <div
      ref={scrollRef}
      onScroll={({ currentTarget }) => {
        followLatest.current =
          currentTarget.scrollHeight - currentTarget.scrollTop - currentTarget.clientHeight <= 32
      }}
      className="scrollbar-sleek flex-1 overflow-y-auto px-4 py-4"
    >
      {messages.length === 0 && !working ? (
        <div className="mx-auto mt-10 max-w-lg rounded-xl border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
          <p className="font-medium text-foreground">群聊式多 Agent 任务总控台已就绪</p>
          <p className="mt-2">
            • 输入 <code className="rounded bg-muted px-1">@claude 任务描述</code> 派发任务并新建{' '}
            <code className="rounded bg-muted px-1">claude0001</code> 标签页
          </p>
          <p className="mt-1">
            • 输入 <code className="rounded bg-muted px-1">@claude0001 补充要求</code>{' '}
            向已有任务追加引导（支持直接粘贴/拖拽图片）
          </p>
          <p className="mt-1">• 不带 @ 直接发送内容，将默认发给主控模型（{group.masterAgent}）</p>
        </div>
      ) : (
        <div className="mx-auto flex max-w-3xl flex-col gap-3">
          {messages.map((msg) => {
            const isUser = msg.senderKind === 'user'
            const linkedTask = msg.taskId ? tasks.find((t) => t.id === msg.taskId) : undefined
            const senderProfile =
              msg.senderKind === 'master'
                ? profiles.find((p) => p.handle === group.masterAgent)
                : msg.senderKind === 'agent'
                  ? profiles.find((p) => p.id === linkedTask?.profileId)
                  : undefined
            return (
              <div
                key={msg.id}
                className={`flex flex-col gap-1 ${isUser ? 'items-end' : 'items-start'}`}
              >
                <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-muted-foreground">
                  {senderProfile ? (
                    <TaskConsoleAgentAvatar avatar={senderProfile.avatar} className="size-4" />
                  ) : null}
                  <span>
                    {isUser
                      ? msg.targetAlias === 'master'
                        ? `你 → 主控 (${group.masterAgent})`
                        : `你 → @${msg.targetAlias ?? 'master'}`
                      : msg.senderAlias === 'master'
                        ? t('settings.taskConsole.masterChat.sender', 'Master')
                        : msg.senderAlias}
                  </span>
                  <TaskConsoleMessageTime timestamp={msg.createdAt} />
                  {linkedTask ? (
                    <button
                      type="button"
                      onClick={() => onJump(linkedTask)}
                      className="inline-flex items-center gap-0.5 text-primary hover:underline"
                    >
                      跳转 {linkedTask.alias}
                      <ArrowUpRight className="size-3" />
                    </button>
                  ) : null}
                </div>
                <div
                  className={`max-w-[85%] rounded-xl px-3.5 py-2.5 text-xs whitespace-pre-wrap ${
                    isUser
                      ? 'bg-primary text-primary-foreground'
                      : msg.senderKind === 'system'
                        ? 'border border-border bg-muted/60 text-muted-foreground'
                        : 'border border-border bg-card text-foreground'
                  }`}
                >
                  {msg.senderKind === 'master' ? (
                    <CommentMarkdown
                      content={msg.content}
                      variant="document"
                      unknownHtmlAsText
                      singleTildeStrikethrough={false}
                      className="overflow-x-auto wrap-anywhere whitespace-normal"
                    />
                  ) : (
                    msg.content
                  )}
                  {msg.attachments.length > 0 ? (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {msg.attachments.map((att) => (
                        <div
                          key={att.id}
                          className="overflow-hidden rounded-md border border-border/50 bg-background/20"
                        >
                          {att.previewDataUrl ? (
                            <img
                              src={att.previewDataUrl}
                              alt={att.fileName}
                              className="max-h-36 max-w-48 object-contain"
                            />
                          ) : (
                            <div className="px-2 py-1 text-[11px]">{att.fileName}</div>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>
              </div>
            )
          })}
          {working ? (
            <p role="status" className="text-xs text-muted-foreground">
              {t('settings.taskConsole.masterChat.working', 'Master agent is working…')}
            </p>
          ) : null}
        </div>
      )}
    </div>
  )
}
