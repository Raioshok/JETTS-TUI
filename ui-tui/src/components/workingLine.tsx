import { Box, stringWidth, Text } from '@jetts-tui/ink'
import { useStore } from '@nanostores/react'
import { useEffect, useState } from 'react'
import unicodeSpinners from 'unicode-animations'

import type { IndicatorStyle } from '../app/interfaces.js'
import { useTurnSelector } from '../app/turnStore.js'
import { $uiState } from '../app/uiStore.js'
import { FACES } from '../content/faces.js'
import { VERBS } from '../content/verbs.js'
import { fmtDuration } from '../domain/messages.js'

import { ShimmerText, TICK_MS, useShimmerPhase } from './loaders.js'

export const INDICATOR_FRAMES: Record<IndicatorStyle, { frames: readonly string[]; ms: number }> = {
  ascii: { frames: ['|', '/', '-', '\\'], ms: 100 },
  emoji: { frames: ['🌀', '🤔', '✨', '🍵', '🔮'], ms: 600 },
  kaomoji: { frames: FACES, ms: 2500 },
  spark: { frames: ['·', '✢', '✶', '✻', '✽', '✻', '✶', '✢'], ms: 120 },
  unicode: { frames: unicodeSpinners.braille.frames, ms: 100 }
}

/** Padded to the style's widest frame, so the label never shifts sideways. */
export const indicatorFrame = (style: IndicatorStyle, elapsedMs: number): string => {
  const { frames, ms } = INDICATOR_FRAMES[style]
  const frame = frames[Math.floor(Math.max(0, elapsedMs) / ms) % frames.length] ?? ''
  const width = Math.max(...frames.map(f => stringWidth(f)))

  return frame + ' '.repeat(Math.max(0, width - stringWidth(frame)))
}

/** The step in progress when there is a plan, otherwise one verb kept for the whole turn. */
export const workingLabel = (status: string, step: string | undefined, startedAt: number): string => {
  if (status === 'interrupting…') {
    return 'Stopping…'
  }

  const label = step || VERBS[Math.floor(startedAt / 1000) % VERBS.length]!

  return `${label[0]!.toUpperCase()}${label.slice(1)}…`
}

/** Live while a turn runs, then `✻ Worked for 12s` until the next one. */
export function WorkingLine({ lastTurnMs, turnStartedAt }: WorkingLineProps) {
  const ui = useStore($uiState)

  if (ui.busy && turnStartedAt != null) {
    return <Live startedAt={turnStartedAt} />
  }

  return lastTurnMs == null ? null : (
    <Box marginBottom={1}>
      <Text color={ui.theme.color.muted}>✻ Worked for {fmtDuration(lastTurnMs)}</Text>
    </Box>
  )
}

function Live({ startedAt }: { startedAt: number }) {
  const ui = useStore($uiState)
  const step = useTurnSelector(state => state.todos.find(todo => todo.status === 'in_progress')?.content)
  const phase = useShimmerPhase(ui.reduceMotion ? 0 : Infinity)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)

    return () => clearInterval(id)
  }, [])

  const { accent, muted, text } = ui.theme.color

  return (
    <Box marginBottom={1}>
      <Box flexShrink={0}>
        <Text color={accent}>{indicatorFrame(ui.indicatorStyle, ui.reduceMotion ? 0 : phase * TICK_MS)} </Text>
      </Box>
      <ShimmerText
        color={accent}
        highlight={ui.reduceMotion ? accent : text}
        phase={phase}
        text={workingLabel(ui.status, step, startedAt)}
      />
      <Box flexShrink={0}>
        <Text color={muted}>{`  ${fmtDuration(Math.max(0, now - startedAt))}, esc to stop`}</Text>
      </Box>
    </Box>
  )
}

interface WorkingLineProps {
  lastTurnMs: null | number
  turnStartedAt: null | number
}
