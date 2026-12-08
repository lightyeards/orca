import React, { useState } from 'react'
import { toast } from 'sonner'
import { useConfirmationDialog } from '@/components/dismiss/confirmation/confirmation-dialog-context'
import { useTranslate } from '@/i18n/use-translate'
import { updateBot, useHostBots } from '@/lib/bot-catalog'
import { botDiscordCalls } from '@/lib/bot-connector-host-calls'
import { refreshBotDiscord, useBotDiscord, type BotDiscordView } from '@/lib/bot-discord-state'
import {
  botDiscordServers,
  botMemberSource,
  type Bot,
  type BotDiscordServer
} from '../../../../../shared/bot-types'
import { discordGuildDefaultBot } from '../../../../../shared/connector-bot-discord-contract'
import { connectorAddAccessLabel } from '../bot-connectors'
import { BotConnectorRow } from '../BotConnectorRow'
import { BotConnectorSection } from '../bot-connector-people'
import type { BotConnectorTitle } from '../bot-connector-titles'
import { BotHowToAsk } from '../BotHowToAsk'
import { botErrorMessage } from '../bot-presentation'
import { BotWhoCanAskInsetList } from '../BotWhoCanAskInsetList'
import type { BotWhoCanAskService } from '../BotWhoCanAskList'
import { useConnectorSetup } from '../ConnectorSetupDialogs'
import { useBotHostLabel } from '../use-bot-host-label'
import { botDiscordErrorMessage, discordHowToAsk } from './bot-discord-copy'
import { BotDiscordSetupDialog } from './BotDiscordSetupDialog'
import { DISCORD } from './BotDiscordSetupFlow'
import { discordCardFace, type DiscordCardFace } from './discord-setup-step'
import { useDiscordWhoCanAsk } from './use-discord-who-can-ask'

/** Removes `guildId` from `bot` and disconnects the server from the account only if no other bot uses it. */
export async function removeDiscordServerFromBot(opts: {
  bot: Bot
  hostBots: readonly Bot[]
  guildId: string
  saveBot: (
    bot: Bot,
    updates: { discordServers: BotDiscordServer[]; members: Bot['members'] }
  ) => Promise<unknown>
  disconnectGuild: (guildId: string) => Promise<{ ok: true } | { ok: false; error: string }>
  refresh: () => Promise<unknown>
}): Promise<{ disconnected: boolean; error: string | null }> {
  const { bot, hostBots, guildId, saveBot, disconnectGuild, refresh } = opts
  await saveBot(bot, {
    discordServers: botDiscordServers(bot).filter((entry) => entry.guildId !== guildId),
    members: bot.members.filter(
      (member) => botMemberSource(member) !== 'discord' || member.workspaceId !== guildId
    )
  })
  const othersRemain = hostBots.some(
    (other) => other.id !== bot.id && botDiscordServers(other).some((e) => e.guildId === guildId)
  )
  if (othersRemain) {
    return { disconnected: false, error: null }
  }
  const res = await disconnectGuild(guildId)
  await refresh()
  if (!res.ok && res.error !== 'not_connected') {
    return { disconnected: false, error: res.error }
  }
  return { disconnected: true, error: null }
}

/** One Discord server row's state and its people/roles, for the row and for Who can ask. */
export function useDiscordCard(
  bot: Bot,
  server: BotDiscordServer
): { view: BotDiscordView; face: DiscordCardFace; people: BotWhoCanAskService } {
  const view = useBotDiscord(bot.hostId)
  const hostName = useBotHostLabel(bot.hostId)
  const face = discordCardFace(server, view, hostName)
  const people = useDiscordWhoCanAsk(bot.hostId, server, face.linked && face.installed)
  return { view, face, people }
}

