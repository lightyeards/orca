import { useState, type ReactNode } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'

export function TaskConsoleOverviewBranch({
  label,
  count,
  defaultOpen = true,
  children
}: {
  label: ReactNode
  count?: number
  defaultOpen?: boolean
  children: ReactNode
}): React.JSX.Element {
  const [expanded, setExpanded] = useState<boolean>()
  const open = expanded ?? defaultOpen
  const Chevron = open ? ChevronDown : ChevronRight
  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setExpanded(!open)}
        data-overview-fork=""
        className="flex items-center gap-2 rounded-xl border bg-card px-3 py-3 text-left text-xs font-medium shadow-xs transition-colors hover:border-primary/40 hover:bg-accent"
      >
        {label}
        <span className="ml-auto tabular-nums text-muted-foreground">{count}</span>
        <Chevron className="size-3.5 shrink-0 text-muted-foreground" />
      </button>
      {open && <ul>{children}</ul>}
    </li>
  )
}
