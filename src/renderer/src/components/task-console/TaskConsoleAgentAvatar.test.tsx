import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ALL_TUI_AGENTS } from '../../../../shared/agent-launch/catalog/tui-agent-display-names'
import {
  DEFAULT_TASK_CONSOLE_AVATAR,
  TASK_CONSOLE_AGENT_AVATARS,
  TASK_CONSOLE_MASCOT_AVATARS
} from '../../../../shared/task-console/task-console-avatar'
import { TaskConsoleAgentAvatar } from './TaskConsoleAgentAvatar'

describe('Task Console Agent avatar', () => {
  it('renders bundled choices as pictures instead of leaking storage keys', () => {
    expect(TASK_CONSOLE_MASCOT_AVATARS).toHaveLength(19)
    expect(TASK_CONSOLE_MASCOT_AVATARS).toContain(DEFAULT_TASK_CONSOLE_AVATAR)
    for (const avatar of TASK_CONSOLE_MASCOT_AVATARS) {
      const markup = renderToStaticMarkup(<TaskConsoleAgentAvatar avatar={avatar} />)
      expect(markup).toContain('<img')
      expect(markup).not.toContain('mascot:')
    }
  })

  it('offers an icon for every TUI agent and renders it instead of leaking the stored token', () => {
    expect(TASK_CONSOLE_AGENT_AVATARS).toHaveLength(ALL_TUI_AGENTS.length)
    for (const agent of ALL_TUI_AGENTS) {
      expect(TASK_CONSOLE_AGENT_AVATARS).toContain(`agent:${agent}`)
    }
    for (const avatar of TASK_CONSOLE_AGENT_AVATARS) {
      const markup = renderToStaticMarkup(<TaskConsoleAgentAvatar avatar={avatar} />)
      expect(markup).not.toContain('agent:')
      expect(markup).toMatch(/<(img|svg)/)
    }
  })

  it('loads only bundled and PNG data images, while rendering the SVG fallback for legacy emoji', () => {
    const inlineAvatar = 'data:image/png;base64,YQ=='
    expect(renderToStaticMarkup(<TaskConsoleAgentAvatar avatar={inlineAvatar} />)).toContain(
      `src="${inlineAvatar}"`
    )
    const legacy = renderToStaticMarkup(<TaskConsoleAgentAvatar avatar={'\u{1F433}'} />)
    expect(legacy).toContain('<svg')
    expect(legacy).not.toContain('\u{1F433}')
    for (const avatar of [
      'file:///C:/private.png',
      'https://example.com/x.png',
      'data:image/svg+xml;base64,YQ==',
      'agent:not-a-known-agent'
    ]) {
      expect(renderToStaticMarkup(<TaskConsoleAgentAvatar avatar={avatar} />)).not.toContain('<img')
    }
  })
})
