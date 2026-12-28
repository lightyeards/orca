import React, { useEffect, useRef, useState } from 'react'
import {
  Check,
  Code2,
  Copy,
  GitFork,
  Maximize2,
  Network,
  RotateCcw,
  ZoomIn,
  ZoomOut
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import MermaidBlock from '@/components/editor/diagrams/MermaidBlock'
import { useMermaidDiagramExpand } from '@/components/editor/diagrams/use-mermaid-diagram-expand'
import { standaloneMermaidSvg } from '../../../../shared/document-preview/mermaid-diagram'
import { useTranslate } from '@/i18n/use-translate'
import {
  computeWheelZoomState,
  DIAGRAM_MAX_SCALE,
  DIAGRAM_MIN_SCALE,
  stepDiagramZoom,
  type DiagramZoomState
} from './task-console-rich-markdown-utils'

const INITIAL_ZOOM: DiagramZoomState = { scale: 1, x: 0, y: 0 }

export function TaskConsoleZoomableMermaid({
  source,
  isMindmap,
  streaming = false
}: {
  source: string
  isMindmap: boolean
  streaming?: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const expandModal = useMermaidDiagramExpand()
  const viewportRef = useRef<HTMLDivElement | null>(null)
  const dragStateRef = useRef<{
    pointerId: number
    startX: number
    startY: number
    originX: number
    originY: number
  } | null>(null)
  const [zoom, setZoom] = useState<DiagramZoomState>(INITIAL_ZOOM)
  const [dragging, setDragging] = useState(false)
  const [viewMode, setViewMode] = useState<'diagram' | 'code'>('diagram')
  const [copied, setCopied] = useState(false)

  const showingDiagram = viewMode === 'diagram' && !streaming
  const isDefaultView =
    Math.abs(zoom.scale - 1) < 0.01 && Math.abs(zoom.x) < 1 && Math.abs(zoom.y) < 1

  // Attach non-passive wheel listener so scrolling over the diagram zooms instead of scrolling chat.
  useEffect(() => {
    const viewport = viewportRef.current
    if (!viewport || !showingDiagram) {
      return
    }
    const handleWheel = (event: WheelEvent): void => {
      if (!event.deltaY) {
        return
      }
      event.preventDefault()
      event.stopPropagation()
      const rect = viewport.getBoundingClientRect()
      const pointerX = event.clientX - rect.left
      const pointerY = event.clientY - rect.top
      setZoom((current) =>
        computeWheelZoomState(current, {
          deltaY: event.deltaY,
          pointerX,
          pointerY
        })
      )
    }
    viewport.addEventListener('wheel', handleWheel, { passive: false })
    return () => {
      viewport.removeEventListener('wheel', handleWheel)
    }
  }, [showingDiagram])

  const openFullscreen = (): void => {
    const drawn = viewportRef.current?.querySelector<SVGSVGElement>('.mermaid-block > svg')
    if (drawn) {
      expandModal(standaloneMermaidSvg(drawn))
    }
  }

  const copySource = (): void => {
    void navigator.clipboard.writeText(source).then(() => {
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    })
  }

  const HeaderIcon = isMindmap ? Network : GitFork
  const title = isMindmap
    ? t('settings.taskConsole.richMarkdown.mindmapTitle', 'Mind map')
    : t('settings.taskConsole.richMarkdown.diagramTitle', 'Mermaid diagram')
  const zoomPercent = `${Math.round(zoom.scale * 100)}%`

  return (
    <div
      dir="ltr"
      data-testid="task-console-zoomable-mermaid"
      data-diagram-kind={isMindmap ? 'mindmap' : 'mermaid'}
      data-zoom-scale={zoom.scale.toFixed(2)}
      className="@container/diagram my-3 min-w-0 max-w-full overflow-hidden rounded-xl border border-border bg-card shadow-xs"
    >
      <div className="relative z-10 flex min-h-9 flex-wrap items-center justify-between gap-x-2 gap-y-1 border-b border-border/60 bg-muted/30 px-3 py-1">
        <div className="flex min-w-0 items-center gap-1.5 text-xs">
          <HeaderIcon className="size-3.5 shrink-0 text-callout-note" aria-hidden />
          <span className="truncate font-medium text-foreground/90">{title}</span>
          {showingDiagram ? (
            <span className="hidden truncate text-[11px] text-muted-foreground @xl/diagram:inline">
              · {t('settings.taskConsole.richMarkdown.zoomHint', 'Scroll to zoom · Drag to pan')}
            </span>
          ) : null}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {showingDiagram ? (
            <div className="flex items-center gap-0.5 border-r border-border/60 pr-1.5">
              <Button
                type="button"
                variant="ghost-muted"
                size="icon-xs"
                data-testid="task-console-mermaid-zoom-out"
                disabled={zoom.scale <= DIAGRAM_MIN_SCALE + 0.01}
                aria-label={t('settings.taskConsole.richMarkdown.zoomOut', 'Zoom out')}
                title={t('settings.taskConsole.richMarkdown.zoomOut', 'Zoom out')}
                onClick={() => setZoom((current) => stepDiagramZoom(current, 'out'))}
              >
                <ZoomOut className="size-3.5" />
              </Button>
              <button
                type="button"
                data-testid="task-console-mermaid-zoom-readout"
                title={t('settings.taskConsole.richMarkdown.resetZoom', 'Reset zoom')}
                onClick={() => setZoom(INITIAL_ZOOM)}
                className="min-w-10 rounded px-1 py-0.5 text-center font-mono text-[11px] text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                {zoomPercent}
              </button>
              <Button
                type="button"
                variant="ghost-muted"
                size="icon-xs"
                data-testid="task-console-mermaid-zoom-in"
                disabled={zoom.scale >= DIAGRAM_MAX_SCALE - 0.01}
                aria-label={t('settings.taskConsole.richMarkdown.zoomIn', 'Zoom in')}
                title={t('settings.taskConsole.richMarkdown.zoomIn', 'Zoom in')}
                onClick={() => setZoom((current) => stepDiagramZoom(current, 'in'))}
              >
                <ZoomIn className="size-3.5" />
              </Button>
              {!isDefaultView ? (
                <Button
                  type="button"
                  variant="ghost-muted"
                  size="icon-xs"
                  data-testid="task-console-mermaid-zoom-reset"
                  aria-label={t('settings.taskConsole.richMarkdown.resetZoom', 'Reset zoom')}
                  title={t('settings.taskConsole.richMarkdown.resetZoom', 'Reset zoom')}
                  onClick={() => setZoom(INITIAL_ZOOM)}
                >
                  <RotateCcw className="size-3" />
                </Button>
              ) : null}
            </div>
          ) : null}

          <ToggleGroup
            type="single"
            variant="segmented-pill"
            spacing={0.5}
            value={viewMode}
            onValueChange={(value) => {
              if (value === 'diagram' || value === 'code') {
                setViewMode(value)
              }
            }}
            aria-label={title}
          >
            <ToggleGroupItem value="diagram" disabled={streaming}>
              {t('settings.taskConsole.richMarkdown.viewDiagram', 'Diagram')}
            </ToggleGroupItem>
            <ToggleGroupItem value="code">
              <Code2 className="size-3" aria-hidden />
              {t('settings.taskConsole.richMarkdown.viewSource', 'Code')}
            </ToggleGroupItem>
          </ToggleGroup>

          <Button
            type="button"
            variant="ghost-muted"
            size="icon-xs"
            aria-label={t('settings.taskConsole.richMarkdown.copyCode', 'Copy code')}
            title={
              copied
                ? t('settings.taskConsole.richMarkdown.copied', 'Copied')
                : t('settings.taskConsole.richMarkdown.copyCode', 'Copy code')
            }
            onClick={copySource}
          >
            {copied ? (
              <Check className="size-3.5 text-status-success" />
            ) : (
              <Copy className="size-3.5" />
            )}
          </Button>
          {showingDiagram ? (
            <Button
              type="button"
              variant="ghost-muted"
              size="icon-xs"
              aria-label={t('settings.taskConsole.richMarkdown.expandFullscreen', 'Expand')}
              title={t('settings.taskConsole.richMarkdown.expandFullscreen', 'Expand')}
              onClick={openFullscreen}
            >
              <Maximize2 className="size-3.5" />
            </Button>
          ) : null}
        </div>
      </div>

      {showingDiagram ? (
        <div
          ref={viewportRef}
          data-testid="task-console-mermaid-viewport"
          onDoubleClick={() => setZoom(INITIAL_ZOOM)}
          onPointerDown={(event) => {
            if (event.button !== 0) {
              return
            }
            event.currentTarget.setPointerCapture(event.pointerId)
            dragStateRef.current = {
              pointerId: event.pointerId,
              startX: event.clientX,
              startY: event.clientY,
              originX: zoom.x,
              originY: zoom.y
            }
            setDragging(true)
          }}
          onPointerMove={(event) => {
            const drag = dragStateRef.current
            if (!drag || drag.pointerId !== event.pointerId) {
              return
            }
            const dx = event.clientX - drag.startX
            const dy = event.clientY - drag.startY
            setZoom((current) => ({
              ...current,
              x: drag.originX + dx,
              y: drag.originY + dy
            }))
          }}
          onPointerUp={(event) => {
            if (dragStateRef.current?.pointerId === event.pointerId) {
              dragStateRef.current = null
              setDragging(false)
            }
          }}
          onPointerCancel={() => {
            dragStateRef.current = null
            setDragging(false)
          }}
          className={
            dragging
              ? 'relative min-h-40 select-none overflow-hidden bg-chat-canvas p-4 cursor-grabbing'
              : 'relative min-h-40 select-none overflow-hidden bg-chat-canvas p-4 cursor-grab'
          }
        >
          <div
            style={{
              transform: `translate3d(${zoom.x}px, ${zoom.y}px, 0) scale(${zoom.scale})`,
              transformOrigin: '0 0'
            }}
            className="flex w-full items-center justify-center [&_.mermaid-block]:max-w-full [&_.mermaid-block_svg]:mx-auto"
          >
            <MermaidBlock content={source} renderEnabled={!streaming} />
          </div>
        </div>
      ) : (
        <pre className="scrollbar-sleek m-0 max-h-80 max-w-full overflow-auto bg-chat-code-surface p-3 font-mono text-chat-code leading-relaxed text-chat-code-foreground">
          <code>{source}</code>
        </pre>
      )}
    </div>
  )
}
