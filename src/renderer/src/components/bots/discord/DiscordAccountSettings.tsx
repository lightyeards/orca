import React from 'react'
import { toast } from 'sonner'
import { isPairedWebClientWindow } from '@/app-shell/chrome/desktop-window-chrome'
import { SettingsSubsectionHeader } from '@/components/settings/form-controls/SettingsFormControls'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { useTranslate } from '@/i18n/use-translate'
import { useHostBots } from '@/lib/bot-catalog'
import { botDiscordCalls } from '@/lib/bot-connector-host-calls'
import { refreshBotDiscord, useBotDiscord } from '@/lib/bot-discord-state'
import { botDiscordServers, type Bot } from '../../../../../shared/bot-types'
import {
  discordGlobalDefaultBot,
  discordGuildDefaultBot
} from '../../../../../shared/connector-bot-discord-contract'
import type { ExecutionHostId } from '../../../../../shared/execution-host/execution-host'
import { useBotHostLabel } from '../use-bot-host-label'
import { botDiscordErrorMessage } from './bot-discord-copy'

const ASK_EACH_TIME = 'ask'

function DiscordDefaultBotPicker({
  hostId,
  bots,
  defaultBotId,
  guildId,
  userId,
  ariaLabel
}: {
  hostId: ExecutionHostId
  bots: readonly Bot[]
  defaultBotId: string | null
  guildId?: string
  userId?: string
  ariaLabel: string
}): React.JSX.Element {
  const t = useTranslate()
  const hostName = useBotHostLabel(hostId)
  const elsewhere =
    defaultBotId && !bots.some((bot) => bot.id === defaultBotId) ? defaultBotId : null

  const choose = async (value: string): Promise<void> => {
    const result = await botDiscordCalls(hostId).setDefaultBot({
      botId: value === ASK_EACH_TIME ? null : value,
      ...(guildId ? { guildId } : {}),
      ...(userId ? { userId } : {})
    })
    if (!result.ok) {
      toast.error(botDiscordErrorMessage(result.error, hostName))
    }
    await refreshBotDiscord(hostId)
  }

  return (
    <Select value={defaultBotId ?? ASK_EACH_TIME} onValueChange={(v) => void choose(v)}>
      <SelectTrigger size="sm" aria-label={ariaLabel} className="min-w-40">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ASK_EACH_TIME}>
          {t('bots.discord.account.askEachTime', 'Ask which bot')}
        </SelectItem>
        {bots.map((bot) => (
          <SelectItem key={bot.id} value={bot.id}>
            {bot.name}
          </SelectItem>
        ))}
        {elsewhere ? (
          <SelectItem value={elsewhere}>
            {t('bots.discord.account.otherComputer', 'A bot on another computer')}
          </SelectItem>
        ) : null}
      </SelectContent>
    </Select>
  )
}

/**
 * Settings › Bots › Discord: per-person default bot for direct messages/fallback and each connected
 * server. Hidden while Discord is off or unavailable for this account.
 */
export function DiscordAccountSettings({
  hostId,
  hostName
}: {
  hostId: ExecutionHostId
  hostName: string | null
}): React.JSX.Element | null {
  const t = useTranslate()
  const view = useBotDiscord(hostId)
  const hostBots = useHostBots(hostId)
  const discordBots = hostBots.filter((bot) => botDiscordServers(bot).length > 0)

  if (view.status === 'off' || view.status === 'loading') {
    return null
  }
  if (
    view.status === 'ready' &&
    !view.discord.allowed &&
    view.discord.accounts.length === 0 &&
    view.discord.guilds.length === 0
  ) {
    return null
  }
  if (view.status === 'failed' && discordBots.length === 0) {
    return null
  }

  const header = (
    <SettingsSubsectionHeader
      title={t('bots.discord.account.title', 'Discord')}
      description={
        hostName
          ? t(
              'bots.discord.account.descriptionOnHost',
              'Your personal default bot when you mention @Orca without naming one on {{host}}.',
              { host: hostName }
            )
          : t(
              'bots.discord.account.description',
              'Your personal default bot when you mention @Orca without naming one, per server and for direct messages.'
            )
      }
    />
  )

  if (view.status === 'failed') {
    return (
      <section className="space-y-3">
        {header}
        <div className="flex items-center gap-3">
          <p className="min-w-0 flex-1 text-sm text-muted-foreground">
            {botDiscordErrorMessage(view.error, hostName)}
          </p>
          <Button size="sm" variant="outline" onClick={() => void refreshBotDiscord(hostId)}>
            {t('bots.discord.setup.retry', 'Try again')}
          </Button>
        </div>
      </section>
    )
  }

  const { accounts, guilds } = view.discord
  const primaryAccount = accounts[0]
  const connectedGuilds = guilds.filter((guild) => guild.installed && guild.joined)
  const globalDefault = discordGlobalDefaultBot(view.discord, primaryAccount?.userId)

  return (
    <section className="space-y-3">
      {header}
      {primaryAccount ? (
        <div className="divide-y divide-border rounded-md border border-border">
          <div className="flex items-center gap-3 px-3 py-2">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">
                {t('bots.discord.account.dmAndFallback', 'Direct messages and fallback')}
              </p>
              <p className="truncate text-xs text-muted-foreground">
                {t('bots.discord.account.linkedAs', 'Linked as @{{username}}', {
                  username: primaryAccount.username
                })}
              </p>
            </div>
            <DiscordDefaultBotPicker
              hostId={hostId}
              bots={discordBots}
              defaultBotId={globalDefault}
              userId={primaryAccount.userId}
              ariaLabel={t(
                'bots.discord.account.globalDefaultLabel',
                'Your default bot for direct messages and fallback'
              )}
            />
          </div>
          {connectedGuilds.map((guild) => {
            const serverBots = discordBots.filter((bot) =>
              botDiscordServers(bot).some((entry) => entry.guildId === guild.guildId)
            )
            return (
              <div key={guild.guildId} className="flex items-center gap-3 px-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{guild.name}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {t('bots.discord.account.yourDefaultHere', 'Your default in this server')}
                  </p>
                </div>
                <DiscordDefaultBotPicker
                  hostId={hostId}
                  bots={serverBots}
                  defaultBotId={discordGuildDefaultBot(guild, primaryAccount.userId)}
                  guildId={guild.guildId}
                  userId={primaryAccount.userId}
                  ariaLabel={t(
                    'bots.discord.account.serverDefaultLabel',
                    'Your default bot in {{server}}',
                    { server: guild.name }
                  )}
                />
              </div>
            )
          })}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">
          {isPairedWebClientWindow()
            ? t(
                'bots.discord.account.linkFromApp',
                'Link Discord from Orca on a computer paired to {{host}}.',
                { host: hostName ?? '' }
              )
            : t(
                'bots.discord.account.unlinked',
                'Add Discord from a bot’s Connectors or Settings › Accounts › Linked accounts to link your account.'
              )}
        </p>
      )}
    </section>
  )
}
