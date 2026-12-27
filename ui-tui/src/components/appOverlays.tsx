import { Box, stringWidth, Text } from '@jetts-tui/ink'
import { useStore } from '@nanostores/react'
import type { ReactNode } from 'react'

import { useGateway } from '../app/gatewayContext.js'
import type { AppOverlaysProps } from '../app/interfaces.js'
import { $overlayState, patchOverlayState } from '../app/overlayStore.js'
import { $uiSessionId, $uiState, $uiTheme } from '../app/uiStore.js'
import { mix } from '../lib/color.js'
import type { Theme } from '../theme.js'

import { ActiveSessionSwitcher } from './activeSessionSwitcher.js'
import { FloatBox } from './appChrome.js'
import { useEaseIn } from './loaders.js'
import { MaskedPrompt } from './maskedPrompt.js'
import { ModelPicker } from './modelPicker.js'
import { OverlayHint } from './overlayControls.js'
import { listRowStyle } from './overlayPrimitives.js'
import { PetPicker } from './petPicker.js'
import { PluginsHub } from './pluginsHub.js'
import { ApprovalPrompt, ClarifyPrompt, ConfirmPrompt } from './prompts.js'
import { SkillsHub } from './skillsHub.js'
import { WidgetGrid, type WidgetGridWidget } from './widgetGrid.js'

const COMPLETION_WINDOW = 8
const HIGHLIGHT_FADE_MS = 150

/**
 * A prompt hosted in a single-cell WidgetGrid with the classic 1-cell padding.
 * The inner full-width column restores the horizontal stretch the old plain
 * padded Box gave its child, so rendering is identical; routing through the
 * grid makes the prompt zone a layout-engine surface like the desktop app's
 * pane shell.
 */
function PromptCell({ children, cols, id }: { children: ReactNode; cols: number; id: string }) {
  return (
    <Box flexDirection="column" flexShrink={0} marginTop={1}>
      <WidgetGrid
        cols={cols}
        columns={1}
        gap={0}
        paddingX={1}
        paddingY={0}
        rowGap={0}
        widgets={[
          {
            children: (
              <Box flexDirection="column" width="100%">
                {children}
              </Box>
            ),
            id
          }
        ]}
      />
    </Box>
  )
}

export function PromptZone({
  cols,
  onApprovalChoice,
  onClarifyAnswer,
  onSecretSubmit,
  onSudoSubmit
}: Pick<AppOverlaysProps, 'cols' | 'onApprovalChoice' | 'onClarifyAnswer' | 'onSecretSubmit' | 'onSudoSubmit'>) {
  const overlay = useStore($overlayState)
  const theme = useStore($uiTheme)

  if (overlay.approval) {
    return (
      <PromptCell cols={cols} id="approval">
        <ApprovalPrompt
          cols={cols}
          onChoice={onApprovalChoice}
          req={overlay.approval}
          t={theme}
          waiting={overlay.approvalQueue.length}
        />
      </PromptCell>
    )
  }

  if (overlay.confirm) {
    const req = overlay.confirm

    const onConfirm = () => {
      patchOverlayState({ confirm: null })
      req.onConfirm()
    }

    const onCancel = () => patchOverlayState({ confirm: null })

    return (
      <PromptCell cols={cols} id="confirm">
        <ConfirmPrompt cols={cols} onCancel={onCancel} onConfirm={onConfirm} req={req} t={theme} />
      </PromptCell>
    )
  }

  if (overlay.clarify) {
    return (
      <PromptCell cols={cols} id="clarify">
        <ClarifyPrompt
          cols={cols}
          onAnswer={onClarifyAnswer}
          onCancel={() => onClarifyAnswer('')}
          req={overlay.clarify}
          t={theme}
        />
      </PromptCell>
    )
  }

  if (overlay.sudo) {
    return (
      <PromptCell cols={cols} id="sudo">
        <MaskedPrompt cols={cols} label="Your computer password (sudo)" onSubmit={onSudoSubmit} t={theme} />
      </PromptCell>
    )
  }

  if (overlay.secret) {
    return (
      <PromptCell cols={cols} id="secret">
        <MaskedPrompt
          cols={cols}
          label={overlay.secret.prompt}
          onSubmit={onSecretSubmit}
          sub={`for ${overlay.secret.envVar}`}
          t={theme}
        />
      </PromptCell>
    )
  }

  return null
}

