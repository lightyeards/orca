import { useEffect, useRef } from 'react'
import { ListTree, Sparkles, Zap } from 'lucide-react'
import { MENU_SURFACE_CLASS } from '@/components/ui/menu-surface'
import { cn } from '@/lib/class-names'
import { useTranslate } from '@/i18n/use-translate'
import type { TaskConsoleAutocompleteItem } from '../../../../shared/task-console/task-console-mention-parser'
import type {
  TaskConsoleAgentProfile,
  TaskConsoleTask
} from '../../../../shared/task-console/task-console-types'
import { TaskConsoleAgentAvatar } from './TaskConsoleAgentAvatar'

export function TaskConsoleMentionMenu({
  items,
  tasks,
  profiles,
  listboxId,
  referenceOnly,
  selectedIndex,
  onSelect
}: {
  items: TaskConsoleAutocompleteItem[]
  tasks: TaskConsoleTask[]
  profiles: TaskConsoleAgentProfile[]
  listboxId: string
  referenceOnly: boolean
  selectedIndex: number
  onSelect: (mention: string) => void
}): React.JSX.Element {
  const t = useTranslate()
  const activeItemRef = useRef<HTMLButtonElement | null>(null)
  useEffect(() => {
    activeItemRef.current?.scrollIntoView({ block: 'nearest' })
  }, [selectedIndex, items.length])

  return (
    <div
      id={listboxId}
      role="listbox"
      aria-label={t('settings.taskConsole.composer.mentionOptions', 'Tasks and commands')}
      data-testid="task-console-autocomplete"
      className={cn(
        MENU_SURFACE_CLASS,
        'scrollbar-sleek absolute inset-x-0 bottom-full z-20 mb-1 max-h-56 overflow-x-hidden overflow-y-auto'
      )}
    >
      {items.map((item, index) => {
        const existingTask =
          item.kind === 'followup'
            ? tasks.find((task) => item.mention === `@${task.alias}`)
            : undefined
        const profile =
          item.kind === 'followup'
            ? profiles.find((entry) => entry.id === existingTask?.profileId)
            : item.kind === 'spawn'
              ? profiles.find((entry) => entry.handle === item.agent)
              : undefined
        const RouteIcon = item.agent === 'plan' ? ListTree : item.agent === 'auto' ? Zap : Sparkles
        return (
          <button
            key={item.mention}
            id={`${listboxId}-${index}`}
            ref={index === selectedIndex ? activeItemRef : undefined}
            role="option"
            aria-selected={index === selectedIndex}
            tabIndex={-1}
            type="button"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => onSelect(item.mention)}
            className={cn(
              'flex w-full items-center justify-between gap-2 rounded-sm px-2 py-1.5 text-left text-xs hover:bg-accent hover:text-accent-foreground',
              index === selectedIndex && 'bg-accent text-accent-foreground'
            )}
          >
            <span className="flex min-w-0 items-center gap-2 font-mono font-medium">
              {item.kind === 'route' ? (
                <RouteIcon aria-hidden className="size-4 shrink-0" />
              ) : (
                <TaskConsoleAgentAvatar avatar={profile?.avatar} className="size-5 shrink-0" />
              )}
              <span className="truncate">{item.label}</span>
            </span>
            <span className="truncate text-muted-foreground">
              {referenceOnly ? existingTask?.title : item.description}
            </span>
          </button>
        )
      })}
    </div>
  )
}
