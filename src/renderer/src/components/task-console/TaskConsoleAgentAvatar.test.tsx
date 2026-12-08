import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { ALL_TUI_AGENTS } from '../../../../shared/agent-launch/catalog/tui-agent-display-names'
import {
  DEFAULT_TASK_CONSOLE_AVATAR,
  TASK_CONSOLE_AGENT_AVATARS,
  TASK_CONSOLE_MASCOT_AVATARS
} from '../../../../shared/task-console/task-console-avatar'
import { TaskConsoleAgentAvatar } from './TaskConsoleAgentAvatar'
import { TaskConsoleAvatarPicker } from './TaskConsoleAvatarPicker'

vi.mock('@/i18n/use-translate', () => ({
  useTranslate: () => (_key: string, fallback: string) => fallback
}))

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

  it('offers all bundled choices, selects the current preset, and offers local upload', () => {
    const markup = renderToStaticMarkup(
      <TaskConsoleAvatarPicker
        value={DEFAULT_TASK_CONSOLE_AVATAR}
        disabled={false}
        readingAvatar={false}
        avatarError={false}
        onPick={vi.fn()}
        onUpload={vi.fn()}
      />
    )
    expect(markup.match(/type="radio"/g)).toHaveLength(
      TASK_CONSOLE_MASCOT_AVATARS.length + TASK_CONSOLE_AGENT_AVATARS.length
    )
    expect(markup.match(/checked=""/g)).toHaveLength(1)
    expect(markup).toContain('<summary')
    expect(markup).toContain('Change avatar')
    expect(markup).toContain('Agent icons')
    expect(markup).toContain('type="file"')
    expect(markup).toContain('image/png')
    expect(markup).not.toContain('image/svg+xml')
  })

  it('selects an agent icon preset when it is the current value', () => {
    const markup = renderToStaticMarkup(
      <TaskConsoleAvatarPicker
        value={TASK_CONSOLE_AGENT_AVATARS[0]}
        disabled={false}
        readingAvatar={false}
        avatarError={false}
        onPick={vi.fn()}
        onUpload={vi.fn()}
      />
    )
    expect(markup.match(/checked=""/g)).toHaveLength(1)
  })
})