export function FloatingOverlays({
  cols,
  onActiveSessionSelect,
  onActiveSessionClose,
  onModelSelect,
  onNewLiveSession,
  onNewPromptSession,
  onResumeSelect,
  pagerPageSize
}: Pick<
  AppOverlaysProps,
  | 'cols'
  | 'onActiveSessionSelect'
  | 'onActiveSessionClose'
  | 'onModelSelect'
  | 'onNewLiveSession'
  | 'onNewPromptSession'
  | 'onResumeSelect'
  | 'pagerPageSize'
>) {
  const { gw } = useGateway()
  const overlay = useStore($overlayState)
  const sid = useStore($uiSessionId)
  const theme = useStore($uiTheme)

  const hasModalOverlay = Boolean(
    overlay.modelPicker ||
    overlay.pager ||
    overlay.petPicker ||
    overlay.sessions ||
    overlay.skillsHub ||
    overlay.pluginsHub
  )

  if (!hasModalOverlay) {
    return null
  }

  // Subtract FloatBox chrome (2 border cols + 2 padding cols = 4) from each
  // child panel's maxWidth so panels never overflow the terminal's right edge.
  const innerBudget = (cellWidth: number) => Math.max(16, cellWidth - 4)

  // Every floating panel is a widget in a single-column grid. Panels keep
  // their intrinsic (content-hugging) widths inside full-width cells today;
  // multi-column tiling on wide terminals is a `columns`/track change here,
  // not a rewrite. `maxWidth` hands each panel its cell budget — with one
  // column it never binds, so rendering is identical to the pre-grid layout.
  const widgets: WidgetGridWidget[] = []

  if (overlay.sessions) {
    widgets.push({
      id: 'sessions',
      render: width => (
        <FloatBox color={theme.color.border}>
          <ActiveSessionSwitcher
            currentSessionId={sid}
            gw={gw}
            maxWidth={innerBudget(width)}
            onCancel={() => patchOverlayState({ sessions: false })}
            onClose={onActiveSessionClose}
            onNew={onNewLiveSession}
            onNewPrompt={onNewPromptSession}
            onResume={onResumeSelect}
            onSelect={onActiveSessionSelect}
            t={theme}
          />
        </FloatBox>
      )
    })
  }

  if (overlay.modelPicker) {
    const initialRefresh = typeof overlay.modelPicker === 'object' && overlay.modelPicker.refresh === true

    widgets.push({
      id: 'model-picker',
      render: width => (
        <FloatBox color={theme.color.border}>
          <ModelPicker
            gw={gw}
            initialRefresh={initialRefresh}
            maxWidth={innerBudget(width)}
            onCancel={() => patchOverlayState({ modelPicker: false })}
            onSelect={onModelSelect}
            sessionId={sid}
            t={theme}
          />
        </FloatBox>
      )
    })
  }

  if (overlay.petPicker) {
    widgets.push({
      id: 'pet-picker',
      render: width => (
        <FloatBox color={theme.color.border}>
          <PetPicker
            gw={gw}
            maxWidth={innerBudget(width)}
            onClose={() => patchOverlayState({ petPicker: false })}
            t={theme}
          />
        </FloatBox>
      )
    })
  }

  if (overlay.skillsHub) {
    widgets.push({
      id: 'skills-hub',
      render: width => (
        <FloatBox color={theme.color.border}>
          <SkillsHub
            gw={gw}
            maxWidth={innerBudget(width)}
            onClose={() => patchOverlayState({ skillsHub: false })}
            t={theme}
          />
        </FloatBox>
      )
    })
  }

  if (overlay.pluginsHub) {
    widgets.push({
      id: 'plugins-hub',
      render: width => (
        <FloatBox color={theme.color.border}>
          <PluginsHub
            gw={gw}
            maxWidth={innerBudget(width)}
            onClose={() => patchOverlayState({ pluginsHub: false })}
            t={theme}
          />
        </FloatBox>
      )
    })
  }

  const pager = overlay.pager

  if (pager) {
    widgets.push({
      id: 'pager',
      render: () => (
        <FloatBox color={theme.color.border}>
          <Box flexDirection="column" paddingX={1} paddingY={1}>
            {pager.title && (
              <Box justifyContent="center" marginBottom={1}>
                <Text bold color={theme.color.primary}>
                  {pager.title}
                </Text>
              </Box>
            )}

            {pager.lines.slice(pager.offset, pager.offset + pagerPageSize).map((line, i) => (
              <Text key={i}>{line}</Text>
            ))}

            <Box marginTop={1}>
              <OverlayHint t={theme}>
                {pager.offset + pagerPageSize < pager.lines.length
                  ? `↑↓/jk line · Enter/Space/PgDn page · b/PgUp back · g/G top/bottom · Esc/q close (${Math.min(pager.offset + pagerPageSize, pager.lines.length)}/${pager.lines.length})`
                  : `end · ↑↓/jk · b/PgUp back · g top · Esc/q close (${pager.lines.length} lines)`}
              </OverlayHint>
            </Box>
          </Box>
        </FloatBox>
      )
    })
  }

  return (
    <Box alignItems="flex-start" flexDirection="column">
      <WidgetGrid cols={cols} columns={1} gap={0} paddingX={0} paddingY={0} rowGap={0} widgets={widgets} />
    </Box>
  )
}

