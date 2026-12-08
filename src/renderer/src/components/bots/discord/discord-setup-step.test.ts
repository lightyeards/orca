import { describe, expect, it } from 'vitest'
import { BotSchema, type Bot } from '../../../../../shared/bot-types'
import { botConnectorEntries } from '../../../../../shared/bots/bot-connector-entries'
import { BOT_DISCORD_OFF } from '../../../../../shared/connector-bot-discord-contract'
import {
  botDiscordSetupStep,
  discordCardFace,
  discordWorkspaceCapInfo,
  findNewlyConnectedDiscordGuild,
  withDiscordServer
} from './discord-setup-step'

const GUILD_1 = '100000000000000001'
const GUILD_2 = '100000000000000002'
const USER_1 = '200000000000000001'

function sampleBot(overrides: Partial<Bot> = {}): Bot {
  return {
    ...BotSchema.parse({
      id: 'entry-1',
      name: 'Scout',
      hostId: 'local',
      folder: 'scout',
      folderWorkspaceId: 'ws-1',
      agent: 'claude',
      avatar: null,
      paused: false,
      notifications: { needsPermission: true, taskComplete: false, couldNotFinish: true },
      members: [],
      slack: null,
      linear: null,
      github: null,
      createdAt: 1_700_000_000_000,
      updatedAt: 1_700_000_000_000
    }),
    ...overrides
  }
}

describe('Discord connector card face, entries, and two-step setup state', () => {
  it('computes healthy and attention card faces and registers one row per server', () => {
    const server = { guildId: GUILD_1, guildName: 'Northstar Labs' }
    expect(discordCardFace(server, { status: 'off' }, null).status?.label).toBe('Can’t check')
    expect(
      discordCardFace(
        server,
        {
          status: 'ready',
          discord: { allowed: true, canInstall: true, accounts: [], defaultBotId: null, guilds: [] }
        },
        null
      )
    ).toMatchObject({
      linked: false,
      installed: false,
      status: { label: 'Link Discord', tone: 'attention' }
    })

    expect(
      discordCardFace(
        server,
        {
          status: 'ready',
          discord: {
            allowed: true,
            canInstall: true,
            accounts: [{ userId: USER_1, username: 'mchen', displayName: 'Maya Chen' }],
            defaultBotId: null,
            guilds: [
              {
                guildId: GUILD_1,
                name: 'Northstar Labs',
                installed: false,
                joined: true,
                defaultBotId: null,
                connectedAt: 1_700_000_000_000
              }
            ]
          }
        },
        null
      )
    ).toMatchObject({
      linked: true,
      installed: false,
      status: { label: 'Not installed', tone: 'attention' }
    })

    const healthy = discordCardFace(
      server,
      {
        status: 'ready',
        discord: {
          allowed: true,
          canInstall: true,
          accounts: [{ userId: USER_1, username: 'mchen', displayName: 'Maya Chen' }],
          defaultBotId: null,
          guilds: [
            {
              guildId: GUILD_1,
              name: 'Northstar Labs',
              installed: true,
              joined: true,
              defaultBotId: null,
              connectedAt: 1_700_000_000_000
            }
          ]
        }
      },
      null
    )
    expect(healthy).toEqual({
      description: 'installed by Maya Chen',
      status: null,
      linked: true,
      installed: true
    })

    const bot = sampleBot({
      discordServers: [server, { guildId: GUILD_2, guildName: 'Fieldwork' }]
    })
    const entries = botConnectorEntries(bot, {
      slack: () => ({ workspace: null, needsOwner: false, updateNeeded: false }),
      linearNeedsOwner: () => false,
      discordNeedsOwner: (entry) => entry.guildId === GUILD_2,
      github: { installations: [], needsOwner: false },
      google: null,
      composio: { key: undefined, added: false, unread: false, connections: [] },
      tools: null,
      words: {
        webhooks: 'Webhooks',
        viaComposio: 'via Composio',
        composioApps: 'Composio apps',
        titleSeparator: '·'
      }
    })
    const discordEntries = entries.filter((entry) => entry.kind === 'discord')
    expect(discordEntries).toHaveLength(2)
    expect(discordEntries[0]?.needsOwner).toBe(false)
    expect(discordEntries[1]?.needsOwner).toBe(true)
  })

  it('enforces dark gate, two-step Link -> Install progression, and the 8-workspace cap', () => {
    const idle = { status: 'idle' } as const
    expect(
      botDiscordSetupStep({ status: 'off' }, idle, {
        doneServer: null,
        atCap: false,
        usedWorkspaces: 0
      })
    ).toEqual({ kind: 'failed', code: BOT_DISCORD_OFF })

    expect(
      botDiscordSetupStep(
        {
          status: 'ready',
          discord: {
            allowed: false,
            canInstall: false,
            accounts: [],
            defaultBotId: null,
            guilds: []
          }
        },
        idle,
        { doneServer: null, atCap: false, usedWorkspaces: 0 }
      )
    ).toEqual({ kind: 'failed', code: 'discord_not_allowed' })

    const unlinkedState = {
      allowed: true,
      canInstall: true,
      accounts: [],
      defaultBotId: null,
      guilds: []
    }
    expect(
      botDiscordSetupStep({ status: 'ready', discord: unlinkedState }, idle, {
        doneServer: null,
        atCap: false,
        usedWorkspaces: 0
      }).kind
    ).toBe('link')

    const linkedState = {
      ...unlinkedState,
      accounts: [{ userId: USER_1, username: 'mchen', displayName: 'Maya Chen' }]
    }
    expect(
      botDiscordSetupStep({ status: 'ready', discord: linkedState }, idle, {
        doneServer: null,
        atCap: false,
        usedWorkspaces: 0
      }).kind
    ).toBe('install')

    // 7 Discord servers + 1 discord.com DM row = 8 slots -> adding an 8th server hits the cap.
    const sevenServers = Array.from({ length: 7 }, (_, index) => ({
      guildId: `10000000000000000${index + 1}`,
      guildName: `Server ${index + 1}`
    }))
    const fullBot = sampleBot({ discordServers: sevenServers })
    expect(discordWorkspaceCapInfo(fullBot, 0)).toEqual({
      used: 8,
      needed: 1,
      limit: 8,
      atCap: true
    })

    // First Discord server needs 2 slots (discord.com + guildId); 7 Linear workspaces leaves only 1 slot.
    const sevenLinear = Array.from({ length: 7 }, (_, index) => ({
      workspaceId: `lin-${index}`,
      workspaceName: `Linear ${index}`
    }))
    expect(discordWorkspaceCapInfo(sampleBot({ linearWorkspaces: sevenLinear }), 0)).toEqual({
      used: 7,
      needed: 2,
      limit: 8,
      atCap: true
    })

    expect(withDiscordServer([], { guildId: GUILD_1, guildName: 'Northstar' })).toEqual([
      { guildId: GUILD_1, guildName: 'Northstar' }
    ])
    expect(
      findNewlyConnectedDiscordGuild(
        [
          {
            guildId: GUILD_1,
            name: 'Old',
            installed: true,
            joined: true,
            defaultBotId: null,
            connectedAt: 100
          },
          {
            guildId: GUILD_2,
            name: 'New',
            installed: true,
            joined: true,
            defaultBotId: null,
            connectedAt: 200
          }
        ],
        new Set([GUILD_1])
      )?.guildId
    ).toBe(GUILD_2)
  })
})
