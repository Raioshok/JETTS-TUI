import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { PageLoader } from '@/components/page-loader'
import { Button } from '@/components/ui/button'
import { ErrorState } from '@/components/ui/error-state'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { useI18n } from '@/i18n'
import { type AnalyticsResponse, getUsageAnalytics } from '@/jettstui'
import { errorText } from '@/lib/error-text'
import { compactNumber, formatUsd } from '@/lib/format'

import { useRefreshHotkey } from '../hooks/use-refresh-hotkey'
import { Panel, PanelHeader } from '../overlays/panel'

import { ProviderQuotaSection } from './provider-quota'

const USAGE_PERIODS = [7, 30, 90] as const
type UsagePeriod = (typeof USAGE_PERIODS)[number]

export function UsageView() {
  const { t } = useI18n()
  const cc = t.commandCenter
  const [period, setPeriod] = useState<UsagePeriod>(30)
  const [usage, setUsage] = useState<AnalyticsResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const requestRef = useRef(0)

  const refresh = useCallback(async (days: UsagePeriod) => {
    const requestId = ++requestRef.current
    setLoading(true)
    setError('')

    try {
      const response = await getUsageAnalytics(days)

      if (requestRef.current === requestId) {
        setUsage(response)
      }
    } catch (err) {
      if (requestRef.current === requestId) {
        setError(errorText(err))
      }
    } finally {
      if (requestRef.current === requestId) {
        setLoading(false)
      }
    }
  }, [])

  useEffect(() => void refresh(period), [period, refresh])
  useRefreshHotkey(() => void refresh(period))

  const totals = usage?.totals

  return (
    <Panel>
      <PanelHeader
        actions={
          <SegmentedControl
            onChange={id => setPeriod(Number(id) as UsagePeriod)}
            options={USAGE_PERIODS.map(value => ({ id: String(value), label: cc.days(value) }))}
            value={String(period)}
          />
        }
        subtitle={cc.sectionDescriptions.usage}
        title={t.sidebar.nav.usage}
      />
      <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto pb-6">
        {error && (
          <ErrorState className="min-h-32" description={error} title={cc.usageFailed}>
            <Button onClick={() => void refresh(period)} size="sm" variant="secondary">
              {cc.retry}
            </Button>
          </ErrorState>
        )}
        {!totals && loading && <PageLoader className="min-h-48" label={cc.loadingUsage} />}
        {totals && <UsageTotals totals={totals} />}
        {/* Plan limits come from the provider, so they show even with no local usage. */}
        <ProviderQuotaSection />
        {totals && <UsageBreakdown usage={usage} />}
      </div>
    </Panel>
  )
}

function UsageTotals({ totals }: { totals: AnalyticsResponse['totals'] }) {
  const { t } = useI18n()
  const cc = t.commandCenter

  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-4 py-2 sm:grid-cols-3">
      <UsageStat label={cc.statSessions} value={compactNumber(totals.total_sessions)} />
      <UsageStat label={cc.statApiCalls} value={compactNumber(totals.total_api_calls)} />
      <UsageStat
        label={cc.statTokens}
        value={`${compactNumber(totals.total_input)} / ${compactNumber(totals.total_output)}`}
      />
      <UsageStat
        label={cc.statCache}
        value={`${compactNumber(totals.total_cache_read)} / ${compactNumber(totals.total_cache_write)}`}
      />
      <UsageStat
        hint={totals.total_actual_cost > 0 ? cc.actualCost(formatUsd(totals.total_actual_cost)) : cc.costEstimateNote}
        label={cc.statCost}
        value={formatUsd(totals.total_estimated_cost)}
      />
    </div>
  )
}

