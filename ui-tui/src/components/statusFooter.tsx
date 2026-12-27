import { Box, stringWidth, Text } from '@jetts-tui/ink'

import type { BatteryInfo, Notice } from '../app/interfaces.js'
import type { WorkMode } from '../app/workModes.js'
import { DEV_CREDITS_MODE } from '../config/env.js'
import { fmtK } from '../lib/text.js'
import type { Theme } from '../theme.js'
import type { Usage } from '../types.js'

import { SpawnHud } from './appChrome.js'

/** Statuses the working line or an open prompt already shows. */
const QUIET_STATUS = new Set(['interrupting…', 'ready', 'running…'])

const levelColor = (level: Notice['level'], t: Theme): string =>
  level === 'error'
    ? t.color.error
    : level === 'warn'
      ? t.color.warn
      : level === 'success'
        ? t.color.statusGood
        : t.color.accent

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

interface FooterItem {
  color: string
  onClick?: () => void
  text: string
}

/** Right side, most important first: the row drops from the end when it runs out of room. */
export function footerItems({
  battery,
  bgCount,
  liveSessionCount,
  onSessionCountClick,
  t,
  usage,
  voiceLabel
}: StatusFooterProps): FooterItem[] {
  const items: FooterItem[] = []
  const pct = usage.context_percent

  if (usage.context_max && pct != null) {
    items.push({
      color: pct >= 95 ? t.color.statusCritical : pct > 80 ? t.color.statusWarn : t.color.muted,
      text: `${pct}% context`
    })
  } else if (usage.total > 0) {
    items.push({ color: t.color.muted, text: `${fmtK(usage.total)} tokens` })
  }

  if (voiceLabel) {
    const color = voiceLabel.startsWith('●') ? t.color.error : voiceLabel.startsWith('◉') ? t.color.warn : t.color.muted

    items.push({ color, text: voiceLabel })
  }

  if (liveSessionCount > 1) {
    items.push({ color: t.color.accent, onClick: onSessionCountClick, text: plural(liveSessionCount, 'session') })
  }

  if (bgCount > 0) {
    items.push({ color: t.color.muted, text: plural(bgCount, 'background task') })
  }

  if (usage.active_subagents) {
    items.push({ color: t.color.muted, text: `${plural(usage.active_subagents, 'agent')} working` })
  }

  if (battery?.available && battery.percent != null) {
    const color = battery.category === 'critical' ? t.color.statusCritical : t.color.muted

    items.push({ color, text: `battery ${battery.percent}%${battery.plugged ? ' charging' : ''}` })
  }

  if (typeof usage.dev_credits_spent_micros === 'number') {
    items.push({ color: t.color.accent, text: `Δ ${(usage.dev_credits_spent_micros / 10000).toFixed(1)}¢` })
  }

  return items
}

/** The one quiet row under the input: what to do next on the left, facts on the right. */
export function StatusFooter(props: StatusFooterProps) {
  const { busy, cols, focusView, notice, status, t, usage, workMode } = props
  const width = Math.max(1, cols - 4)
  const waiting = !busy && (usage.active_subagents ?? 0) > 0

  const lead: FooterItem =
    !busy && notice?.text
      ? { color: levelColor(notice.level, t), text: notice.text }
      : status && !busy && !QUIET_STATUS.has(status)
        ? { color: status.startsWith('error') ? t.color.error : t.color.muted, text: status }
        : { color: t.color.muted, text: waiting ? 'resumes when the agents finish' : '/ for commands' }

  const badges: FooterItem[] = [
    ...(workMode === 'ask' ? [{ color: t.color.muted, text: 'ask mode' }] : []),
    ...(workMode === 'accept-edits' ? [{ color: t.color.accent, text: 'accepting edits' }] : []),
    ...(workMode === 'plan' ? [{ color: t.color.warn, text: 'plan mode' }] : []),
    ...(workMode === 'auto' ? [{ color: t.color.accent, text: 'auto mode' }] : []),
    ...(workMode === 'bypass' ? [{ color: t.color.error, text: 'never asks' }] : []),
    ...(focusView ? [{ color: t.color.warn, text: 'focus view' }] : []),
    ...(DEV_CREDITS_MODE ? [{ color: t.color.warn, text: 'dev credits' }] : [])
  ]

  // A long notice shrinks, so it reserves at most 24 columns of the row.
  let room =
    width - Math.min(24, stringWidth(lead.text)) - badges.reduce((sum, item) => sum + stringWidth(item.text) + 2, 0)

  const right: FooterItem[] = []

  for (const item of footerItems(props)) {
    room -= stringWidth(item.text) + 2

    if (room < 0) {
      break
    }

    right.unshift(item)
  }

  return (
    <Box height={1} justifyContent="space-between" paddingX={1} width={width + 2}>
      <Box flexShrink={1} overflow="hidden">
        {badges.map(item => (
          <Box flexShrink={0} key={item.text}>
            <Text color={item.color}>{`${item.text}  `}</Text>
          </Box>
        ))}
        <Text color={lead.color} wrap="truncate-end">
          {lead.text}
        </Text>
        <SpawnHud t={t} />
      </Box>
      <Box flexShrink={0}>
        {right.map(item => (
          <Box
            flexShrink={0}
            key={item.text}
            onClick={
              item.onClick &&
              ((event: { stopImmediatePropagation?: () => void }) => {
                event.stopImmediatePropagation?.()
                item.onClick?.()
              })
            }
          >
            <Text color={item.color}>{`  ${item.text}`}</Text>
          </Box>
        ))}
      </Box>
    </Box>
  )
}

export interface StatusFooterProps {
  battery?: BatteryInfo | null
  bgCount: number
  busy: boolean
  cols: number
  // Focus view (/focus): display-only reduced output.
  focusView?: boolean
  liveSessionCount: number
  notice?: Notice | null
  onSessionCountClick?: () => void
  status: string
  t: Theme
  usage: Usage
  voiceLabel?: string
  workMode?: WorkMode
}
