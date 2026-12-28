import { useState } from 'react'

import { PageLoader } from '@/components/page-loader'
import { Button } from '@/components/ui/button'
import { ErrorState } from '@/components/ui/error-state'
import { useI18n } from '@/i18n'
import { errorText } from '@/lib/error-text'

import { useRefreshHotkey } from '../hooks/use-refresh-hotkey'
import { Panel, PanelBody, PanelHeader, PanelList, PanelListRow } from '../overlays/panel'

import { BotsComputer } from './computer'
import { CreateBotDialog } from './create'
import { BotDetail } from './detail'
import { BotGlyph } from './glyph'
import { useBots } from './use-bots'

export function BotsView() {
  const { t } = useI18n()
  const b = t.bots
  const { bots, connected, markWorking, openBot, profile, refresh } = useBots()
  const [creating, setCreating] = useState<null | string>(null)
  const [createdId, setCreatedId] = useState<null | string>(null)
  const [selectedId, setSelectedId] = useState<null | string>(null)

  useRefreshHotkey(() => void refresh())

  const list = bots.data?.bots
  const selected = list?.find(bot => bot.id === selectedId) ?? list?.[0]

  return (
    <Panel>
      <PanelHeader
        actions={
          list && (
            <Button onClick={() => setCreating('')} size="sm">
              {b.newBot}
            </Button>
          )
        }
        subtitle={b.subtitle}
        title={b.title}
      />
      {!list && bots.isError ? (
        <ErrorState className="m-auto max-w-md" description={errorText(bots.error)} title={b.loadFailed}>
          <Button className="mx-auto" onClick={() => void bots.refetch()} size="sm" variant="outline">
            {b.retry}
          </Button>
        </ErrorState>
      ) : !list ? (
        <PageLoader />
      ) : !selected ? (
        <BotTemplates onPick={setCreating} />
      ) : (
        <PanelBody className="phone:block phone:space-y-4 phone:overflow-y-auto">
          <PanelList>
            {list.map(bot => (
              <PanelListRow
                active={bot.id === selected.id}
                key={bot.id}
                lead={<BotGlyph bot={bot} />}
                meta={bot.status && bot.status !== 'idle' ? b.status[bot.status] : undefined}
                onSelect={() => setSelectedId(bot.id)}
                rowKey={bot.id}
                title={bot.name}
              />
            ))}
          </PanelList>
          <div className="relative flex min-h-0 min-w-0 flex-1 flex-col gap-6 overflow-y-auto pb-8 phone:overflow-visible">
            <BotDetail
              bot={selected}
              // A new Bot with accounts can do nothing before it is signed in.
              initialTab={selected.id === createdId && selected.accounts?.length ? 'accounts' : 'overview'}
              key={`${profile}:${selected.id}`}
              markWorking={markWorking}
              onChanged={() => void refresh()}
              onOpenChat={() => openBot(selected)}
              profile={profile}
            />
            <div className="border-t border-(--ui-stroke-tertiary) pt-5">
              <BotsComputer enabled={connected} profile={profile} />
            </div>
          </div>
        </PanelBody>
      )}
      {creating !== null && (
        <CreateBotDialog
          onClose={() => setCreating(null)}
          onCreated={bot => {
            setSelectedId(bot.id)
            setCreatedId(bot.id)
            void refresh()
          }}
          profile={profile}
          templateId={creating}
        />
      )}
    </Panel>
  )
}

/** The empty page: pick a ready-made teammate, or start blank. */
function BotTemplates({ onPick }: { onPick: (templateId: string) => void }) {
  const { t } = useI18n()
  const d = t.botDesk

  return (
    <div className="grid max-w-3xl gap-4">
      <p className="text-sm text-(--ui-text-secondary)">{d.firstBot}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {Object.entries(d.templates).map(([id, template]) => (
          <button
            className="grid content-start gap-1 rounded-xl border border-(--ui-stroke-tertiary) bg-(--ui-bg-elevated) p-4 text-left transition-colors hover:border-(--ui-stroke-secondary) focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            key={id}
            onClick={() => onPick(id)}
            type="button"
          >
            <span className="text-[0.8125rem] font-medium">{template.name}</span>
            <span className="text-xs leading-5 text-(--ui-text-tertiary)">{template.role}</span>
          </button>
        ))}
      </div>
      <Button className="w-fit" onClick={() => onPick('')} size="sm" variant="outline">
        {d.blank}
      </Button>
    </div>
  )
}
