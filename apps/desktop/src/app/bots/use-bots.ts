import { useStore } from '@nanostores/react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'

import { useI18n } from '@/i18n'
import { $newChatBot, botsNeedingNotice, type JettsBot } from '@/store/bots'
import { notify } from '@/store/notifications'
import { $activeGatewayProfile, normalizeProfileKey } from '@/store/profile'
import { $gatewayState } from '@/store/session'

import { useGatewayRequest } from '../gateway/hooks/use-gateway-request'
import { openSession } from '../open-session'
import { NEW_CHAT_ROUTE } from '../routes'

const BUSY_REFRESH_MS = 3000

/** The roster, shared by the Bots page and `BotNotices`. */
export function useBots() {
  const { t } = useI18n()
  const b = t.bots
  const navigate = useNavigate()
  const { requestGateway } = useGatewayRequest()
  const queryClient = useQueryClient()
  const connected = useStore($gatewayState) === 'open'
  const profile = normalizeProfileKey(useStore($activeGatewayProfile))
  const queryKey = ['bots', profile] as const

  const openBot = (bot: JettsBot) => {
    if (bot.session_id) {
      openSession(bot.session_id, navigate)

      return
    }

    // First chat: the next message creates the session as this bot's thread.
    $newChatBot.set({ id: bot.id, name: bot.name })
    navigate(NEW_CHAT_ROUTE)
  }

  const bots = useQuery({
    queryKey,
    queryFn: async () => {
      const next = await requestGateway<{ bots: JettsBot[] }>('bots.list', { profile })
      // Compare with the cached list so only real transitions notify; the
      // first load has nothing cached and stays quiet.
      const previous = queryClient.getQueryData<{ bots: JettsBot[] }>(queryKey)

      if (previous) {
        const seen = new Map(previous.bots.map(bot => [bot.id, bot.status ?? 'idle']))

        for (const { bot, status } of botsNeedingNotice(seen, next.bots)) {
          notify({
            kind: status === 'needs_you' ? 'warning' : 'success',
            title: bot.name,
            message: status === 'needs_you' ? b.needsYou(bot.name) : b.finished(bot.name),
            action: { label: b.open, onClick: () => openBot(bot) }
          })
        }
      }

      return next
    },
    enabled: connected,
    // Poll only while a bot is busy; idle rosters stay quiet.
    refetchInterval: query =>
      query.state.data?.bots.some(bot => (bot.status ?? 'idle') !== 'idle') ? BUSY_REFRESH_MS : false
  })

  return {
    bots,
    connected,
    openBot,
    profile,
    refresh: () => queryClient.invalidateQueries({ queryKey: ['bots', profile] }),
    /** A task that finishes before the next poll must still notify. */
    markWorking: (id: string) =>
      queryClient.setQueryData<{ bots: JettsBot[] }>(queryKey, current =>
        current ? { bots: current.bots.map(bot => (bot.id === id ? { ...bot, status: 'working' } : bot)) } : current
      )
  }
}

/** Mounted once at the shell root, so "finished" and "needs you" arrive
 *  whatever page is open. */
export function BotNotices() {
  useBots()

  return null
}