function UsageBreakdown({ usage }: { usage: AnalyticsResponse }) {
  const { t } = useI18n()
  const cc = t.commandCenter
  const daily = useMemo(() => usage.daily ?? [], [usage])
  const byModel = usage.by_model ?? []
  const topSkills = usage.skills?.top_skills ?? []

  const maxTokens = useMemo(() => {
    if (!daily.length) {
      return 1
    }

    return daily.reduce((acc, entry) => Math.max(acc, (entry.input_tokens || 0) + (entry.output_tokens || 0)), 1)
  }, [daily])

  return (
    <>
      <section>
        <div className="mb-2 flex items-baseline justify-between">
          <span className="text-[0.625rem] font-medium uppercase tracking-[0.08em] text-(--ui-text-tertiary)">
            {cc.dailyTokens}
          </span>
          <span className="flex items-center gap-3 text-[0.65rem] text-(--ui-text-tertiary)">
            <span className="inline-flex items-center gap-1">
              <span className="size-2 rounded-[1px] bg-[color:var(--dt-primary)]/60" /> {cc.input}
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="size-2 rounded-[1px] bg-emerald-500/70" /> {cc.output}
            </span>
          </span>
        </div>
        {daily.length === 0 ? (
          <div className="grid h-24 place-items-center text-[length:var(--conversation-caption-font-size)] text-(--ui-text-tertiary)">
            {cc.noDailyActivity}
          </div>
        ) : (
          <>
            <div className="flex h-24 items-end gap-px">
              {daily.map(entry => {
                const inputH = Math.round(((entry.input_tokens || 0) / maxTokens) * 96)
                const outputH = Math.round(((entry.output_tokens || 0) / maxTokens) * 96)

                return (
                  <div
                    className="group relative flex h-24 min-w-0 flex-1 flex-col justify-end"
                    key={entry.day}
                    title={`${entry.day} · in ${compactNumber(entry.input_tokens)} · out ${compactNumber(entry.output_tokens)}`}
                  >
                    <div
                      className="w-full rounded-t-[1px] bg-[color:var(--dt-primary)]/50"
                      style={{ height: Math.max(inputH, entry.input_tokens > 0 ? 1 : 0) }}
                    />
                    <div
                      className="w-full bg-emerald-500/60"
                      style={{ height: Math.max(outputH, entry.output_tokens > 0 ? 1 : 0) }}
                    />
                  </div>
                )
              })}
            </div>
            <div className="mt-1 flex justify-between text-[0.6rem] text-(--ui-text-tertiary)">
              <span>{daily[0]?.day}</span>
              <span>{daily[daily.length - 1]?.day}</span>
            </div>
          </>
        )}
      </section>

      <div className="grid min-h-0 gap-x-8 gap-y-5 pt-1 sm:grid-cols-2">
        <UsageList
          emptyLabel={cc.noModelUsage}
          rows={byModel.slice(0, 6).map(entry => ({
            key: entry.model,
            label: entry.model,
            value: `${compactNumber((entry.input_tokens || 0) + (entry.output_tokens || 0))} · ${formatUsd(entry.estimated_cost)}`
          }))}
          title={cc.topModels}
        />
        <UsageList
          emptyLabel={cc.noSkillActivity}
          rows={topSkills.slice(0, 6).map(entry => ({
            key: entry.skill,
            label: entry.skill,
            value: cc.actions(compactNumber(entry.total_count))
          }))}
          title={cc.topSkills}
        />
      </div>
    </>
  )
}

function UsageList({
  emptyLabel,
  rows,
  title
}: {
  emptyLabel: string
  rows: Array<{ key: string; label: string; value: string }>
  title: string
}) {
  return (
    <section className="min-w-0">
      <div className="mb-1.5 text-[0.625rem] font-medium uppercase tracking-[0.08em] text-(--ui-text-tertiary)">
        {title}
      </div>
      {rows.length === 0 ? (
        <div className="text-[length:var(--conversation-caption-font-size)] text-(--ui-text-tertiary)">
          {emptyLabel}
        </div>
      ) : (
        <ul>
          {rows.map(row => (
            <li className="flex items-center justify-between gap-2 py-1.5" key={row.key}>
              <span className="min-w-0 truncate font-mono text-[0.7rem] text-foreground">{row.label}</span>
              <span className="shrink-0 text-[0.65rem] text-(--ui-text-tertiary)">{row.value}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function UsageStat({ hint, label, value }: { hint?: string; label: string; value: string }) {
  return (
    <div className="min-w-0">
      <div className="text-[0.625rem] font-medium uppercase tracking-[0.12em] text-(--ui-text-tertiary)">{label}</div>
      <div className="mt-1 truncate text-base font-semibold tracking-tight text-foreground">{value}</div>
      {hint && <div className="mt-0.5 truncate text-[0.62rem] text-(--ui-text-tertiary)">{hint}</div>}
    </div>
  )
}
