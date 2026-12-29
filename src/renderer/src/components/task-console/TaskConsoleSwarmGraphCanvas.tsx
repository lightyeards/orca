import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { LocateFixed, ZoomIn, ZoomOut } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import type { TaskConsoleTask } from '../../../../shared/task-console/task-console-types'
import { computeWheelZoomState, type DiagramZoomState } from './task-console-rich-markdown-utils'
import {
  buildSwarmArcsAtCursor,
  SWARM_CANVAS_HEIGHT,
  SWARM_CANVAS_WIDTH,
  type SwarmHexCell,
  type SwarmMemberStatus,
  type TaskConsoleSwarmModel
} from './task-console-swarm-graph'
import { TaskConsoleSwarmGraphSvg } from './TaskConsoleSwarmGraphSvg'
import { TaskConsoleSwarmNodeBadge } from './TaskConsoleSwarmNodeBadge'
import { TaskConsoleSwarmNodePopover } from './TaskConsoleSwarmNodePopover'
import { TaskConsoleSwarmTimelineBar } from './TaskConsoleSwarmTimelineBar'
import './task-console-swarm-graph.css'

const MIN_SCALE = 0.45
const MAX_SCALE = 2.2
const INITIAL_ZOOM: DiagramZoomState = { scale: 1, x: 0, y: 0 }

function statusSubtitle(
  cell: SwarmHexCell,
  t: ReturnType<typeof useTranslate>
): { text: string; toneClass: string } {
  if (cell.kind === 'coordinator') {
    return {
      text: t('settings.taskConsole.swarm.completedFraction', 'Done {{done}} / {{total}}', {
        done: cell.completedCount,
        total: cell.totalCount
      }),
      toneClass: 'text-muted-foreground'
    }
  }
  if (cell.kind === 'verifier') {
    return {
      text: t('settings.taskConsole.swarm.verifiedCount', 'Verified {{count}}', {
        count: cell.completedCount
      }),
      toneClass: 'text-status-success'
    }
  }
  const map: Record<SwarmMemberStatus, string> = {
    coord: 'text-muted-foreground',
    running: 'text-callout-note font-medium',
    completed: 'text-status-success',
    waiting: 'text-status-warning-text font-medium',
    error: 'text-destructive font-medium',
    queued: 'text-muted-foreground',
    verifier: 'text-status-success'
  }
  return { text: `${cell.completedCount} / ${cell.totalCount}`, toneClass: map[cell.status] }
}

function arcPillClass(tone: 'active' | 'done' | 'waiting'): string {
  if (tone === 'active') {
    return 'tc-swarm-pill-active'
  }
  if (tone === 'done') {
    return 'tc-swarm-pill-done'
  }
  return 'tc-swarm-pill-waiting'
}

