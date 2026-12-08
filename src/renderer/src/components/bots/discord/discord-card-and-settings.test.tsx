// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BotSchema, type Bot } from '../../../../../shared/bot-types'
import type { BotDiscordView } from '@/lib/bot-discord-state'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../../shared/execution-host/execution-host'
import { discordRoleColorHex } from '../bot-connector-people'
import { asMember } from '../BotWhoCanAskPicker'
import { removeDiscordServerFromBot } from './BotDiscordCard'
import { DiscordAccountSettings } from './DiscordAccountSettings'
import { discordRoleMeta, mapDiscordPeopleToFound } from './use-discord-who-can-ask'

const mocks: { discordView: BotDiscordView; hostBots: Bot[] } = vi.hoisted(() => ({
  discordView: { status: 'off' },
  hostBots: []
}))

vi.mock('@/lib/bot-discord-state', () => ({
  useBotDiscord: () => mocks.discordView,
  useBotDiscordRead: () => mocks.discordView,
  refreshBotDiscord: vi.fn(async () => {})
}))
vi.mock('@/lib/bot-catalog', () => ({
  useHostBots: () => mocks.hostBots,
  updateBot: vi.fn(async () => {})
}))

const GUILD_ID = '111111111111111111'

function makeBot(id: string, name: string, overrides: Partial<Bot> = {}): Bot {
  return {
    ...BotSchema.parse({
      id,
      hostId: LOCAL_EXECUTION_HOST_ID,
      name,
      folder: name.toLowerCase(),
      folderWorkspaceId: `fw-${id}`,
      agent: 'codex',
      avatar: null,
      paused: false,
      notifications: { needsPermission: true, taskComplete: false, couldNotFinish: true },
      slack: null,
      linear: null,
      github: null,
      google: false,
      members: [],
      createdAt: 1_700_000_000_000,
      updatedAt: 1_700_000_000_000
    }),
    ...overrides
  }
}

afterEach(() => {
  cleanup()
  mocks.discordView = { status: 'off' }
  mocks.hostBots = []
})

