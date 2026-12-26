import { Box, Text, useStdout } from '@jetts-tui/ink'
import { useEffect, useState } from 'react'

import { artWidth, logo, LOGO_WIDTH } from '../banner.js'
import type { Theme } from '../theme.js'
import type { PanelBar, PanelSection, SessionInfo } from '../types.js'

import { modelLabel } from './appChrome.js'
import { useEaseIn } from './loaders.js'
import { WidgetGrid } from './widgetGrid.js'

export function ArtLines({ lines }: { lines: [string, string][] }) {
  // No `opaque`: the banner is top-level content with nothing behind it, so
  // it never needs the opaque space-fill (that's for absolute overlays). On a
  // transparent terminal (terminal.background #00000000) the fill's "default
  // background" spaces composite to black bars instead of the intended
  // see-through — the reported ugly banner. Glyphs paint fine on their own.
  return (
    <Box flexDirection="column" height={lines.length} width={artWidth(lines)}>
      {lines.map(([c, text], i) => (
        <Text color={c} key={i} wrap="truncate-end">
          {text}
        </Text>
      ))}
    </Box>
  )
}

// Responsive Banner: full art → compact rule → text → hidden.
//
// Terminals can't scale glyphs, so "responsive" means picking a layout that
// fits the available columns. Thresholds are picked so each tier reads
// comfortably without forcing wrap or truncation drift on box-drawing edges.
const TAG_FULL = 'JettsTUI · your AI workspace'
const TAG_MID = 'Your AI workspace'
const TAG_TINY = 'JettsTUI'
const HIDE_BELOW = 34
const COMPACT_FROM = 58

const clip = (s: string, w: number) => (w <= 0 ? '' : s.length > w ? `${s.slice(0, Math.max(0, w - 1))}…` : s)

const centerIn = (s: string, w: number) => {
  const f = clip(s, w)
  const slack = Math.max(0, w - f.length)
  const left = slack >> 1

  return `${' '.repeat(left)}${f}${' '.repeat(slack - left)}`
}

const ruleIn = (label: string, w: number) => {
  const f = clip(label, Math.max(1, w - 4))
  const slack = Math.max(0, w - f.length - 2)
  const left = slack >> 1

  return `${'─'.repeat(left)} ${f} ${'─'.repeat(slack - left)}`
}

function CompactBanner({ cols, t }: { cols: number; t: Theme }) {
  // -4 keeps a margin so exact-edge rows don't trip terminal pending-wrap.
  const w = Math.max(28, cols - 4)

  // No `opaque` (see ArtLines): the dashed rules are glyphs and the tagline's
  // centering spaces carry the text's own fg style, so every cell paints with
  // a real see-through background. The opaque fill was writing default-bg
  // spaces that a transparent terminal renders as black bars.
  // NOT bold: on Cursor's transparent-background terminal, a full-width run
  // of BOLD box-drawing dashes renders with an opaque black cell background
  // (the plain-dash rule right below renders clean — pixel-diffed live; the
  // only stylistic delta was bold). Bold on short label runs is fine; bold on
  // full-width box-drawing rows is what triggers the slab.
  return (
    <Box flexDirection="column" height={3} marginBottom={1} width={w}>
      <Text color={t.color.primary}>{ruleIn(t.brand.name, w)}</Text>
      <Text color={t.color.muted}>{centerIn(TAG_FULL, w)}</Text>
      <Text color={t.color.primary}>{'─'.repeat(w)}</Text>
    </Box>
  )
}

export function Banner({ maxWidth, t }: { maxWidth?: number; t: Theme }) {
  const term = useStdout().stdout?.columns ?? 80
  const cols = Math.max(1, Math.min(term, maxWidth ?? term))

  if (cols < HIDE_BELOW) {
    return null
  }

  const logoLines = logo(t.color, t.bannerLogo || undefined)
  const logoW = t.bannerLogo ? artWidth(logoLines) : LOGO_WIDTH

  // Each tier renders its rows through a single-column WidgetGrid sized to
  // the available columns — same visual output as the old plain flex column
  // (cells clip where truncate-end used to), but the banner is now a
  // layout-engine surface.
  if (cols >= logoW + 2) {
    return (
      <Box flexDirection="column" marginBottom={1}>
        <WidgetGrid
          cols={cols}
          columns={1}
          gap={0}
          paddingX={0}
          paddingY={0}
          rowGap={0}
          widgets={[
            { children: <ArtLines lines={logoLines} />, id: 'banner-art' },
            {
              children: (
                <Text color={t.color.muted} wrap="truncate-end">
                  {t.brand.icon} {TAG_FULL}
                </Text>
              ),
              id: 'banner-tagline'
            }
          ]}
        />
      </Box>
    )
  }

  if (cols >= COMPACT_FROM) {
    return (
      <WidgetGrid
        cols={cols}
        columns={1}
        gap={0}
        paddingX={0}
        paddingY={0}
        rowGap={0}
        widgets={[{ children: <CompactBanner cols={cols} t={t} />, id: 'banner-compact' }]}
      />
    )
  }

  const name = cols >= 52 ? t.brand.name : (t.brand.name.split(' ')[0] ?? t.brand.name)
  const tag = cols >= 64 ? TAG_FULL : cols >= 46 ? TAG_MID : TAG_TINY

  return (
    <Box flexDirection="column" marginBottom={1}>
      <WidgetGrid
        cols={cols}
        columns={1}
        gap={0}
        paddingX={0}
        paddingY={0}
        rowGap={0}
        widgets={[
          {
            children: (
              <Text bold color={t.color.primary} wrap="truncate-end">
                {t.brand.icon} {name}
              </Text>
            ),
            id: 'banner-name'
          },
          {
            children: (
              <Text color={t.color.muted} wrap="truncate-end">
                {t.brand.icon} {tag}
              </Text>
            ),
            id: 'banner-tag'
          }
        ]}
      />
    </Box>
  )
}

