import { useMutation, useQuery } from '@tanstack/react-query'

import { Button } from '@/components/ui/button'
import { useI18n } from '@/i18n'
import type { JettsBot } from '@/store/bots'
import { notifyError } from '@/store/notifications'

import { useGatewayRequest } from '../gateway/hooks/use-gateway-request'

interface BrowserView {
  image: string
  title: string
  url: string
}

/** The page a working Bot is on, with a way to take it over. Nothing while it isn't browsing. */
export function LiveBrowser({ bot, onChanged, profile }: { bot: JettsBot; onChanged: () => void; profile: string }) {
  const { t } = useI18n()
  const l = t.botDesk.live
  const { requestGateway } = useGatewayRequest()
  const scope = { id: bot.id, profile }
  const working = (bot.status ?? 'idle') !== 'idle'

  const live = useQuery({
    queryKey: ['bot-browser', profile, bot.id],
    queryFn: () => requestGateway<{ view: BrowserView | null }>('bots.browser', scope),
    enabled: working,
    refetchInterval: 2000,
    // Yesterday's page must not flash up when the next task starts.
    gcTime: 0,
    retry: false
  })

  const takeOver = useMutation({
    mutationFn: async (url: string) => {
      await requestGateway('bots.stop', scope)
      await requestGateway('bots.open_browser', { ...scope, url })
    },
    onError: error => notifyError(error, t.botDesk.accounts.openFailed),
    onSettled: onChanged
  })

  const view = working ? live.data?.view : null

  if (!view || !/^https?:/.test(view.url)) {
    return null
  }

  return (
    <section className="overflow-hidden rounded-xl border border-(--ui-stroke-secondary)">
      <header className="flex items-center gap-3 border-b border-(--ui-stroke-tertiary) bg-(--ui-bg-elevated) px-3 py-2">
        <div className="grid min-w-0 flex-1">
          <span className="truncate text-sm">{view.title || view.url}</span>
          <span className="truncate text-xs text-(--ui-text-tertiary)">{new URL(view.url).hostname}</span>
        </div>
        <Button
          disabled={takeOver.isPending}
          onClick={() => takeOver.mutate(view.url)}
          size="sm"
          title={l.takeOverHint}
          variant="secondary"
        >
          {l.takeOver}
        </Button>
      </header>
      <img alt={l.alt(bot.name, view.title || view.url)} className="block max-h-96 w-full object-cover object-top" src={view.image} />
    </section>
  )
}