export function BotDiscordCard({
  bot,
  server,
  title,
  defaultOpen
}: {
  bot: Bot
  server: BotDiscordServer
  title?: BotConnectorTitle
  defaultOpen?: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const confirm = useConfirmationDialog()
  const hostName = useBotHostLabel(bot.hostId)
  const hostBots = useHostBots(bot.hostId)
  const { view, face, people } = useDiscordCard(bot, server)
  const [setupOpen, setSetupOpen] = useState(false)
  const addAccess = useConnectorSetup(bot)
  const place = server.guildName || server.guildId
  const otherBotsOnServer = hostBots.some(
    (other) =>
      other.id !== bot.id && botDiscordServers(other).some((e) => e.guildId === server.guildId)
  )

  const liveGuild =
    view.status === 'ready'
      ? view.discord.guilds.find((entry) => entry.guildId === server.guildId)
      : undefined
  const defaultBotId = liveGuild
    ? discordGuildDefaultBot(
        liveGuild,
        view.status === 'ready' ? view.discord.accounts[0]?.userId : undefined
      )
    : null
  const defaultBotName = defaultBotId
    ? (hostBots.find((candidate) => candidate.id === defaultBotId)?.name ?? null)
    : null
  const description =
    face.installed && defaultBotName
      ? `${face.description} · ${t('bots.discord.connection.yourDefaultHere', 'Your default here: {{name}}', { name: defaultBotName })}`
      : face.description

  const remove = async (): Promise<void> => {
    const confirmed = await confirm({
      title: t('bots.slack.connection.removeFromTitle', 'Remove {{name}} from {{place}}?', {
        name: bot.name,
        place
      }),
      description: otherBotsOnServer
        ? t(
            'bots.discord.connection.removeSharedNote',
            'People in {{server}} can no longer ask {{name}}, and its Discord people and roles here are cleared. Your other bots in {{server}} stay connected.',
            { server: place, name: bot.name }
          )
        : t(
            'bots.discord.connection.removeLastNote',
            'People in {{server}} can no longer ask {{name}}, and its Discord people and roles here are cleared. Orca disconnects {{server}} from your account and stays in Discord if another Orca account still uses it.',
            { server: place, name: bot.name }
          ),
      confirmLabel: t('bots.discord.connection.removeConfirm', 'Remove'),
      confirmVariant: 'destructive'
    })
    if (!confirmed) {
      return
    }
    try {
      const result = await removeDiscordServerFromBot({
        bot,
        hostBots,
        guildId: server.guildId,
        saveBot: updateBot,
        disconnectGuild: (guildId) => botDiscordCalls(bot.hostId).disconnect({ guildId }),
        refresh: () => refreshBotDiscord(bot.hostId)
      })
      if (result.error) {
        toast.error(botDiscordErrorMessage(result.error, hostName))
      }
    } catch (error: unknown) {
      toast.error(botErrorMessage(error))
    }
  }

  const canAddServer = view.status === 'ready' && view.discord.allowed
  return (
    <BotConnectorRow
      connector={DISCORD}
      name={title ?? 'Discord'}
      description={description}
      status={face.status}
      checking={view.status === 'loading'}
      fix={
        face.status?.tone === 'attention'
          ? {
              label: t('bots.discord.connection.finishSetup', 'Finish setup'),
              onClick: () => setSetupOpen(true)
            }
          : null
      }
      bot={bot}
      howToAsk={discordHowToAsk(bot)}
      people={people}
      defaultOpen={defaultOpen}
      add={
        canAddServer
          ? { label: connectorAddAccessLabel('discord'), onClick: () => addAccess.start('discord') }
          : undefined
      }
      remove={{
        label: t('bots.connector.removeFrom', 'Remove from {{place}}…', { place }),
        onSelect: () => void remove()
      }}
      body={
        <>
          <BotConnectorSection title={t('bots.connector.howToAsk', 'How to ask')}>
            <p className="mb-3 text-xs leading-5 text-muted-foreground">
              <BotHowToAsk text={discordHowToAsk(bot)} />
            </p>
          </BotConnectorSection>
          <BotWhoCanAskInsetList bot={bot} service={people} />
        </>
      }
    >
      <BotDiscordSetupDialog
        bot={bot}
        guildId={server.guildId}
        open={setupOpen}
        onOpenChange={setSetupOpen}
      />
      {addAccess.dialogs}
    </BotConnectorRow>
  )
}