// ── Start header ─────────────────────────────────────────────────────

const MARK = ['▀▀█▀', '  █ ', '▀▄▀ '] as const

/** Three quiet rows: who, which model, where. Warnings only when there is one. */
export function StartHeader({ cwd, info, t }: StartHeaderProps) {
  const failed = (info?.mcp_servers ?? []).filter(
    s => !s.connected && !s.disabled && !['configured', 'connecting', 'disabled'].includes(s.status ?? '')
  )

  const behind = info?.update_behind ?? 0

  const warnings = [
    behind > 0
      ? `${behind} ${behind === 1 ? 'commit' : 'commits'} behind. Run ${info?.update_command || 'jettstui update'} to update.`
      : '',
    info?.install_warning ?? '',
    failed.length ? `MCP not connected: ${failed.map(s => s.name).join(', ')}. See /mcp.` : ''
  ].filter(Boolean)

  const rows = [
    <Text key="name" wrap="truncate-end">
      <Text bold color={t.color.text}>
        {t.brand.name}
      </Text>
      {info?.version ? <Text color={t.color.muted}>{` v${info.version}`}</Text> : null}
    </Text>,
    <Text color={t.color.muted} key="model" wrap="truncate-end">
      {info?.model
        ? modelLabel(info.model, info.reasoning_effort, info.fast || info.service_tier === 'priority')
        : 'Your AI workspace'}
    </Text>,
    <Text color={t.color.muted} key="cwd" wrap="truncate-end">
      {cwd}
    </Text>
  ]

  return (
    <Box flexDirection="column" paddingTop={1}>
      {rows.map((row, i) => (
        <Box key={MARK[i]}>
          <Box flexShrink={0} width={6}>
            <Text color={t.color.accent}>{MARK[i]}</Text>
          </Box>
          <Box flexShrink={1}>{row}</Box>
        </Box>
      ))}
      {warnings.map(warning => (
        <Box key={warning} marginTop={1}>
          <Text color={t.color.warn} wrap="wrap">
            {warning}
          </Text>
        </Box>
      ))}
    </Box>
  )
}

const BAR_FILL_MS = 600
const BAR_MAX_COLS = 50
const NEARLY_FULL = 0.8

// Bars already filled once: scrolling a panel back into view must not replay it.
const filledBars = new WeakSet<PanelBar>()

function MeterBar({ bar, still, t }: { bar: PanelBar; still: boolean; t: Theme }) {
  const [animate] = useState(() => !still && !filledBars.has(bar))
  const eased = useEaseIn(animate ? BAR_FILL_MS : 0)
  const cols = useStdout().stdout?.columns ?? 80
  const width = Math.max(8, Math.min(BAR_MAX_COLS, cols - 24))
  const ratio = Math.max(0, Math.min(1, bar.ratio))
  const filled = Math.round(ratio * eased * width)

  useEffect(() => {
    filledBars.add(bar)
  }, [bar])

  return (
    <Box flexDirection="column">
      <Text bold color={t.color.text}>
        {bar.label}
      </Text>
      <Text wrap="truncate-end">
        <Text color={ratio > NEARLY_FULL ? t.color.warn : t.color.accent}>{'█'.repeat(filled)}</Text>
        <Text color={t.color.completionCurrentBg}>{'█'.repeat(width - filled)}</Text>
        <Text color={t.color.text}>{`  ${Math.round(ratio * eased * 100)}%`}</Text>
      </Text>
      {bar.note ? <Text color={t.color.muted}>{bar.note}</Text> : null}
    </Box>
  )
}

export function Panel({ sections, still = false, t, title }: PanelProps) {
  return (
    <Box flexDirection="column" marginTop={1} paddingLeft={2}>
      <Text bold color={t.color.accent}>
        {title}
      </Text>

      {sections.map((sec, si) => (
        <Box flexDirection="column" key={si} marginTop={1}>
          {sec.title && (
            <Text bold color={t.color.text}>
              {sec.title}
            </Text>
          )}

          {sec.bars?.map((bar, bi) => (
            <Box flexDirection="column" key={bar.label} marginTop={bi > 0 ? 1 : 0}>
              <MeterBar bar={bar} still={still} t={t} />
            </Box>
          ))}

          {sec.rows?.map(([k, v], ri) => (
            <Text key={ri} wrap="truncate">
              <Text color={t.color.muted}>{k.padEnd(20)}</Text>
              <Text color={t.color.text}>{v}</Text>
            </Text>
          ))}

          {sec.items?.map((item, ii) => (
            <Text color={t.color.text} key={ii} wrap="truncate">
              {item}
            </Text>
          ))}

          {sec.text && <Text color={t.color.muted}>{sec.text}</Text>}
        </Box>
      ))}
    </Box>
  )
}

interface PanelProps {
  sections: PanelSection[]
  /** Reduced motion: draw bars at their final width. */
  still?: boolean
  t: Theme
  title: string
}

interface StartHeaderProps {
  cwd: string
  info?: SessionInfo
  t: Theme
}