describe('Discord roles, desktop-driven disconnect, and account default settings', () => {
  it('excludes @everyone, formats role colors, persists kind=role, and flags deleted roles only after load', () => {
    const found = mapDiscordPeopleToFound(GUILD_ID, {
      roles: [
        { id: `&${GUILD_ID}`, name: '@everyone', color: 0, position: 0 },
        { id: '&222222222222222222', name: 'Engineering', color: 0x5865f2, position: 5 },
        { id: '&333333333333333333', name: 'Ops', color: 0x00ff0a, position: 10 },
        { id: '&444444444444444444', name: '  @everyone ', color: 0x112233, position: 1 }
      ],
      people: [
        {
          id: '555555555555555555',
          name: 'Devon Park',
          handle: '@dpark',
          lastSeenAt: 100
        }
      ],
      complete: true
    })

    expect(found.members.map((m) => m.id)).toEqual([
      '&333333333333333333',
      '&222222222222222222',
      '555555555555555555'
    ])
    expect(found.members[0]).toMatchObject({
      id: '&333333333333333333',
      name: '@Ops',
      role: true,
      color: 0x00ff0a
    })

    const stamp = { source: 'discord' as const, workspaceId: GUILD_ID }
    const roleMember = asMember(found.members[0]!, { stamp })
    const userMember = asMember(found.members[2]!, { stamp })
    expect(roleMember).toMatchObject({
      id: '&333333333333333333',
      kind: 'role',
      source: 'discord',
      workspaceId: GUILD_ID
    })
    expect(userMember.kind).toBeUndefined()

    expect(discordRoleColorHex(0x5865f2)).toBe('#5865f2')
    expect(discordRoleColorHex(0x00ff0a)).toBe('#00ff0a')
    expect(discordRoleColorHex(0)).toBeNull()
    expect(discordRoleColorHex(undefined)).toBeNull()

    expect(discordRoleMeta('&999999999999999999', null)).toEqual({})
    expect(
      discordRoleMeta('&222222222222222222', [
        { id: '&222222222222222222', name: 'Engineering', color: 0x5865f2, position: 5 }
      ])
    ).toEqual({ color: 0x5865f2, deleted: false })
    expect(
      discordRoleMeta('&999999999999999999', [
        { id: '&222222222222222222', name: 'Engineering', color: 0x5865f2, position: 5 }
      ])
    ).toEqual({ deleted: true })
  })

  it('calls disconnectGuild only when removing a server from the account’s last bot on that server', async () => {
    const server = { guildId: GUILD_ID, guildName: 'Northstar Labs' }
    const botA = makeBot('bot-a', 'Scout', {
      discordServers: [server],
      members: [
        {
          id: '&222222222222222222',
          name: '@Engineering',
          kind: 'role',
          source: 'discord',
          workspaceId: GUILD_ID
        },
        { id: 'U1', name: 'Slack Person', source: 'slack', workspaceId: 'T1' }
      ]
    })
    const botB = makeBot('bot-b', 'Triage', { discordServers: [server] })
    const oldBotWithoutDiscord = makeBot('bot-c', 'Legacy')

    const saveBot = vi.fn(async () => {})
    const disconnectGuild = vi.fn(async () => ({ ok: true as const }))
    const refresh = vi.fn(async () => {})

    // Another bot still uses GUILD_ID: update botA and clear only its Discord members, never disconnect cloud.
    const kept = await removeDiscordServerFromBot({
      bot: botA,
      hostBots: [botA, botB, oldBotWithoutDiscord],
      guildId: GUILD_ID,
      saveBot,
      disconnectGuild,
      refresh
    })
    expect(kept).toEqual({ disconnected: false, error: null })
    expect(saveBot).toHaveBeenCalledWith(botA, {
      discordServers: [],
      members: [{ id: 'U1', name: 'Slack Person', source: 'slack', workspaceId: 'T1' }]
    })
    expect(disconnectGuild).not.toHaveBeenCalled()

    // Removing from the last bot on GUILD_ID disconnects the guild on cloud and refreshes.
    const gone = await removeDiscordServerFromBot({
      bot: botB,
      hostBots: [botB, oldBotWithoutDiscord],
      guildId: GUILD_ID,
      saveBot,
      disconnectGuild,
      refresh
    })
    expect(gone).toEqual({ disconnected: true, error: null })
    expect(disconnectGuild).toHaveBeenCalledWith(GUILD_ID)
    expect(refresh).toHaveBeenCalledTimes(1)

    // Tolerates not_connected gracefully.
    const alreadyGone = await removeDiscordServerFromBot({
      bot: botB,
      hostBots: [botB],
      guildId: GUILD_ID,
      saveBot,
      disconnectGuild: async () => ({ ok: false as const, error: 'not_connected' }),
      refresh
    })
    expect(alreadyGone).toEqual({ disconnected: true, error: null })
  })

  it('hides DiscordAccountSettings while dark and shows per-person DM + per-server defaults when enabled', () => {
    mocks.discordView = { status: 'off' }
    const { container, rerender } = render(
      <DiscordAccountSettings hostId={LOCAL_EXECUTION_HOST_ID} hostName={null} />
    )
    expect(container.innerHTML).toBe('')

    mocks.discordView = {
      status: 'ready',
      discord: { allowed: false, canInstall: false, accounts: [], defaultBotId: null, guilds: [] }
    }
    rerender(<DiscordAccountSettings hostId={LOCAL_EXECUTION_HOST_ID} hostName={null} />)
    expect(container.innerHTML).toBe('')

    mocks.hostBots = [
      makeBot('bot-a', 'Scout', {
        discordServers: [{ guildId: GUILD_ID, guildName: 'Northstar Labs' }]
      }),
      makeBot('bot-legacy', 'Legacy')
    ]
    mocks.discordView = {
      status: 'ready',
      discord: {
        allowed: true,
        canInstall: true,
        accounts: [
          {
            userId: '900000000000000001',
            username: 'mchen',
            displayName: 'Maya Chen',
            defaultBotId: 'bot-a'
          }
        ],
        defaultBotId: 'bot-a',
        guilds: [
          {
            guildId: GUILD_ID,
            name: 'Northstar Labs',
            installed: true,
            joined: true,
            defaultBotId: 'bot-a',
            connectedAt: 100
          }
        ]
      }
    }
    rerender(<DiscordAccountSettings hostId={LOCAL_EXECUTION_HOST_ID} hostName={null} />)
    expect(screen.getByText('Direct messages and fallback')).toBeTruthy()
    expect(screen.getByText('Linked as @mchen')).toBeTruthy()
    expect(screen.getByText('Northstar Labs')).toBeTruthy()
    expect(screen.getByText('Your default in this server')).toBeTruthy()
    expect(screen.queryByText(/server-wide/i)).toBeNull()
  })
})
