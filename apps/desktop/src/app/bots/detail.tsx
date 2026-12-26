import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { Button } from '@/components/ui/button'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { Textarea } from '@/components/ui/textarea'
import { useI18n } from '@/i18n'
import { errorText } from '@/lib/error-text'
import { relativeTime } from '@/lib/time'
import { formatBotCost, type JettsBot } from '@/store/bots'
import { askConfirm } from '@/store/confirm'
import { notifyError } from '@/store/notifications'

import { useGatewayRequest } from '../gateway/hooks/use-gateway-request'
import { PanelPill } from '../overlays/panel'

import { BotAccounts } from './accounts'
import { JobIdeas } from './jobs'
import { LiveBrowser } from './live-browser'
import { BotNotes } from './notes'
import { BotRoutines } from './routines'
import { BotSettings } from './settings'
import { TeachButton } from './teach'

const TABS = ['overview', 'accounts', 'notes', 'routines', 'settings'] as const

type BotTab = (typeof TABS)[number]

export interface BotDetailData {
  limit: number
  notes: string[]
  replies: { at: number; text: string }[]
}

interface BotDetailProps {
  bot: JettsBot
  initialTab: BotTab
  markWorking: (id: string) => void
  onChanged: () => void
  onOpenChat: () => void
  profile: string
}

export function BotDetail({ bot, initialTab, markWorking, onChanged, onOpenChat, profile }: BotDetailProps) {
  const { t } = useI18n()
  const b = t.bots
  const d = t.botDesk
  const { requestGateway } = useGatewayRequest()
  const queryClient = useQueryClient()
  const [tab, setTab] = useState<BotTab>(initialTab)
  const [task, setTask] = useState('')
  const status = bot.status ?? 'idle'
  const scope = { id: bot.id, profile }

  const detail = useQuery({
    // `status` is part of the key so a finished task brings its report in.
    queryKey: ['bot-detail', profile, bot.id, status],
    queryFn: () => requestGateway<BotDetailData>('bots.detail', scope),
    placeholderData: previous => previous,
    staleTime: 0
  })

  const assign = useMutation({
    mutationFn: (text: string) => requestGateway('bots.assign', { ...scope, task: text }),
    onError: error => notifyError(error, b.assignFailed),
    onSuccess: (_, text) => {
      setTask(current => (current === text ? '' : current))
      markWorking(bot.id)
      onChanged()
    }
  })

  const stop = useMutation({
    mutationFn: () => requestGateway('bots.stop', scope),
    onError: error => notifyError(error, d.stopFailed),
    onSettled: onChanged
  })

  const caption = [bot.model, bot.usage?.tokens ? b.usageThisWeek(formatBotCost(bot.usage.cost_usd_week)) : '']
    .filter(Boolean)
    .join(', ')

  return (
    <div className="grid gap-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid min-w-0 gap-0.5">
          <h2 className="flex flex-wrap items-center gap-2 text-lg font-medium text-(--ui-text-primary)">
            {bot.name}
            {bot.watching && <PanelPill>{b.watchingPill}</PanelPill>}
            {status !== 'idle' && (
              <PanelPill tone={status === 'needs_you' ? 'warn' : 'good'}>{b.status[status]}</PanelPill>
            )}
          </h2>
          {caption && <p className="text-xs text-(--ui-text-tertiary)">{caption}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <TeachButton bot={bot} onChanged={onChanged} profile={profile} />
          <Button onClick={onOpenChat} size="sm" variant="outline">
            {bot.session_id ? b.open : b.start}
          </Button>
        </div>
      </header>

      <form
        className="grid gap-2 rounded-xl border border-(--ui-stroke-secondary) bg-(--ui-bg-elevated) p-3"
        onSubmit={event => {
          event.preventDefault()

          if (task.trim() && !assign.isPending) {
            assign.mutate(task)
          }
        }}
      >
        <Textarea
          aria-label={b.giveTaskTitle(bot.name)}
          className="border-0 bg-transparent p-0 shadow-none focus-visible:ring-0"
          onChange={event => setTask(event.target.value)}
          onKeyDown={event => {
            if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
              event.currentTarget.form?.requestSubmit()
            }
          }}
          placeholder={d.taskPlaceholder(bot.name)}
          rows={2}
          value={task}
        />
        {!task && <JobIdeas accounts={bot.accounts ?? []} onPick={setTask} />}
        <div className="flex items-center justify-end gap-2">
          <p className="min-w-0 flex-1 text-xs text-(--ui-text-tertiary)">
            {status === 'idle' ? d.taskHint : d.queueHint}
          </p>
          {status !== 'idle' && (
            <Button disabled={stop.isPending} onClick={() => stop.mutate()} size="sm" type="button" variant="outline">
              {d.stop}
            </Button>
          )}
          <Button disabled={!task.trim() || assign.isPending} size="sm" type="submit">
            {b.assign}
          </Button>
        </div>
      </form>

      <LiveBrowser bot={bot} onChanged={onChanged} profile={profile} />

      <SegmentedControl onChange={setTab} options={TABS.map(id => ({ id, label: d.tabs[id] }))} value={tab} />

      {tab === 'overview' && (
        <div className="grid gap-5">
          <section className="grid gap-1.5">
            <h3 className="text-sm font-medium">{b.roleLabel}</h3>
            <p className="max-w-prose whitespace-pre-wrap text-sm leading-6 text-(--ui-text-secondary)">{bot.role}</p>
          </section>
          <section className="grid gap-2">
            <h3 className="text-sm font-medium">{d.latest}</h3>
            {detail.error ? (
              <p className="text-xs text-destructive">{errorText(detail.error)}</p>
            ) : detail.data?.replies.length ? (
              <ul className="grid divide-y divide-(--ui-stroke-tertiary)">
                {detail.data.replies.map(reply => (
                  <li className="grid gap-1 py-3 first:pt-0" key={reply.at}>
                    <p className="line-clamp-5 whitespace-pre-wrap text-sm leading-6 text-(--ui-text-secondary)">
                      {reply.text}
                    </p>
                    <span className="text-xs text-(--ui-text-tertiary)">{relativeTime(reply.at * 1000)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              detail.data && <p className="text-sm text-(--ui-text-tertiary)">{d.noReplies}</p>
            )}
          </section>
        </div>
      )}
      {tab === 'accounts' && (
        <BotAccounts bot={bot} onChanged={onChanged} onTask={text => assign.mutate(text)} profile={profile} />
      )}
      {tab === 'notes' &&
        (detail.data ? (
          <BotNotes
            data={detail.data}
            // A saved or newly learned list restarts the editor from the truth.
            key={detail.data.notes.join('\n')}
            onSave={async notes => {
              await requestGateway('bots.save_notes', { ...scope, expected: detail.data?.notes, notes })
              await queryClient.invalidateQueries({ queryKey: ['bot-detail', profile, bot.id] })
            }}
          />
        ) : (
          detail.error && <p className="text-xs text-destructive">{errorText(detail.error)}</p>
        ))}
      {tab === 'routines' && <BotRoutines bot={bot} profile={profile} />}
      {tab === 'settings' && (
        <BotSettings
          bot={bot}
          onChanged={onChanged}
          onRemove={() =>
            askConfirm({
              confirmLabel: b.remove,
              description: b.removeHint(bot.name),
              onConfirm: async () => {
                await requestGateway('bots.remove', scope)
                onChanged()
              },
              title: b.removeTitle
            })
          }
          profile={profile}
        />
      )}
    </div>
  )
}
