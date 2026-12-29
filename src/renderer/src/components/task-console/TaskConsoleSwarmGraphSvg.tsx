import { cn } from '@/lib/class-names'
import {
  hexPolygonPoints,
  SWARM_CANVAS_HEIGHT,
  SWARM_CANVAS_WIDTH,
  SWARM_HEX_RADIUS,
  type SwarmArc,
  type SwarmHexCell
} from './task-console-swarm-graph'

function hexClassForStatus(cell: SwarmHexCell): string {
  if (cell.kind === 'coordinator') {
    return 'tc-swarm-hex-coord'
  }
  if (cell.kind === 'verifier') {
    return 'tc-swarm-hex-verifier'
  }
  switch (cell.status) {
    case 'completed':
      return 'tc-swarm-hex-completed'
    case 'running':
      return 'tc-swarm-hex-running'
    case 'waiting':
      return 'tc-swarm-hex-waiting'
    case 'error':
      return 'tc-swarm-hex-error'
    default:
      return 'tc-swarm-hex-queued'
  }
}

export function TaskConsoleSwarmGraphSvg({
  cells,
  arcs,
  graphMode,
  selectedCellId
}: {
  cells: readonly SwarmHexCell[]
  arcs: readonly SwarmArc[]
  graphMode: 'honeycomb' | 'mentions'
  selectedCellId: string | null
}): React.JSX.Element {
  return (
    <svg
      width={SWARM_CANVAS_WIDTH}
      height={SWARM_CANVAS_HEIGHT}
      viewBox={`0 0 ${SWARM_CANVAS_WIDTH} ${SWARM_CANVAS_HEIGHT}`}
      fill="none"
      className="pointer-events-none absolute inset-0 overflow-visible"
    >
      <defs>
        <marker
          id="swarm-arrow-active"
          viewBox="0 0 10 10"
          refX="7"
          refY="5"
          markerWidth="6.5"
          markerHeight="6.5"
          orient="auto-start-reverse"
        >
          <path d="M 1 1.5 L 8.5 5 L 1 8.5 z" fill="var(--callout-note)" />
        </marker>
        <marker
          id="swarm-arrow-done"
          viewBox="0 0 10 10"
          refX="7"
          refY="5"
          markerWidth="6.5"
          markerHeight="6.5"
          orient="auto-start-reverse"
        >
          <path d="M 1 1.5 L 8.5 5 L 1 8.5 z" fill="var(--status-success)" />
        </marker>
        <marker
          id="swarm-arrow-waiting"
          viewBox="0 0 10 10"
          refX="7"
          refY="5"
          markerWidth="6.5"
          markerHeight="6.5"
          orient="auto-start-reverse"
        >
          <path d="M 1 1.5 L 8.5 5 L 1 8.5 z" fill="var(--status-warning)" />
        </marker>
      </defs>

      {graphMode === 'honeycomb'
        ? cells.map((cell) => (
            <polygon
              key={cell.id}
              points={hexPolygonPoints(cell.x, cell.y, SWARM_HEX_RADIUS)}
              strokeWidth={selectedCellId === cell.id ? 3 : 2.1}
              strokeLinejoin="round"
              className={hexClassForStatus(cell)}
            />
          ))
        : cells.map((cell) => (
            <circle
              key={cell.id}
              cx={cell.x}
              cy={cell.y}
              r={68}
              strokeWidth={selectedCellId === cell.id ? 3 : 2}
              className={hexClassForStatus(cell)}
            />
          ))}

      {arcs.map((arc) => {
        const marker =
          arc.tone === 'active'
            ? 'url(#swarm-arrow-active)'
            : arc.tone === 'done'
              ? 'url(#swarm-arrow-done)'
              : 'url(#swarm-arrow-waiting)'
        return (
          <g key={arc.id} data-testid={`swarm-arc-${arc.tone}`}>
            <path
              id={arc.id}
              d={arc.pathD}
              strokeWidth={arc.animated ? 2.5 : 2}
              fill="none"
              markerEnd={marker}
              className={cn(
                arc.tone === 'active'
                  ? 'tc-swarm-arc-active'
                  : arc.tone === 'done'
                    ? 'tc-swarm-arc-done'
                    : 'tc-swarm-arc-waiting',
                arc.animated && 'tc-swarm-arc-animated'
              )}
            />
            {arc.animated ? (
              <circle
                r="3.8"
                fill={
                  arc.tone === 'active'
                    ? 'var(--callout-note)'
                    : arc.tone === 'done'
                      ? 'var(--status-success)'
                      : 'var(--status-warning)'
                }
              >
                <animateMotion dur="2.1s" repeatCount="indefinite" path={arc.pathD} />
              </circle>
            ) : null}
          </g>
        )
      })}
    </svg>
  )
}