/** The command list, opening straight under the input. */
export function CompletionMenu({ cols, compIdx, completions }: Pick<AppOverlaysProps, 'cols' | 'compIdx' | 'completions'>) {
  const { reduceMotion, theme } = useStore($uiState)
  const size = Math.min(COMPLETION_WINDOW, completions.length)
  // Fixed-height window centred on the selection, so the list never changes size while scrolling.
  const start = Math.max(0, Math.min(compIdx - Math.floor(COMPLETION_WINDOW / 2), completions.length - size))
  const visible = completions.slice(start, start + size)
  const width = Math.max(1, cols - 2)
  const nameWidth = Math.min(Math.floor(width * 0.55), Math.max(...visible.map(item => stringWidth(item.display))) + 5)

  return (
    <Box flexDirection="column" width={width}>
      {visible.map((item, i) => (
        <CompletionRow
          active={start + i === compIdx}
          item={item}
          key={`${start + i}:${item.text}:${item.display}`}
          nameWidth={nameWidth}
          still={reduceMotion}
          t={theme}
        />
      ))}
    </Box>
  )
}

function CompletionRow({ active, item, nameWidth, still, t }: CompletionRowProps) {
  const row = listRowStyle(t, active)

  const cells = (backgroundColor?: string) => (
    <Box backgroundColor={backgroundColor} width="100%">
      <Box flexShrink={0} width={nameWidth}>
        <Text backgroundColor={backgroundColor} color={active ? row.color : t.color.text} wrap="truncate-end">
          <Text color={t.color.accent}>{active ? ' ❯ ' : '   '}</Text>
          {item.display}
        </Text>
      </Box>
      {item.meta ? (
        <Text backgroundColor={backgroundColor} color={active ? row.color : t.color.muted} wrap="truncate-end">
          {item.meta}
        </Text>
      ) : null}
    </Box>
  )

  return active && row.backgroundColor ? (
    <FadeIn from={t.color.completionBg} still={still} to={row.backgroundColor}>
      {cells}
    </FadeIn>
  ) : (
    cells()
  )
}

/** Mounts with each newly selected row, so moving the selection fades its highlight in. */
function FadeIn({ children, from, still, to }: FadeInProps) {
  return children(mix(from, to, useEaseIn(still ? 0 : HIGHLIGHT_FADE_MS)))
}

interface CompletionRowProps {
  active: boolean
  item: AppOverlaysProps['completions'][number]
  nameWidth: number
  still: boolean
  t: Theme
}

interface FadeInProps {
  children: (backgroundColor: string) => ReactNode
  from: string
  still: boolean
  to: string
}
