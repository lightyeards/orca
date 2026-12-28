import { describe, expect, it } from 'vitest'
import {
  classifyRichHtmlBlock,
  computeWheelZoomState,
  extractHtmlCardTitle,
  normalizeMermaidFenceSource,
  prepareHtmlForVisualFrame
} from './task-console-rich-markdown-utils'

describe('task-console rich markdown utilities', () => {
  it('classifies GPT-style styled HTML cards and full documents for auto-preview', () => {
    const gptCard = `<div style="border:1px solid #eee;border-radius:12px;padding:16px">
      <h2 style="font-size:16px">多 Agent 任务调度中心</h2>
      <div style="display:flex;gap:8px"><span>待处理 2</span></div>
    </div>`
    expect(classifyRichHtmlBlock('html', gptCard)).toBe('auto-preview')
    expect(extractHtmlCardTitle('html', gptCard)).toBe('多 Agent 任务调度中心')

    expect(classifyRichHtmlBlock('html', '<!doctype html><html><body>Hi</body></html>')).toBe(
      'auto-preview'
    )
    expect(
      classifyRichHtmlBlock('html', '<style>.a{color:red}</style><div class="a">x</div>')
    ).toBe('auto-preview')
    expect(classifyRichHtmlBlock('svg', '<svg viewBox="0 0 10 10"><circle r="4"/></svg>')).toBe(
      'auto-preview'
    )
    expect(classifyRichHtmlBlock('html-preview', '<div>hello</div>')).toBe('auto-preview')

    // Small plain HTML snippet stays code by default with preview toggle available
    expect(classifyRichHtmlBlock('html', '<button class="btn">Click</button>')).toBe(
      'preview-available'
    )
    expect(classifyRichHtmlBlock('typescript', 'const x = 1')).toBe('code')
  })

  it('normalizes HTML and SVG for Orca visual frame wrapper', () => {
    const wrappedDoc = prepareHtmlForVisualFrame(
      'html',
      '<!DOCTYPE html><html lang="zh"><head><style>body{padding:8px}</style></head><body><div>OK</div></body></html>'
    )
    expect(wrappedDoc).not.toMatch(/<!doctype/i)
    expect(wrappedDoc).toContain('<style>body{padding:8px}</style>')
    expect(wrappedDoc).toContain('<body><div>OK</div></body>')

    const wrappedSvg = prepareHtmlForVisualFrame('svg', '<svg><rect width="10" height="10"/></svg>')
    expect(wrappedSvg).toContain('<body>')
    expect(wrappedSvg).toContain('<svg><rect width="10" height="10"/></svg>')
  })

  it('detects mermaid mindmaps and direct mindmap fences', () => {
    expect(normalizeMermaidFenceSource('mermaid', 'mindmap\n  root((Orca))\n    A\n    B')).toEqual(
      {
        isMermaid: true,
        isMindmap: true,
        source: 'mindmap\n  root((Orca))\n    A\n    B'
      }
    )
    expect(normalizeMermaidFenceSource('mindmap', '  root((Orca))\n    A')).toEqual({
      isMermaid: true,
      isMindmap: true,
      source: 'mindmap\n  root((Orca))\n    A'
    })
    expect(normalizeMermaidFenceSource('mermaid', 'flowchart LR\n  A --> B')).toEqual({
      isMermaid: true,
      isMindmap: false,
      source: 'flowchart LR\n  A --> B'
    })
    expect(normalizeMermaidFenceSource('json', '{}').isMermaid).toBe(false)
  })

  it('computes cursor-anchored wheel zoom within bounds', () => {
    const zoomedIn = computeWheelZoomState(
      { scale: 1, x: 0, y: 0 },
      { deltaY: -120, pointerX: 200, pointerY: 100 }
    )
    expect(zoomedIn.scale).toBeGreaterThan(1)
    expect(zoomedIn.x).toBeLessThan(0)
    expect(zoomedIn.y).toBeLessThan(0)

    const zoomedOut = computeWheelZoomState(
      { scale: 0.4, x: 0, y: 0 },
      { deltaY: 200, pointerX: 100, pointerY: 50 }
    )
    expect(zoomedOut.scale).toBe(0.4)
  })
})
