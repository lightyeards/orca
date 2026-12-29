import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import {
  Archive,
  ArrowUpRight,
  GitBranch,
  LocateFixed,
  Network,
  Plus,
  ZoomIn,
  ZoomOut
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import type {
  TaskConsoleAgentProfile,
  TaskConsoleTask
} from '../../../../shared/task-console/task-console-types'
import { TaskConsoleAgentAvatar } from './TaskConsoleAgentAvatar'
import { TaskConsoleStatusBadge } from './TaskConsoleStatusBadge'
import { TaskConsoleTaskMetrics } from './TaskConsoleTaskMetrics'
import { TaskConsoleOverviewBranch } from './TaskConsoleOverviewBranch'
import type { TaskConsoleOverviewStats } from './task-console-overview-board'
import { computeWheelZoomState, type DiagramZoomState } from './task-console-rich-markdown-utils'
import './task-console-overview-map.css'

const branches = ['running', 'waiting_input', 'error', 'pending', 'completed', 'archived'] as const
const OVERVIEW_MIN_SCALE = 0.35
const OVERVIEW_MAX_SCALE = 2.5
const INITIAL_OVERVIEW_ZOOM: DiagramZoomState = { scale: 1, x: 0, y: 0 }
const INTERACTIVE_TARGET_SELECTOR =
  'button, a, input, textarea, select, summary, [role="button"], [contenteditable="true"]'

function hasInnerVerticalScroll(
  target: EventTarget | null,
  boundary: HTMLElement,
  deltaY: number
): boolean {
  let node: Element | null = target instanceof Element ? target : null
  while (node && node !== boundary) {
    const style = window.getComputedStyle(node)
    const overflowY = style.overflowY
    if (
      (overflowY === 'auto' || overflowY === 'scroll') &&
      node.scrollHeight > node.clientHeight + 2
    ) {
      if (deltaY < 0 && node.scrollTop > 0) {
        return true
      }
      if (deltaY > 0 && node.scrollTop + node.clientHeight < node.scrollHeight - 1) {
        return true
      }
    }
    node = node.parentElement
  }
  return false
}

export function TaskConsoleOverviewTasks({
  title,
  tasks,
  profiles,
  stats,
  visible,
  onOpenTask,
  onOpenMaster,
  children
}: {
  title: string
  tasks: readonly TaskConsoleTask[]
  profiles: readonly TaskConsoleAgentProfile[]
  stats: TaskConsoleOverviewStats
  visible: boolean
  onOpenTask: (task: TaskConsoleTask) => void
  onOpenMaster: () => void
  children?: ReactNode
}): React.JSX.Element {
  const t = useTranslate()
  const archived = t('settings.taskConsole.overview.archived', 'Archived')
  const viewportRef = useRef<HTMLElement | null>(null)
  const mapRef = useRef<HTMLDivElement | null>(null)
  const dragRef = useRef<{
    pointerId: number
    startX: number
    startY: number
    originX: number
    originY: number
  } | null>(null)
  const [zoom, setZoom] = useState<DiagramZoomState>(INITIAL_OVERVIEW_ZOOM)
  const [dragging, setDragging] = useState(false)

  // Non-passive wheel listener lets users zoom toward the cursor anywhere on the canvas.
  useEffect(() => {
    const viewport = viewportRef.current
    if (!viewport) {
      return
    }
    const handleWheel = (event: WheelEvent): void => {
      if (!event.deltaY) {
        return
      }
      if (
        !event.ctrlKey &&
        !event.metaKey &&
        hasInnerVerticalScroll(event.target, viewport, event.deltaY)
      ) {
        return
      }
      event.preventDefault()
      event.stopPropagation()
      const rect = viewport.getBoundingClientRect()
      setZoom((current) =>
        computeWheelZoomState(current, {
          deltaY: event.deltaY,
          pointerX: event.clientX - rect.left,
          pointerY: event.clientY - rect.top,
          minScale: OVERVIEW_MIN_SCALE,
          maxScale: OVERVIEW_MAX_SCALE
        })
      )
    }
    viewport.addEventListener('wheel', handleWheel, { passive: false })
    return () => {
      viewport.removeEventListener('wheel', handleWheel)
    }
  }, [])

  const stepZoom = useCallback((direction: 'in' | 'out'): void => {
    const viewport = viewportRef.current
    const pointerX = viewport ? viewport.clientWidth / 2 : 0
    const pointerY = viewport ? viewport.clientHeight / 2 : 0
    setZoom((current) =>
      computeWheelZoomState(current, {
        deltaY: direction === 'in' ? -140 : 140,
        pointerX,
        pointerY,
        minScale: OVERVIEW_MIN_SCALE,
        maxScale: OVERVIEW_MAX_SCALE
      })
    )
  }, [])

  const resetView = useCallback((): void => {
    setZoom(INITIAL_OVERVIEW_ZOOM)
  }, [])

  const fitToView = useCallback((): void => {
    const viewport = viewportRef.current
    const map = mapRef.current
    if (!viewport || !map) {
      setZoom(INITIAL_OVERVIEW_ZOOM)
      return
    }
    const vw = viewport.clientWidth
    const vh = viewport.clientHeight
    const mw = map.offsetWidth
    const mh = map.offsetHeight
    if (vw <= 0 || vh <= 0 || mw <= 0 || mh <= 0) {
      setZoom(INITIAL_OVERVIEW_ZOOM)
      return
    }
    const nextScale = Math.min(
      1.15,
      Math.max(OVERVIEW_MIN_SCALE, Math.min((vw - 48) / mw, (vh - 64) / mh))
    )
    const offsetX = Math.round((vw - mw * nextScale) / 2 - map.offsetLeft * nextScale)
    const offsetY = Math.round((vh - mh * nextScale) / 2 - map.offsetTop * nextScale)
    setZoom({ scale: nextScale, x: offsetX, y: offsetY })
  }, [])

  const handlePointerDown = (event: React.PointerEvent<HTMLElement>): void => {
    const isMiddleButton = event.button === 1
    if (event.button !== 0 && !isMiddleButton) {
      return
    }
    if (
      !isMiddleButton &&
      event.target instanceof Element &&
      event.target.closest(INTERACTIVE_TARGET_SELECTOR)
    ) {
      return
    }
    event.preventDefault()
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: zoom.x,
      originY: zoom.y
    }
    event.currentTarget.setPointerCapture(event.pointerId)
    setDragging(true)
  }

  const handlePointerMove = (event: React.PointerEvent<HTMLElement>): void => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) {
      return
    }
    setZoom((current) => ({
      ...current,
      x: drag.originX + (event.clientX - drag.startX),
      y: drag.originY + (event.clientY - drag.startY)
    }))
  }

  const endDrag = (event: React.PointerEvent<HTMLElement>): void => {
    if (dragRef.current?.pointerId !== event.pointerId) {
      return
    }
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    dragRef.current = null
    setDragging(false)
  }

  const zoomPercent = `${Math.round(zoom.scale * 100)}%`
  const gridStep = Math.max(10, Math.round(18 * zoom.scale))

  return (
    <section
      ref={viewportRef}
      data-overview-canvas=""
      data-testid="overview-canvas-viewport"
      data-zoom-scale={zoom.scale.toFixed(2)}
      data-pan-x={Math.round(zoom.x)}
      data-pan-y={Math.round(zoom.y)}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onDoubleClick={(event) => {
        if (event.target instanceof Element && event.target.closest(INTERACTIVE_TARGET_SELECTOR)) {
          return
        }
        fitToView()
      }}
      style={{
        backgroundPosition: `${Math.round(zoom.x)}px ${Math.round(zoom.y)}px`,
        backgroundSize: `${gridStep}px ${gridStep}px`
      }}
      className={cn(
        'relative min-h-0 flex-1 overflow-hidden select-none',
        dragging ? 'cursor-grabbing' : 'cursor-grab'
      )}
      aria-label={t('settings.taskConsole.overview.facts', 'Live task status')}
    >
      <div
        data-testid="overview-canvas-stage"
        style={{
          transform: `translate3d(${zoom.x}px, ${zoom.y}px, 0) scale(${zoom.scale})`,
          transformOrigin: '0 0'
        }}
        className="relative flex min-h-full min-w-full w-fit items-center justify-center will-change-transform"
      >
        <div ref={mapRef} data-overview-map="">
          <div
            data-overview-root=""
            className="space-y-3 rounded-2xl bg-primary p-4 text-primary-foreground shadow-md"
          >
            <h3 className="flex items-center gap-2 text-sm font-semibold">
              <Network className="size-4 shrink-0" />
              <span className="wrap-anywhere">{title}</span>
            </h3>
            {stats.active > 0 ? (
              <div className="space-y-2">
                <div className="flex justify-between text-xs">
                  <span>{t('settings.taskConsole.workspaceStatusCompleted', 'Completed')}</span>
                  <span className="tabular-nums">
                    {stats.counts.completed} / {stats.active}
                  </span>
                </div>
                <div className="h-1 overflow-hidden rounded-full bg-primary-foreground/25">
                  <div
                    className="h-full rounded-full bg-primary-foreground"
                    style={{ width: `${(100 * stats.counts.completed) / stats.active}%` }}
                  />
                </div>
              </div>
            ) : null}
          </div>
          <ul>
            {stats.total === 0 && (
              <li>
                <button
                  type="button"
                  onClick={onOpenMaster}
                  className="flex items-center gap-2 rounded-xl border border-dashed bg-card p-4 text-xs hover:bg-accent"
                >
                  <Plus className="size-4" />
                  {t(
                    'settings.taskConsole.overview.dispatch',
                    'Open master console to dispatch a task'
                  )}
                </button>
              </li>
            )}
            {branches.map((status) => {
              const group = tasks.filter(
                (task) => (task.archived ? 'archived' : task.status) === status
              )
              if (!group.length) {
                return null
              }
              return (
                <TaskConsoleOverviewBranch
                  key={status}
                  count={group.length}
                  defaultOpen={status !== 'archived' || stats.active === 0}
                  label={
                    status === 'archived' ? (
                      <>
                        <Archive className="size-4 text-muted-foreground" />
                        {archived}
                      </>
                    ) : (
                      <TaskConsoleStatusBadge status={status} />
                    )
                  }
                >
                  {group.map((task) => {
                    const profile = profiles.find((item) => item.id === task.profileId)
                    return (
                      <li key={task.id}>
                        <button
                          type="button"
                          onClick={() => onOpenTask(task)}
                          title={task.errorMessage || task.lastSummary || task.prompt}
                          className="group flex w-full min-w-0 flex-col gap-1.5 rounded-xl border bg-card px-4 py-3 text-left shadow-xs transition-colors hover:border-primary/40 hover:bg-accent"
                        >
                          <div className="flex w-full items-center gap-2">
                            <TaskConsoleAgentAvatar
                              avatar={profile?.avatar}
                              className="size-5 shrink-0"
                            />
                            <span className="line-clamp-2 flex-1 text-xs font-semibold wrap-anywhere">
                              {task.title}
                            </span>
                            {task.archived && <TaskConsoleStatusBadge status={task.status} />}
                            <ArrowUpRight className="size-3.5 shrink-0 text-muted-foreground group-hover:text-foreground" />
                          </div>
                          <div className="flex w-full items-center gap-2 text-[11px] text-muted-foreground">
                            <span className="truncate">
                              @{task.alias} · {task.model || task.agent}
                            </span>
                            {task.branchName && (
                              <span className="flex min-w-0 items-center gap-1">
                                <GitBranch className="size-3 shrink-0" />
                                <span className="truncate font-mono">{task.branchName}</span>
                              </span>
                            )}
                          </div>
                          {task.errorMessage && (
                            <span className="line-clamp-2 text-xs wrap-anywhere text-destructive">
                              {task.errorMessage}
                            </span>
                          )}
                          <TaskConsoleTaskMetrics task={task} visible={visible} />
                        </button>
                      </li>
                    )
                  })}
                </TaskConsoleOverviewBranch>
              )
            })}
            {children}
          </ul>
        </div>
      </div>

      <div className="pointer-events-none absolute bottom-4 left-4 z-10 hidden rounded-full border border-border/70 bg-background/85 px-2.5 py-1 text-[11px] text-muted-foreground backdrop-blur-xs sm:block">
        {t(
          'settings.taskConsole.overview.canvasHint',
          'Scroll to zoom · Drag canvas to pan · Double-click to fit'
        )}
      </div>

      <div
        data-testid="overview-zoom-controls"
        className="absolute right-4 bottom-4 z-20 flex items-center gap-0.5 rounded-full border border-border bg-background/95 px-1.5 py-1 shadow-sm backdrop-blur-xs"
      >
        <Button
          type="button"
          variant="ghost-muted"
          size="icon-xs"
          data-testid="overview-zoom-out"
          disabled={zoom.scale <= OVERVIEW_MIN_SCALE + 0.01}
          aria-label={t('settings.taskConsole.richMarkdown.zoomOut', 'Zoom out')}
          title={t('settings.taskConsole.richMarkdown.zoomOut', 'Zoom out')}
          onClick={() => stepZoom('out')}
        >
          <ZoomOut className="size-3.5" />
        </Button>
        <button
          type="button"
          data-testid="overview-zoom-readout"
          title={t('settings.taskConsole.richMarkdown.resetZoom', 'Reset zoom')}
          onClick={resetView}
          className="min-w-11 rounded-full px-1.5 py-0.5 text-center font-mono text-[11px] text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          {zoomPercent}
        </button>
        <Button
          type="button"
          variant="ghost-muted"
          size="icon-xs"
          data-testid="overview-zoom-in"
          disabled={zoom.scale >= OVERVIEW_MAX_SCALE - 0.01}
          aria-label={t('settings.taskConsole.richMarkdown.zoomIn', 'Zoom in')}
          title={t('settings.taskConsole.richMarkdown.zoomIn', 'Zoom in')}
          onClick={() => stepZoom('in')}
        >
          <ZoomIn className="size-3.5" />
        </Button>
        <span className="mx-0.5 h-3.5 w-px bg-border" aria-hidden="true" />
        <Button
          type="button"
          variant="ghost-muted"
          size="icon-xs"
          data-testid="overview-zoom-fit"
          aria-label={t('settings.taskConsole.overview.fitView', 'Fit map to view')}
          title={t('settings.taskConsole.overview.fitView', 'Fit map to view')}
          onClick={fitToView}
        >
          <LocateFixed className="size-3.5" />
        </Button>
      </div>
    </section>
  )
}
