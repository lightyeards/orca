import type { TaskConsoleAttachment } from '../../../../shared/task-console/task-console-types'

export function TaskConsoleMessageAttachments({
  attachments,
  className = 'mt-2'
}: {
  attachments: readonly TaskConsoleAttachment[]
  className?: string
}): React.JSX.Element | null {
  if (attachments.length === 0) {
    return null
  }
  return (
    <div className={`flex flex-wrap gap-2 ${className}`}>
      {attachments.map((attachment) => (
        <div
          key={attachment.id}
          title={attachment.fileName}
          className="size-20 shrink-0 overflow-hidden rounded-md border border-border bg-chat-canvas"
        >
          {attachment.previewDataUrl ? (
            <img
              src={attachment.previewDataUrl}
              alt={attachment.fileName}
              className="size-full object-cover"
            />
          ) : (
            <div className="flex size-full items-center justify-center px-1.5 text-center text-2xs text-chat-foreground-faint">
              <span className="truncate">{attachment.fileName}</span>
            </div>
          )}
        </div>
      ))}
    </div>
  )
}
