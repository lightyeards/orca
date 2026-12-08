import type { IntegrationCardStatusTone } from '@/components/integrations/presentation/integration-card-shell'
import { translate } from '@/i18n/i18n'
import type { BotDiscordView } from '@/lib/bot-discord-state'
import type { ConnectorConnectView } from '@/lib/connector-connect-state'
import {
  botDiscordServers,
  botLinearWorkspaces,
  type Bot,
  type BotDiscordServer
} from '../../../../../shared/bot-types'
import {
  BOT_DISCORD_OFF,
  type ConnectorDiscordGuild,
  type ConnectorDiscordState,
  type ConnectorDiscordUser
} from '../../../../../shared/connector-bot-discord-contract'
import { BOT_SLACK_DESKTOP_ERRORS } from '../../../../../shared/connector-bot-slack-contract'
import { CONNECTOR_CLIENT_LIMITS } from '../../../../../shared/connectors/connector-cloud-contract'
import { signedOutConnectorFace } from '../orca-cloud-sign-in'
import { botDiscordErrorMessage } from './bot-discord-copy'

export type DiscordCardFace = {
  description: string
  status: { label: string; tone: IntegrationCardStatusTone } | null
  linked: boolean
  installed: boolean
}

export type BotDiscordSetupStep =
  | { kind: 'checking' }
  | { kind: 'failed'; code: string }
  | { kind: 'cap'; used: number; limit: number }
  | { kind: 'waiting-link' }
  | { kind: 'link'; state: ConnectorDiscordState; error: string | null }
  | { kind: 'install'; state: ConnectorDiscordState; account: ConnectorDiscordUser }
  | { kind: 'done'; server: BotDiscordServer; account: ConnectorDiscordUser | null }

export function discordCardFace(
  server: BotDiscordServer,
  view: BotDiscordView,
  hostName: string | null
): DiscordCardFace {
  const name = server.guildName || server.guildId
  const t = translate
  const mk = (
    description: string,
    label: string | null,
    tone: IntegrationCardStatusTone = 'neutral',
    linked = false,
    installed = false
  ): DiscordCardFace => ({ description, status: label ? { label, tone } : null, linked, installed })
  if (view.status !== 'ready') {
    if (view.status === 'loading') {
      return mk(name, t('settings.bots.discordStatus.checking', 'Checking'))
    }
    if (view.status === 'failed' && view.error === BOT_SLACK_DESKTOP_ERRORS.signedOut) {
      return { ...signedOutConnectorFace(), linked: false, installed: false }
    }
    const code = view.status === 'off' ? BOT_DISCORD_OFF : view.error
    return mk(
      botDiscordErrorMessage(code, hostName),
      t('settings.bots.discordStatus.unknown', 'Can’t check')
    )
  }
  const { accounts, guilds } = view.discord
  if (accounts.length === 0) {
    return mk(
      t('bots.discord.connection.unlinked', 'Link your Discord account to answer in {{server}}.', {
        server: name
      }),
      t('settings.bots.discordStatus.linkDiscord', 'Link Discord'),
      'attention'
    )
  }
  const live = guilds.find((e) => e.guildId === server.guildId)
  if (!live?.installed || !live.joined) {
    return mk(
      t('bots.discord.connection.notInstalled', 'Orca is not installed in {{server}}.', {
        server: name
      }),
      t('settings.bots.discordStatus.notInstalled', 'Not installed'),
      'attention',
      true
    )
  }
  const by = accounts[0]?.displayName || accounts[0]?.username
  return mk(
    by ? t('bots.discord.connection.installedBy', 'installed by {{name}}', { name: by }) : name,
    null,
    'neutral',
    true,
    true
  )
}

/** Counts non-Slack sharedAppWorkspaces against the 8-workspace limit (including Discord's DM row). */
export function discordWorkspaceCapInfo(
  bot: Pick<Bot, 'linear' | 'linearWorkspaces' | 'github' | 'discordServers'>,
  activeGitHubInstallations = 0
) {
  const limit = CONNECTOR_CLIENT_LIMITS.maxBotWorkspaces
  const n = botDiscordServers(bot).length
  const used =
    botLinearWorkspaces(bot).length +
    (n > 0 ? n + 1 : 0) +
    (bot.github ? activeGitHubInstallations : 0)
  const needed = n === 0 ? 2 : 1
  return { used, needed, limit, atCap: used + needed > limit }
}

export function withDiscordServer(
  servers: readonly BotDiscordServer[],
  server: BotDiscordServer
): BotDiscordServer[] {
  const clean = { guildId: server.guildId, guildName: server.guildName }
  return servers.some((e) => e.guildId === server.guildId)
    ? servers.map((e) => (e.guildId === server.guildId ? { ...e, ...clean } : e))
    : [...servers, clean]
}

export function findNewlyConnectedDiscordGuild(
  guilds: readonly ConnectorDiscordGuild[],
  knownGuildIds: ReadonlySet<string>,
  targetGuildId?: string
): ConnectorDiscordGuild | null {
  if (targetGuildId) {
    return guilds.find((e) => e.guildId === targetGuildId && e.installed && e.joined) ?? null
  }
  return (
    guilds
      .filter((e) => e.installed && e.joined && !knownGuildIds.has(e.guildId))
      .sort((a, b) => (b.connectedAt ?? 0) - (a.connectedAt ?? 0))[0] ?? null
  )
}

export function botDiscordSetupStep(
  view: BotDiscordView,
  connect: ConnectorConnectView,
  opts: {
    doneServer: BotDiscordServer | null
    atCap: boolean
    usedWorkspaces: number
    repairGuildId?: string
  }
): BotDiscordSetupStep {
  if (opts.doneServer) {
    return {
      kind: 'done',
      server: opts.doneServer,
      account: view.status === 'ready' ? (view.discord.accounts[0] ?? null) : null
    }
  }
  if (connect.status === 'waiting') {
    return { kind: 'waiting-link' }
  }
  if (view.status !== 'ready') {
    return view.status === 'loading'
      ? { kind: 'checking' }
      : { kind: 'failed', code: view.status === 'off' ? BOT_DISCORD_OFF : view.error }
  }
  if (!opts.repairGuildId && (!view.discord.allowed || opts.atCap)) {
    return view.discord.allowed
      ? { kind: 'cap', used: opts.usedWorkspaces, limit: CONNECTOR_CLIENT_LIMITS.maxBotWorkspaces }
      : { kind: 'failed', code: 'discord_not_allowed' }
  }
  const account = view.discord.accounts[0]
  return account
    ? { kind: 'install', state: view.discord, account }
    : {
        kind: 'link',
        state: view.discord,
        error: connect.status === 'failed' ? connect.error : null
      }
}
