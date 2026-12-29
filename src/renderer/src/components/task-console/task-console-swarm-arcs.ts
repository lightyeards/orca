export type SwarmCellPos = {
  id: string
  x: number
  y: number
}

export type PlacedSwarmPill = {
  x: number
  y: number
  halfW: number
  halfH: number
}

type ArcCandidate = {
  pathD: string
  labelX: number
  labelY: number
  pulseX: number
  pulseY: number
  samples: { x: number; y: number }[]
  cost: number
}

const SAMPLE_STEPS = [0.07, 0.14, 0.21, 0.28, 0.35, 0.42, 0.5, 0.58, 0.65, 0.72, 0.79, 0.86, 0.93]

function pointOnHexBoundary(
  center: { x: number; y: number },
  target: { x: number; y: number },
  radius: number
): { x: number; y: number } {
  const dx = target.x - center.x
  const dy = target.y - center.y
  const len = Math.hypot(dx, dy) || 1
  const angle = Math.atan2(dy, dx)
  const sector = (((angle % (Math.PI / 3)) + Math.PI / 3) % (Math.PI / 3)) - Math.PI / 6
  const hexDist = (radius * Math.cos(Math.PI / 6)) / Math.cos(sector)
  const r = hexDist + 4
  return { x: center.x + (dx / len) * r, y: center.y + (dy / len) * r }
}

function quadPoint(
  s: { x: number; y: number },
  c: { x: number; y: number },
  e: { x: number; y: number },
  t: number
): { x: number; y: number } {
  const mt = 1 - t
  return {
    x: mt * mt * s.x + 2 * mt * t * c.x + t * t * e.x,
    y: mt * mt * s.y + 2 * mt * t * c.y + t * t * e.y
  }
}

function cubicPoint(
  s: { x: number; y: number },
  c1: { x: number; y: number },
  c2: { x: number; y: number },
  e: { x: number; y: number },
  t: number
): { x: number; y: number } {
  const mt = 1 - t
  return {
    x: mt * mt * mt * s.x + 3 * mt * mt * t * c1.x + 3 * mt * t * t * c2.x + t * t * t * e.x,
    y: mt * mt * mt * s.y + 3 * mt * mt * t * c1.y + 3 * mt * t * t * c2.y + t * t * t * e.y
  }
}

function scoreArcCandidate(
  cand: ArcCandidate,
  from: SwarmCellPos,
  to: SwarmCellPos,
  allCells: readonly SwarmCellPos[],
  placedPills: readonly PlacedSwarmPill[],
  pillHalfW: number,
  hexRadius: number
): number {
  let penalty = cand.cost
  const bodyClear = hexRadius + 18
  for (const cell of allCells) {
    const isEndpoint = cell.id === from.id || cell.id === to.id
    for (const pt of cand.samples) {
      const d = Math.hypot(pt.x - cell.x, pt.y - cell.y)
      if (!isEndpoint && d < bodyClear) {
        penalty += (bodyClear - d) * 60 + 8000
      } else if (isEndpoint && d < hexRadius - 3) {
        penalty += (hexRadius - d) * 35 + 2000
      }
    }
    for (const ox of [-pillHalfW, 0, pillHalfW]) {
      for (const oy of [-13, 13]) {
        const d = Math.hypot(cand.labelX + ox - cell.x, cand.labelY + oy - cell.y)
        if (d < hexRadius + 10) {
          penalty += (hexRadius + 10 - d) * 55 + 4500
        }
      }
    }
  }
  for (const prev of placedPills) {
    const overlapX = pillHalfW + prev.halfW + 12 - Math.abs(cand.labelX - prev.x)
    const overlapY = 14 + prev.halfH + 8 - Math.abs(cand.labelY - prev.y)
    if (overlapX > 0 && overlapY > 0) {
      penalty += overlapX * overlapY + 6000
    }
  }
  return penalty
}

