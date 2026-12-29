import { describe, expect, it } from 'vitest'
import {
  clampTaskConsolePanelWidth,
  TASK_CONSOLE_SIDEBAR_BOUNDS,
  TASK_CONSOLE_TASK_LIST_BOUNDS
} from './TaskConsoleResizeHandle'

describe('TaskConsoleResizeHandle width clamping', () => {
  it('clamps and rounds dragged panel widths within safe bounds', () => {
    expect(
      clampTaskConsolePanelWidth(
        120,
        TASK_CONSOLE_TASK_LIST_BOUNDS.minWidth,
        TASK_CONSOLE_TASK_LIST_BOUNDS.maxWidth
      )
    ).toBe(200)
    expect(
      clampTaskConsolePanelWidth(
        640,
        TASK_CONSOLE_TASK_LIST_BOUNDS.minWidth,
        TASK_CONSOLE_TASK_LIST_BOUNDS.maxWidth
      )
    ).toBe(460)
    expect(
      clampTaskConsolePanelWidth(
        318.6,
        TASK_CONSOLE_SIDEBAR_BOUNDS.minWidth,
        TASK_CONSOLE_SIDEBAR_BOUNDS.maxWidth
      )
    ).toBe(319)
    expect(clampTaskConsolePanelWidth(Number.NaN, 196, 360)).toBe(196)
  })
})
