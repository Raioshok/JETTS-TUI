import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { Button } from '@/components/ui/button'
import { useI18n } from '@/i18n'
import { errorText } from '@/lib/error-text'
import type { BotSite, JettsBot } from '@/store/bots'
import { askConfirm } from '@/store/confirm'
import { notifyError } from '@/store/notifications'

import { useGatewayRequest } from '../gateway/hooks/use-gateway-request'

import { AccountPicker } from './account-picker'
import { SiteIcon } from './site-icon'

interface BotAccount extends BotSite {
  /** Its official API is set up; null when there is nothing to check. */
  api: boolean | null
  /** null when the site gives no reliable sign. */
  signed_in: boolean | null
  skill: null | string
  strict: boolean
}

interface BotAccountsProps {
  bot: JettsBot
  onChanged: () => void
  /** Hand the Bot a task, as the box above the tabs does. */
  onTask: (task: string) => void
  profile: string
}

/** Where the Bot works: sign it in to sites in its own browser. */
export function BotAccounts({ bot, onChanged, onTask, profile }: BotAccountsProps) {
  const { t } = useI18n()
  const a = t.botDesk.accounts
  const { requestGateway } = useGatewayRequest()
  const queryClient = useQueryClient()
  const scope = { id: bot.id, profile }
  const picked = bot.accounts ?? []
  const [adding, setAdding] = useState(picked.length === 0)

  const status = useQuery({
    queryKey: ['bot-accounts', profile, bot.id, picked.join()],
    queryFn: () => requestGateway<{ accounts: BotAccount[]; window_open: boolean }>('bots.accounts', scope),
    placeholderData: previous => previous,
    // The user signs in outside this window; notice when they close it.
    refetchInterval: query => (query.state.data?.window_open ? 2000 : false),
    staleTime: 0
  })

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['bot-accounts', profile, bot.id] })

  const save = useMutation({
    mutationFn: (accounts: string[]) => requestGateway('bots.update', { ...scope, accounts }),
    onError: error => notifyError(error, t.bots.saveFailed),
    onSuccess: onChanged
  })

  const open = useMutation({
    mutationFn: (account: string) => requestGateway('bots.open_browser', { ...scope, account }),
    onError: error => notifyError(error, a.openFailed),
    onSettled: refresh
  })

  const remove = (account: BotAccount) =>
    askConfirm({
      confirmLabel: t.common.remove,
      description: a.removeHint(bot.name, account.name),
      onConfirm: async () => void (await save.mutateAsync(picked.filter(id => id !== account.id)).catch(() => undefined)),
      title: a.removeTitle(account.name)
    })

  return (
    <div className="grid gap-4">
      <p className="max-w-prose text-sm leading-6 text-(--ui-text-secondary)">{a.hint(bot.name)}</p>
      {status.data?.window_open && (
        <p className="rounded-md bg-(--ui-bg-tertiary) px-3 py-2 text-sm text-(--ui-text-primary)" role="status">
          {a.windowOpen}
        </p>
      )}
      {status.error && <p className="text-xs text-destructive">{errorText(status.error)}</p>}
      {picked.length > 0 && (
        <ul className="grid divide-y divide-(--ui-stroke-tertiary)">
          {(status.data?.accounts ?? []).map(account => (
            <li className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3 first:pt-0" key={account.id}>
              <SiteIcon name={account.name} url={account.url} />
              <div className="grid min-w-0 flex-1 basis-56 gap-0.5">
                <span className="text-sm">{account.name}</span>
                <span className="text-xs leading-5 text-(--ui-text-tertiary)">
                  {[
                    account.signed_in ? a.signedIn : account.signed_in === false ? a.signedOut : a.unknown,
                    account.api && a.apiReady,
                    account.strict && a.strict
                  ]
                    .filter(Boolean)
                    .join('. ')}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                {account.api === false && account.skill && (
                  <Button
                    onClick={() => onTask(a.apiTask(account.name, account.skill ?? ''))}
                    size="sm"
                    title={a.apiHint}
                    variant="ghost"
                  >
                    {a.apiSetup}
                  </Button>
                )}
                <Button
                  aria-label={`${account.signed_in === false ? a.signIn : a.open} ${account.name}`}
                  disabled={open.isPending}
                  onClick={() => open.mutate(account.id)}
                  size="sm"
                  variant={account.signed_in === false ? 'secondary' : 'ghost'}
                >
                  {account.signed_in === false ? a.signIn : a.open}
                </Button>
                <Button
                  aria-label={`${t.common.remove} ${account.name}`}
                  disabled={save.isPending}
                  onClick={() => remove(account)}
                  size="sm"
                  variant="ghost"
                >
                  {t.common.remove}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {adding ? (
        <section className="grid gap-2">
          <h3 className="text-sm font-medium">{a.pick}</h3>
          <AccountPicker disabled={save.isPending} onChange={accounts => save.mutate(accounts)} value={picked} />
        </section>
      ) : (
        <Button className="w-fit" onClick={() => setAdding(true)} size="sm" variant="outline">
          {a.add}
        </Button>
      )}
    </div>
  )
}
