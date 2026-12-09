import type { TaskConsoleAttachment } from '../../../../shared/task-console/task-console-types'

export function TaskConsoleMessageAttachments({
  attachments
}: {
  attachments: readonly TaskConsoleAttachment[]
}): React.JSX.Element | null {
  if (attachments.length === 0) {
    return null
  }
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {attachments.map((attachment) => (
        <div
          key={attachment.id}
          className="overflow-hidden rounded-md border border-border/50 bg-background/20"
        >
          {attachment.previewDataUrl ? (
            <img
              src={attachment.previewDataUrl}
              alt={attachment.fileName}
              className="max-h-36 max-w-48 object-contain"
            />
          ) : (
            <div className="px-2 py-1 text-xs">{attachment.fileName}</div>
          )}
        </div>
      ))}
    </div>
  )
}
