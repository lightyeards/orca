import React, { useState } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { useBotDiscord } from '@/lib/bot-discord-state'
import type { Bot, BotDiscordServer } from '../../../../../shared/bot-types'
import { BotAppBrandLogo } from '../apps/BotAppBrandLogo'
import { BotConnectorPageSections } from '../bot-connector-page'
import { BotConnectorRowFrame } from '../BotConnectorRow'
import type { BotConnectorTitle } from '../bot-connector-titles'
import { useBotHostLabel } from '../use-bot-host-label'
import { discordCardFace } from './discord-setup-step'
import { BotDiscordSetupDialog } from './BotDiscordSetupDialog'
import { DISCORD } from './BotDiscordSetupFlow'

type Props = { bot: Bot; server: BotDiscordServer; title: BotConnectorTitle }

export function BotDiscordCard({ bot, server, title }: Props): React.JSX.Element {
  const t = useTranslate()
  const view = useBotDiscord(bot.hostId)
  const face = discordCardFace(server, view, useBotHostLabel(bot.hostId))
  const [open, setOpen] = useState(false)
  const fix =
    face.status?.tone === 'attention'
      ? {
          label: t('bots.discord.connection.finishSetup', 'Finish setup'),
          onClick: () => setOpen(true)
        }
      : null
  return (
    <BotConnectorRowFrame
      icon={null}
      logo={<BotAppBrandLogo app={DISCORD} />}
      name={title}
      description={face.description}
      status={face.status}
      checking={view.status === 'loading'}
      fix={fix}
    >
      <BotConnectorPageSections.Provider value={false}>
        <BotDiscordSetupDialog
          bot={bot}
          guildId={server.guildId}
          open={open}
          onOpenChange={setOpen}
        />
      </BotConnectorPageSections.Provider>
    </BotConnectorRowFrame>
  )
}
