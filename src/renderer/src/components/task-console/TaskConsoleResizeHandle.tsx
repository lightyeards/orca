import { useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/class-names'

export const TASK_CONSOLE_SIDEBAR_BOUNDS = {
  defaultWidth: 224,
  minWidth: 196,
  maxWidth: 360
} as const

export const TASK_CONSOLE_TASK_LIST_BOUNDS = {
  defaultWidth: 256,
  minWidth: 200,
  maxWidth: 460
} as const

export function clampTaskConsolePanelWidth(
  value: number,
  minWidth: number,
  maxWidth: number
): number {
  if (!Number.isFinite(value)) {
    return minWidth
  }
  return Math.round(Math.min(maxWidth, Math.max(minWidth, value)))
}

export function readStoredPanelWidth(
  key: string,
  defaultWidth: number,
  minWidth: number,
  maxWidth: number
): number {
  try {
    const raw = window.localStorage.getItem(key)
    if (!raw) {
      return defaultWidth
    }
    const parsed = Number(raw)
    return Number.isFinite(parsed)
      ? clampTaskConsolePanelWidth(parsed, minWidth, maxWidth)
      : defaultWidth
  } catch {
    return defaultWidth
  }
}

export function writeStoredPanelWidth(key: string, width: number): void {
  try {
    window.localStorage.setItem(key, String(Math.round(width)))
  } catch {
    // ignore storage errors in restricted contexts
  }
}

export function TaskConsoleResizeHandle({
  width,
  minWidth,
  maxWidth,
  minSiblingWidth,
  ariaLabel,
  title,
  dataTestId,
  onChange,
  onReset
}: {
  width: number
  minWidth: number
  maxWidth: number
  minSiblingWidth?: number
  ariaLabel: string
  title: string
  dataTestId: string
  onChange: (nextWidth: number) => void
  onReset: () => void
}): React.JSX.Element {
  const [resizing, setResizing] = useState(false)
  const handleRef = useRef<HTMLDivElement | null>(null)
  const cleanupRef = useRef<(() => void) | null>(null)

  useEffect(
    () => () => {
      cleanupRef.current?.()
    },
    []
  )

  const resolveEffectiveMax = (): number => {
    if (!minSiblingWidth) {
      return maxWidth
    }
    const containerWidth = handleRef.current?.parentElement?.parentElement?.clientWidth ?? 0
    if (containerWidth <= 0) {
      return maxWidth
    }
    return Math.max(minWidth, Math.min(maxWidth, containerWidth - minSiblingWidth))
  }

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0) {
      return
    }
    event.preventDefault()
    cleanupRef.current?.()
    const startX = event.clientX
    const startWidth = width
    const effectiveMax = resolveEffectiveMax()
    const prevCursor = document.body.style.cursor
    const prevUserSelect = document.body.style.userSelect
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'
    setResizing(true)

    const onMove = (moveEvent: PointerEvent): void => {
      const next = clampTaskConsolePanelWidth(
        startWidth + (moveEvent.clientX - startX),
        minWidth,
        effectiveMax
      )
      onChange(next)
    }

    const stop = (): void => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', stop)
      window.removeEventListener('pointercancel', stop)
      document.body.style.cursor = prevCursor
      document.body.style.userSelect = prevUserSelect
      cleanupRef.current = null
      setResizing(false)
    }

    cleanupRef.current = stop
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', stop)
    window.addEventListener('pointercancel', stop)
  }

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>): void => {
    const effectiveMax = resolveEffectiveMax()
    if (event.key === 'ArrowLeft') {
      event.preventDefault()
      onChange(clampTaskConsolePanelWidth(width - 16, minWidth, effectiveMax))
    } else if (event.key === 'ArrowRight') {
      event.preventDefault()
      onChange(clampTaskConsolePanelWidth(width + 16, minWidth, effectiveMax))
    } else if (event.key === 'Home') {
      event.preventDefault()
      onChange(minWidth)
    } else if (event.key === 'End') {
      event.preventDefault()
      onChange(effectiveMax)
    } else if (event.key === 'Enter' || event.key === '0') {
      event.preventDefault()
      onReset()
    }
  }

  return (
    <div
      ref={handleRef}
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label={ariaLabel}
      aria-valuemin={minWidth}
      aria-valuemax={maxWidth}
      aria-valuenow={Math.round(width)}
      title={title}
      data-testid={dataTestId}
      onPointerDown={handlePointerDown}
      onDoubleClick={onReset}
      onKeyDown={handleKeyDown}
      className={cn(
        'group absolute top-0 -right-1.5 z-20 flex h-full w-3 cursor-col-resize touch-none select-none items-center justify-center focus-visible:outline-none',
        resizing && 'bg-primary/10'
      )}
    >
      <div
        className={cn(
          'h-full w-0.5 bg-transparent transition-colors group-hover:bg-primary/50 group-focus-visible:bg-primary',
          resizing && 'bg-primary'
        )}
      />
      <div
        aria-hidden="true"
        className={cn(
          'pointer-events-none absolute top-1/2 h-8 w-1 -translate-y-1/2 rounded-full bg-primary/70 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100',
          resizing && 'bg-primary opacity-100'
        )}
      />
    </div>
  )
}