export function buildObstacleAwareArc(input: {
  from: SwarmCellPos
  to: SwarmCellPos
  allCells: readonly SwarmCellPos[]
  placedPills: readonly PlacedSwarmPill[]
  label: string
  hexRadius: number
  center: { x: number; y: number }
}): {
  pathD: string
  labelX: number
  labelY: number
  pulseX: number
  pulseY: number
  pill: PlacedSwarmPill
} {
  const { from, to, allCells, placedPills, label, hexRadius, center } = input
  const pillHalfW = Math.min(92, Math.max(42, label.length * 5.2 + 12))
  const dx = to.x - from.x
  const dy = to.y - from.y
  const dist = Math.hypot(dx, dy) || 1
  const nx = -dy / dist
  const ny = dx / dist
  const mx = (from.x + to.x) / 2
  const my = (from.y + to.y) / 2
  const outDot = (mx - center.x) * nx + (my - center.y) * ny
  const primarySign = outDot >= 0 ? 1 : -1

  const candidates: ArcCandidate[] = []
  for (const sign of [primarySign, -primarySign]) {
    for (const bend of [85, 130, 175, 225, 285]) {
      const c = { x: mx + nx * bend * sign, y: my + ny * bend * sign }
      const s = pointOnHexBoundary(from, c, hexRadius)
      const e = pointOnHexBoundary(to, c, hexRadius)
      const mid = quadPoint(s, c, e, 0.5)
      const samples = SAMPLE_STEPS.map((t) => quadPoint(s, c, e, t))
      candidates.push({
        pathD: `M ${s.x.toFixed(1)} ${s.y.toFixed(1)} Q ${c.x.toFixed(1)} ${c.y.toFixed(1)} ${e.x.toFixed(1)} ${e.y.toFixed(1)}`,
        labelX: Math.round(mid.x),
        labelY: Math.round(mid.y),
        pulseX: Math.round(mid.x),
        pulseY: Math.round(mid.y),
        samples,
        cost: bend + (sign === primarySign ? 0 : 35)
      })
    }
  }

  // Outer-frame cubic perimeter detours cleanly wrap around corners without crossing any hex.
  const leftX = Math.min(...allCells.map((c) => c.x)) - hexRadius - 140
  const rightX = Math.max(...allCells.map((c) => c.x)) + hexRadius + 145
  const topY = Math.min(...allCells.map((c) => c.y)) - hexRadius - 105
  const bottomY = Math.max(...allCells.map((c) => c.y)) + hexRadius + 105
  const detours: [{ x: number; y: number }, { x: number; y: number }][] = [
    [
      { x: rightX, y: from.y },
      { x: rightX, y: topY }
    ],
    [
      { x: rightX, y: from.y },
      { x: rightX, y: bottomY }
    ],
    [
      { x: leftX, y: from.y },
      { x: leftX, y: topY }
    ],
    [
      { x: leftX, y: from.y },
      { x: leftX, y: bottomY }
    ],
    [
      { x: from.x, y: topY },
      { x: to.x, y: topY }
    ],
    [
      { x: from.x, y: bottomY },
      { x: to.x, y: bottomY }
    ],
    [
      { x: rightX + 35, y: topY - 15 },
      { x: to.x, y: topY - 45 }
    ],
    [
      { x: from.x, y: bottomY + 35 },
      { x: leftX - 35, y: bottomY + 15 }
    ]
  ]
  for (const [c1, c2] of detours) {
    const s = pointOnHexBoundary(from, c1, hexRadius)
    const e = pointOnHexBoundary(to, c2, hexRadius)
    const mid = cubicPoint(s, c1, c2, e, 0.5)
    const samples = SAMPLE_STEPS.map((t) => cubicPoint(s, c1, c2, e, t))
    candidates.push({
      pathD: `M ${s.x.toFixed(1)} ${s.y.toFixed(1)} C ${c1.x.toFixed(1)} ${c1.y.toFixed(1)} ${c2.x.toFixed(1)} ${c2.y.toFixed(1)} ${e.x.toFixed(1)} ${e.y.toFixed(1)}`,
      labelX: Math.round(mid.x),
      labelY: Math.round(mid.y),
      pulseX: Math.round(mid.x),
      pulseY: Math.round(mid.y),
      samples,
      cost: 340
    })
  }

  let best = candidates[0]
  let bestScore = Number.POSITIVE_INFINITY
  for (const cand of candidates) {
    const score = scoreArcCandidate(cand, from, to, allCells, placedPills, pillHalfW, hexRadius)
    if (score < bestScore) {
      bestScore = score
      best = cand
    }
  }

  return {
    pathD: best.pathD,
    labelX: best.labelX,
    labelY: best.labelY,
    pulseX: best.pulseX,
    pulseY: best.pulseY,
    pill: { x: best.labelX, y: best.labelY, halfW: pillHalfW, halfH: 13 }
  }
}