export function TaskConsoleSwarmGraphCanvas({
  model,
  visible,
  actionableAliases,
  onOpenTask,
  onOpenMaster,
  onHandleConfirm
}: {
  model: TaskConsoleSwarmModel
  visible: boolean
  actionableAliases: ReadonlySet<string>
  onOpenTask: (task: TaskConsoleTask) => void
  onOpenMaster: () => void
  onHandleConfirm: (alias: string) => void
}): React.JSX.Element {
  const t = useTranslate()
  const [graphMode, setGraphMode] = useState<'honeycomb' | 'mentions'>('honeycomb')
  const [cursorIndex, setCursorIndex] = useState<number | null>(null)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState<1 | 2>(1)
  const [selectedCellId, setSelectedCellId] = useState<string | null>(null)
  const [zoom, setZoom] = useState<DiagramZoomState>(INITIAL_ZOOM)
  const [dragging, setDragging] = useState(false)

  const viewportRef = useRef<HTMLDivElement | null>(null)
  const dragRef = useRef<{
    pointerId: number
    startX: number
    startY: number
    originX: number
    originY: number
  } | null>(null)

  const eventCount = model.events.length
  const effectiveCursor =
    cursorIndex === null
      ? Math.max(0, eventCount - 1)
      : Math.min(cursorIndex, Math.max(0, eventCount - 1))
  const isLive = cursorIndex === null || cursorIndex >= eventCount - 1

  useEffect(() => {
    if (!playing || eventCount <= 1) {
      return
    }
    const timer = window.setTimeout(
      () => {
        if (effectiveCursor >= eventCount - 1) {
          setPlaying(false)
          setCursorIndex(null)
        } else {
          setCursorIndex(effectiveCursor + 1)
        }
      },
      speed === 2 ? 700 : 1400
    )
    return () => window.clearTimeout(timer)
  }, [effectiveCursor, eventCount, playing, speed])

  useEffect(() => {
    const viewport = viewportRef.current
    if (!viewport) {
      return
    }
    const handleWheel = (event: WheelEvent): void => {
      if (!event.deltaY) {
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
          minScale: MIN_SCALE,
          maxScale: MAX_SCALE
        })
      )
    }
    viewport.addEventListener('wheel', handleWheel, { passive: false })
    return () => viewport.removeEventListener('wheel', handleWheel)
  }, [])

  const fitCanvas = useCallback((): void => {
    const viewport = viewportRef.current
    if (!viewport) {
      return
    }
    const vw = viewport.clientWidth
    const vh = viewport.clientHeight
    if (vw <= 0 || vh <= 0) {
      return
    }
    const scale = Math.min(
      1,
      Math.max(MIN_SCALE, Math.min((vw - 32) / SWARM_CANVAS_WIDTH, (vh - 24) / SWARM_CANVAS_HEIGHT))
    )
    setZoom({
      scale,
      x: Math.round((vw - SWARM_CANVAS_WIDTH * scale) / 2),
      y: Math.round((vh - SWARM_CANVAS_HEIGHT * scale) / 2)
    })
  }, [])

  useEffect(() => {
    if (!visible) {
      return
    }
    const raf = window.requestAnimationFrame(() => fitCanvas())
    const viewport = viewportRef.current
    if (!viewport || typeof ResizeObserver === 'undefined') {
      return () => window.cancelAnimationFrame(raf)
    }
    const observer = new ResizeObserver(() => fitCanvas())
    observer.observe(viewport)
    return () => {
      window.cancelAnimationFrame(raf)
      observer.disconnect()
    }
  }, [fitCanvas, model.cells.length, visible])

  const { visibleEvents, arcs } = useMemo(
    () => buildSwarmArcsAtCursor(model, isLive ? null : effectiveCursor),
    [effectiveCursor, isLive, model]
  )

  const activeEvent = visibleEvents.at(-1) ?? null
  const selectedCell = selectedCellId
    ? (model.cells.find((cell) => cell.id === selectedCellId) ?? null)
    : null
  const selectedCellEvents = useMemo(() => {
    if (!selectedCell) {
      return []
    }
    return model.events
      .filter((ev) => ev.fromCellId === selectedCell.id || ev.toCellId === selectedCell.id)
      .slice(-3)
      .toReversed()
  }, [model.events, selectedCell])

  const stepZoom = (direction: 'in' | 'out'): void => {
    const viewport = viewportRef.current
    setZoom((current) =>
      computeWheelZoomState(current, {
        deltaY: direction === 'in' ? -140 : 140,
        pointerX: viewport ? viewport.clientWidth / 2 : 0,
        pointerY: viewport ? viewport.clientHeight / 2 : 0,
        minScale: MIN_SCALE,
        maxScale: MAX_SCALE
      })
    )
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background">
      <TaskConsoleSwarmTimelineBar
        eventCount={eventCount}
        spanMs={model.spanMs}
        effectiveCursor={effectiveCursor}
        isLive={isLive}
        playing={playing}
        speed={speed}
        graphMode={graphMode}
        activeEvent={activeEvent}
        onJumpStart={() => {
          setPlaying(false)
          setCursorIndex(0)
        }}
        onPrev={() => {
          setPlaying(false)
          setCursorIndex(Math.max(0, effectiveCursor - 1))
        }}
        onTogglePlay={() => {
          if (playing) {
            setPlaying(false)
          } else {
            if (isLive) {
              setCursorIndex(0)
            }
            setPlaying(true)
          }
        }}
        onNext={() => {
          setPlaying(false)
          const next = effectiveCursor + 1
          setCursorIndex(next >= eventCount - 1 ? null : next)
        }}
        onScrub={(val) => {
          setPlaying(false)
          setCursorIndex(val >= eventCount - 1 ? null : val)
        }}
        onLive={() => {
          setPlaying(false)
          setCursorIndex(null)
        }}
        onGraphModeChange={setGraphMode}
        onToggleSpeed={() => setSpeed((prev) => (prev === 1 ? 2 : 1))}
      />

      <div
        ref={viewportRef}
        data-testid="swarm-graph-viewport"
        data-zoom-scale={zoom.scale.toFixed(2)}
        onPointerDown={(event) => {
          if (event.button !== 0 && event.button !== 1) {
            return
          }
          if (
            event.button === 0 &&
            event.target instanceof Element &&
            event.target.closest('button, [data-swarm-interactive="true"]')
          ) {
            return
          }
          event.preventDefault()
          setSelectedCellId(null)
          dragRef.current = {
            pointerId: event.pointerId,
            startX: event.clientX,
            startY: event.clientY,
            originX: zoom.x,
            originY: zoom.y
          }
          event.currentTarget.setPointerCapture(event.pointerId)
          setDragging(true)
        }}
        onPointerMove={(event) => {
          const drag = dragRef.current
          if (!drag || drag.pointerId !== event.pointerId) {
            return
          }
          setZoom((current) => ({
            ...current,
            x: drag.originX + (event.clientX - drag.startX),
            y: drag.originY + (event.clientY - drag.startY)
          }))
        }}
        onPointerUp={(event) => {
          if (dragRef.current?.pointerId !== event.pointerId) {
            return
          }
          if (event.currentTarget.hasPointerCapture(event.pointerId)) {
            event.currentTarget.releasePointerCapture(event.pointerId)
          }
          dragRef.current = null
          setDragging(false)
        }}
        onDoubleClick={(event) => {
          if (
            event.target instanceof Element &&
            event.target.closest('button, [data-swarm-interactive="true"]')
          ) {
            return
          }
          fitCanvas()
        }}
        className={cn(
          'relative min-h-0 flex-1 overflow-hidden select-none',
          dragging ? 'cursor-grabbing' : 'cursor-grab'
        )}
      >
        <div
          style={{
            width: SWARM_CANVAS_WIDTH,
            height: SWARM_CANVAS_HEIGHT,
            transform: `translate3d(${zoom.x}px, ${zoom.y}px, 0) scale(${zoom.scale})`,
            transformOrigin: '0 0'
          }}
          className="relative will-change-transform"
        >
          <TaskConsoleSwarmGraphSvg
            cells={model.cells}
            arcs={arcs}
            graphMode={graphMode}
            selectedCellId={selectedCellId}
          />

          {model.cells.map((cell) => {
            const sub = statusSubtitle(cell, t)
            const single = cell.members.length === 1
            return (
              <button
                key={cell.id}
                type="button"
                data-testid={`swarm-cell-${cell.id}`}
                data-swarm-interactive="true"
                onClick={() => setSelectedCellId((prev) => (prev === cell.id ? null : cell.id))}
                style={{ left: cell.x, top: cell.y }}
                className="absolute flex w-44 -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center gap-1 rounded-xl px-2 py-2 text-center focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                {cell.kind !== 'coordinator' ? (
                  <>
                    <span className="line-clamp-2 text-xs leading-tight font-semibold text-foreground">
                      {cell.title}
                    </span>
                    <span className={cn('text-[11px] tabular-nums', sub.toneClass)}>
                      {sub.text}
                    </span>
                  </>
                ) : null}

                <div className="mt-0.5 flex flex-wrap items-center justify-center gap-2">
                  {cell.members.slice(0, 3).map((member) => (
                    <div key={member.id} className="flex flex-col items-center gap-0.5">
                      <TaskConsoleSwarmNodeBadge
                        avatar={member.avatar}
                        status={member.status}
                        size={cell.kind === 'coordinator' ? 'lg' : single ? 'md' : 'sm'}
                      />
                      <span className="max-w-24 truncate font-mono text-[10px] text-muted-foreground">
                        {member.alias === 'verifier' ? 'verifier' : `@${member.alias}`}
                      </span>
                    </div>
                  ))}
                </div>

                {cell.kind === 'coordinator' ? (
                  <>
                    <span className="mt-0.5 text-xs font-semibold text-foreground">
                      {t('settings.taskConsole.swarm.coordinator', 'Coordinator')}
                    </span>
                    <span className="text-[11px] text-muted-foreground tabular-nums">
                      {sub.text}
                    </span>
                  </>
                ) : null}
              </button>
            )
          })}

          {arcs.map((arc) => (
            <span
              key={`pill:${arc.id}`}
              style={{ left: arc.labelX, top: arc.labelY }}
              className={cn(
                'pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full border px-2 py-0.5 text-[10.5px] font-medium whitespace-nowrap shadow-xs',
                arcPillClass(arc.tone)
              )}
            >
              {arc.label}
            </span>
          ))}
        </div>

        {model.totalTasks === 0 ? (
          <div className="pointer-events-none absolute inset-x-0 bottom-14 flex justify-center px-4">
            <span className="rounded-full border border-border bg-background/90 px-3 py-1 text-xs text-muted-foreground shadow-xs">
              {t(
                'settings.taskConsole.swarm.emptyGraphHint',
                'Dispatch tasks or run @plan in Master Console to see live collaboration arcs here.'
              )}
            </span>
          </div>
        ) : null}

        {selectedCell ? (
          <TaskConsoleSwarmNodePopover
            cell={selectedCell}
            recentEvents={selectedCellEvents}
            dockSide={selectedCell.x > SWARM_CANVAS_WIDTH / 2 ? 'left' : 'right'}
            actionableAliases={actionableAliases}
            onClose={() => setSelectedCellId(null)}
            onOpenTask={onOpenTask}
            onOpenMaster={onOpenMaster}
            onHandleConfirm={onHandleConfirm}
          />
        ) : null}

        <div className="absolute right-4 bottom-3 z-20 flex items-center gap-0.5 rounded-full border border-border bg-background/95 px-1.5 py-1 shadow-sm backdrop-blur-xs">
          <Button
            type="button"
            variant="ghost-muted"
            size="icon-xs"
            aria-label={t('settings.taskConsole.richMarkdown.zoomOut', 'Zoom out')}
            onClick={() => stepZoom('out')}
          >
            <ZoomOut className="size-3.5" />
          </Button>
          <button
            type="button"
            onClick={fitCanvas}
            className="min-w-10 rounded-full px-1 py-0.5 text-center font-mono text-[11px] text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            {Math.round(zoom.scale * 100)}%
          </button>
          <Button
            type="button"
            variant="ghost-muted"
            size="icon-xs"
            aria-label={t('settings.taskConsole.richMarkdown.zoomIn', 'Zoom in')}
            onClick={() => stepZoom('in')}
          >
            <ZoomIn className="size-3.5" />
          </Button>
          <span className="mx-0.5 h-3.5 w-px bg-border" aria-hidden="true" />
          <Button
            type="button"
            variant="ghost-muted"
            size="icon-xs"
            aria-label={t('settings.taskConsole.overview.fitView', 'Fit map to view')}
            onClick={fitCanvas}
          >
            <LocateFixed className="size-3.5" />
          </Button>
        </div>
      </div>

      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-border/60 px-6 py-2 text-[11px] text-muted-foreground">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-4 bg-status-success" />
            {t('settings.taskConsole.swarm.legendDone', 'Completed / verified')}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-4 border-t-2 border-dashed border-callout-note" />
            {t('settings.taskConsole.swarm.legendActive', 'Active call / mailbox')}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-4 border-t-2 border-dashed border-status-warning" />
            {t('settings.taskConsole.swarm.legendWaiting', 'Waiting / needs decision')}
          </span>
        </div>
        <span>
          {t(
            'settings.taskConsole.swarm.legendHint',
            'Click any node for details · Scroll to zoom · Drag to pan'
          )}
        </span>
      </div>
    </div>
  )
}
