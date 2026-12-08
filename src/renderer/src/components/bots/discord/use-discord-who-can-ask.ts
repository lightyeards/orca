import { useEffect, useMemo, useState } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { botDiscordCalls } from '@/lib/bot-connector-host-calls'
import { useBotDiscordRead } from '@/lib/bot-discord-state'
import { discordMembersOf, type BotDiscordServer } from '../../../../../shared/bot-types'
import type {
  ConnectorDiscordPeopleResponse,
  ConnectorDiscordRole
} from '../../../../../shared/connector-bot-discord-contract'
import { CONNECTOR_CLIENT_LIMITS } from '../../../../../shared/connectors/connector-cloud-contract'
import type { ExecutionHostId } from '../../../../../shared/execution-host/execution-host'
import type { BotWhoCanAskFound, BotWhoCanAskService } from '../BotWhoCanAskList'
import { useBotHostLabel } from '../use-bot-host-label'
import { botDiscordErrorMessage } from './bot-discord-copy'

const isEveryoneRole = (
  role: Pick<ConnectorDiscordRole, 'id' | 'name'>,
  guildId: string
): boolean =>
  role.id === `&${guildId}` || role.id === guildId || role.name.trim().toLowerCase() === '@everyone'

/** Maps Discord roles + seen people into picker entries, always excluding @everyone. */
export function mapDiscordPeopleToFound(
  guildId: string,
  response: ConnectorDiscordPeopleResponse
): BotWhoCanAskFound {
  const roles = response.roles
    .filter((role) => !isEveryoneRole(role, guildId))
    .sort((a, b) => b.position - a.position)
    .map((role) => ({
      id: role.id.startsWith('&') ? role.id : `&${role.id}`,
      name: role.name.startsWith('@') ? role.name : `@${role.name}`,
      role: true as const,
      color: role.color
    }))
  const people = response.people.map((person) => ({
    id: person.id,
    name: person.name || person.handle || person.id,
    ...(person.handle ? { handle: person.handle } : {}),
    ...(person.avatarUrl ? { avatarUrl: person.avatarUrl } : {})
  }))
  return { members: [...roles, ...people], complete: response.complete }
}

/** Resolves live role color and deleted-role state once live server roles have loaded. */
export function discordRoleMeta(
  memberId: string,
  liveRoles: readonly ConnectorDiscordRole[] | null
): { color?: number; deleted?: boolean } {
  if (liveRoles === null) {
    return {}
  }
  const normalized = memberId.startsWith('&') ? memberId : `&${memberId}`
  const live = liveRoles.find((role) => role.id === normalized || `&${role.id}` === normalized)
  return live ? { color: live.color, deleted: false } : { deleted: true }
}

export function useDiscordWhoCanAsk(
  hostId: ExecutionHostId,
  server: BotDiscordServer,
  ready: boolean
): BotWhoCanAskService {
  const t = useTranslate()
  const hostName = useBotHostLabel(hostId)
  const { guildId } = server
  const place = server.guildName || guildId
  const view = useBotDiscordRead(hostId)
  const account = view.status === 'ready' ? view.discord.accounts[0] : undefined
  const ownerId = account?.userId ?? null
  const ownerName = account ? account.displayName || account.username : null
  const [liveRoles, setLiveRoles] = useState<readonly ConnectorDiscordRole[] | null>(null)

  useEffect(() => {
    if (!ready) {
      setLiveRoles(null)
      return
    }
    let active = true
    void botDiscordCalls(hostId)
      .people({ guildId, query: '' })
      .then((res) => {
        if (active && res.ok) {
          setLiveRoles(res.value.roles.filter((role) => !isEveryoneRole(role, guildId)))
        }
      })
    return () => {
      active = false
    }
  }, [hostId, guildId, ready])

  return useMemo(
    (): BotWhoCanAskService => ({
      listed: (members) => discordMembersOf(members, guildId),
      stamp: { source: 'discord', workspaceId: guildId },
      max: CONNECTOR_CLIENT_LIMITS.maxBotWorkspaceMembers,
      search: async (query) => {
        const res = await botDiscordCalls(hostId).people({ guildId, query })
        if (!res.ok) {
          return res
        }
        if (query === '') {
          setLiveRoles(res.value.roles.filter((role) => !isEveryoneRole(role, guildId)))
        }
        return { ok: true, value: mapDiscordPeopleToFound(guildId, res.value) }
      },
      errorMessage: (code) => botDiscordErrorMessage(code, hostName),
      searchPlaceholder: t(
        'bots.discord.whoCanAsk.searchIn',
        'Search Discord roles or people in {{server}}',
        { server: place }
      ),
      rolesHeading: t('bots.discord.whoCanAsk.rolesHeading', 'Discord roles'),
      peopleHeading: t('bots.discord.whoCanAsk.peopleIn', 'Seen in {{server}}', { server: place }),
      addLabel: t('bots.discord.whoCanAsk.add', 'Add people or Discord roles'),
      roleMeta: (memberId) => discordRoleMeta(memberId, liveRoles),
      noMatch: (query) => ({
        title: t('bots.discord.whoCanAsk.noMatch', 'No role or person matching “{{query}}”', {
          query
        }),
        detail: t(
          'bots.discord.whoCanAsk.noMatchDetail',
          'Discord roles and people Orca has seen in {{server}} can be added. Anyone else gets a reply to ask you.',
          { server: place }
        )
      }),
      ownerId,
      ownerName,
      kind: 'discord',
      connector: 'Discord',
      workspace: place,
      outsiders: ready
        ? t(
            'bots.discord.whoCanAsk.outsiders',
            'Everyone else in {{server}} gets a reply to ask you.',
            { server: place }
          )
        : null,
      notYet: t(
        'bots.discord.whoCanAsk.needsSetup',
        'Finish setup to link Discord and install Orca in {{server}}, then pick roles or people here.',
        { server: place }
      ),
      accessRequests: null
    }),
    [hostId, hostName, guildId, place, ready, ownerId, ownerName, liveRoles, t]
  )
}
