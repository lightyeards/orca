export type RichHtmlBlockKind = 'auto-preview' | 'preview-available' | 'code'

const AUTO_PREVIEW_LANGS = new Set([
  'html-preview',
  'html-render',
  'html-widget',
  'orca-html',
  'widget',
  'svg'
])

const HTML_SNIPPET_LANGS = new Set(['html', 'htm'])
const WHOLE_HTML_DOC = /^\s*<(?:!doctype\s+html|html)[\s>]/i
const RICH_VISUAL_TAG = /<(?:style|script|svg|canvas)\b/i
const INLINE_STYLE_ATTR = /\bstyle\s*=\s*["'][^"']{4,}["']/gi
const HTML_OPEN_TAG = /<[a-z][a-z0-9-]*(?:\s|>)/gi
const HEADING_OR_TITLE = /<(?:title|h1|h2|h3)\b[^>]*>([\s\S]*?)<\/(?:title|h1|h2|h3)>/i

/** Decide whether a fenced code block should render directly as an interactive HTML/SVG card. */
export function classifyRichHtmlBlock(
  language: string | undefined,
  code: string
): RichHtmlBlockKind {
  const lang = language?.trim().toLowerCase() ?? ''
  if (!lang || !code.trim()) {
    return 'code'
  }
  if (AUTO_PREVIEW_LANGS.has(lang)) {
    return 'auto-preview'
  }
  if (!HTML_SNIPPET_LANGS.has(lang)) {
    return 'code'
  }
  if (WHOLE_HTML_DOC.test(code) || RICH_VISUAL_TAG.test(code)) {
    return 'auto-preview'
  }
  const styleCount = code.match(INLINE_STYLE_ATTR)?.length ?? 0
  const tagCount = code.match(HTML_OPEN_TAG)?.length ?? 0
  if (styleCount >= 2 && tagCount >= 3) {
    return 'auto-preview'
  }
  return 'preview-available'
}

/** Extract a concise card title from <title> or the first heading inside an HTML block. */
export function extractHtmlCardTitle(language: string | undefined, code: string): string | null {
  if (language?.trim().toLowerCase() === 'svg') {
    const titleMatch = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(code)
    const text = titleMatch?.[1]
      ?.replace(/<[^>]+>/g, '')
      .replace(/\s+/g, ' ')
      .trim()
    return text ? text.slice(0, 60) : null
  }
  const match = HEADING_OR_TITLE.exec(code)
  const text = match?.[1]
    ?.replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  return text ? text.slice(0, 60) : null
}

/** Normalize HTML/SVG snippets so they fit cleanly inside Orca's buildNativeChatVisualDocument shell. */
export function prepareHtmlForVisualFrame(language: string | undefined, code: string): string {
  const trimmed = code.trim()
  if (language?.trim().toLowerCase() === 'svg' && !WHOLE_HTML_DOC.test(trimmed)) {
    return `<body><div style="display:flex;justify-content:center;align-items:center;width:100%;box-sizing:border-box;padding:8px;">${trimmed}</div></body>`
  }
  const stripped = trimmed
    .replace(/^\s*<!doctype\s+html[^>]*>/i, '')
    .replace(/^\s*<html\b[^>]*>/i, '')
    .replace(/<\/html>\s*$/i, '')
    .trim()
  if (/<body\b/i.test(stripped)) {
    return stripped
  }
  return `<body>${stripped}</body>`
}

/** Stable short hash for visual revision tracking without cryptographic overhead. */
export function hashInlineVisualContent(content: string): string {
  let hash = 5381
  for (let i = 0; i < content.length; i += 1) {
    hash = ((hash << 5) + hash + content.charCodeAt(i)) >>> 0
  }
  return `tc-html-${hash.toString(36)}-${content.length}`
}

const MERMAID_LANGS = new Set(['mermaid', 'mindmap'])

function firstDiagramDirectiveLine(code: string): string {
  for (const rawLine of code.split('\n')) {
    const line = rawLine.trim()
    if (!line || line.startsWith('%%')) {
      continue
    }
    return line
  }
  return ''
}

/** Recognize both ```mermaid and direct ```mindmap fences and normalize source for pele. */
export function normalizeMermaidFenceSource(
  language: string | undefined,
  code: string
): { isMermaid: boolean; isMindmap: boolean; source: string } {
  const lang = language?.trim().toLowerCase() ?? ''
  if (!MERMAID_LANGS.has(lang)) {
    return { isMermaid: false, isMindmap: false, source: code }
  }
  const trimmed = code.trimEnd()
  const firstLine = firstDiagramDirectiveLine(trimmed)
  if (lang === 'mindmap') {
    const hasHeader = /^mindmap\b/i.test(firstLine)
    return {
      isMermaid: true,
      isMindmap: true,
      source: hasHeader ? trimmed : `mindmap\n${trimmed}`
    }
  }
  return {
    isMermaid: true,
    isMindmap: /^mindmap\b/i.test(firstLine),
    source: trimmed
  }
}

export type DiagramZoomState = {
  scale: number
  x: number
  y: number
}

export const DIAGRAM_MIN_SCALE = 0.4
export const DIAGRAM_MAX_SCALE = 4

/** Compute smooth cursor-anchored zoom from a wheel deltaY event. */
export function computeWheelZoomState(
  current: DiagramZoomState,
  params: {
    deltaY: number
    pointerX: number
    pointerY: number
    minScale?: number
    maxScale?: number
  }
): DiagramZoomState {
  const minScale = params.minScale ?? DIAGRAM_MIN_SCALE
  const maxScale = params.maxScale ?? DIAGRAM_MAX_SCALE
  const clampedDelta = Math.max(-240, Math.min(240, params.deltaY))
  const factor = Math.exp(-clampedDelta * 0.0018)
  const nextScale = Math.min(maxScale, Math.max(minScale, current.scale * factor))
  if (Math.abs(nextScale - current.scale) < 0.0005) {
    return current
  }
  const ratio = nextScale / current.scale
  return {
    scale: nextScale,
    x: params.pointerX - (params.pointerX - current.x) * ratio,
    y: params.pointerY - (params.pointerY - current.y) * ratio
  }
}

export function stepDiagramZoom(
  current: DiagramZoomState,
  direction: 'in' | 'out'
): DiagramZoomState {
  const factor = direction === 'in' ? 1.25 : 0.8
  const nextScale = Math.min(DIAGRAM_MAX_SCALE, Math.max(DIAGRAM_MIN_SCALE, current.scale * factor))
  return { ...current, scale: nextScale }
}
