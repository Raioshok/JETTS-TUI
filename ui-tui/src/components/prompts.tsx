import { Box, Text, useInput, wrapAnsi } from '@jetts-tui/ink'
import { type ReactNode, useEffect, useState } from 'react'

import type { Theme } from '../theme.js'
import type { ApprovalReq, ClarifyReq, ConfirmReq } from '../types.js'

import { chipRowProps } from './overlayPrimitives.js'
import { TextInput } from './textInput.js'

const APPROVAL_OPTS = ['once', 'session', 'always', 'deny'] as const
// tirith warning present → backend downgrades "always" to session scope, so drop it.
const APPROVAL_OPTS_NO_ALWAYS = APPROVAL_OPTS.filter(o => o !== 'always')
const APPROVAL_OPTS_SMART_DENY = ['once', 'deny'] as const

const LABELS = {
  always: 'Always allow this command',
  deny: 'No',
  once: 'Yes, once',
  session: 'Yes, for this session'
} as const

const CMD_PREVIEW_LINES = 10

/** How long the keyboard must be quiet before a key can answer an approval. */
export const APPROVAL_SETTLE_MS = 700

type ApprovalChoice = 'always' | 'deny' | 'once' | 'session'

export function approvalOptions(req: ApprovalReq): readonly ApprovalChoice[] {
  if (req.choices) {
    return req.choices.filter((choice): choice is ApprovalChoice => APPROVAL_OPTS.includes(choice as ApprovalChoice))
  }

  if (req.smartDenied) {
    return APPROVAL_OPTS_SMART_DENY
  }

  return req.allowPermanent === false ? APPROVAL_OPTS_NO_ALWAYS : APPROVAL_OPTS
}

type ApprovalKey = {
  downArrow?: boolean
  escape?: boolean
  return?: boolean
  upArrow?: boolean
}

type ApprovalAction = { kind: 'choose'; choice: ApprovalChoice } | { kind: 'move'; delta: -1 | 1 } | { kind: 'noop' }

/**
 * Pure key-dispatch for the approval prompt — exported so the regression
 * matrix (Esc, Ctrl+C-equivalent, number keys, Enter, ↑↓) is testable
 * without mounting React + Ink + a fake stdin.  The component just maps the
 * action onto its own state setters.
 *
 * Esc and number keys both terminate the prompt; Esc maps to deny (parity
 * with the global Ctrl+C handler that already calls cancelOverlayFromCtrlC
 * for approvals).  Numbers 1..opts.length pick the labelled choice.  Enter
 * confirms the current selection.  ↑/↓ moves the selection within bounds.
 */
export function approvalAction(
  ch: string,
  key: ApprovalKey,
  sel: number,
  opts: readonly ApprovalChoice[] = APPROVAL_OPTS
): ApprovalAction {
  if (key.escape) {
    return { kind: 'choose', choice: 'deny' }
  }

  // One digit exactly: a pasted "3 files" is not an answer.
  const n = /^\d$/.test(ch) ? Number(ch) : 0

  if (n >= 1 && n <= opts.length) {
    return { kind: 'choose', choice: opts[n - 1]! }
  }

  if (key.return) {
    return { kind: 'choose', choice: opts[sel]! }
  }

  if (key.upArrow && sel > 0) {
    return { kind: 'move', delta: -1 }
  }

  if (key.downArrow && sel < opts.length - 1) {
    return { kind: 'move', delta: 1 }
  }

  return { kind: 'noop' }
}

/** One coloured rule, the question, then its answers: every prompt takes the input's place this way. */
export function PromptFrame({ children, color, cols, hint, t, title }: PromptFrameProps) {
  return (
    <Box flexDirection="column">
      <Text color={color}>{'─'.repeat(Math.max(1, cols - 2))}</Text>
      <Box paddingLeft={1}>
        <Text bold color={color} wrap="wrap">
          {title}
        </Text>
      </Box>
      {children}
      <Box marginTop={1} paddingLeft={1}>
        <Text color={t.color.muted}>{hint}</Text>
      </Box>
    </Box>
  )
}

function PromptChoices({ choices, sel, t }: PromptChoicesProps) {
  return (
    <Box flexDirection="column" marginTop={1}>
      {choices.map((choice, i) => (
        <Text color={choice.color ?? t.color.text} key={choice.label} {...chipRowProps(t, sel === i)}>
          {sel === i ? ' ❯ ' : '   '}
          {i + 1}. {choice.label}{' '}
        </Text>
      ))}
    </Box>
  )
}

export function ApprovalPrompt({ cols = 80, onChoice, req, t, waiting = 0 }: ApprovalPromptProps) {
  const [sel, setSel] = useState(0)
  const [shownReq, setShownReq] = useState(req)
  const [settled, setSettled] = useState(false)
  const [strayKeys, setStrayKeys] = useState(0)
  const opts = approvalOptions(req)

  // Another command took this one's place: start over, highlight included.
  if (req !== shownReq) {
    setShownReq(req)
    setSel(0)
    setSettled(false)
    setStrayKeys(0)
  }

  // The box can open while the person is typing. Keys count only after a pause,
  // and every early key starts the pause again.
  useEffect(() => {
    const id = setTimeout(() => setSettled(true), APPROVAL_SETTLE_MS)

    return () => clearTimeout(id)
  }, [shownReq, strayKeys])

  useInput((ch, key) => {
    // Esc means no, so it is safe at any time.
    if (!settled && !key.escape) {
      return setStrayKeys(n => n + 1)
    }

    const action = approvalAction(ch, key, sel, opts)

    if (action.kind === 'choose') {
      onChoice(action.choice)
    } else if (action.kind === 'move') {
      setSel(s => s + action.delta)
    }
  })

  // Wrap long single-line commands to the panel width instead of clipping the
  // tail (mirrors the CLI approval panel fix — the full command must be
  // reviewable before approving). Outer padding + indent = 6 cols.
  const innerWidth = Math.max(20, cols - 6)

  const rawLines = req.command
    .split('\n')
    .flatMap(line => wrapAnsi(line, innerWidth, { hard: true, trim: false }).split('\n'))

  const shown = rawLines.slice(0, CMD_PREVIEW_LINES)
  const overflow = rawLines.length - shown.length

  return (
    <PromptFrame
      color={t.color.warn}
      cols={cols}
      hint={!settled && strayKeys ? 'Pause typing to choose, Esc for no' : 'Enter to choose, Esc for no'}
      t={t}
      title={`${req.isEdit ? 'Make this edit?' : req.isTool ? 'Use this tool?' : 'Run this command?'}${waiting ? ` (${waiting} more waiting)` : ''}`}
    >
      <Box flexDirection="column" marginTop={1} paddingLeft={3}>
        {shown.map((line, i) => (
          <Text color={t.color.text} key={i} wrap="truncate-end">
            {line || ' '}
          </Text>
        ))}

        {overflow > 0 ? (
          <Text color={t.color.warn}>
            {overflow} more line{overflow === 1 ? '' : 's'} not shown
          </Text>
        ) : null}

        <Text color={t.color.muted}>{req.description}</Text>
      </Box>

      <PromptChoices choices={opts.map(o => ({ label: LABELS[o] }))} sel={sel} t={t} />
    </PromptFrame>
  )
}

export function ClarifyPrompt({ cols = 80, onAnswer, onCancel, req, t }: ClarifyPromptProps) {
  const [sel, setSel] = useState(0)
  const [custom, setCustom] = useState('')
  const [typing, setTyping] = useState(false)
  const choices = req.choices ?? []

  useInput((ch, key) => {
    if (key.escape) {
      typing && choices.length ? setTyping(false) : onCancel()

      return
    }

    if (typing || !choices.length) {
      return
    }

    if (key.upArrow && sel > 0) {
      setSel(s => s - 1)
    }

    if (key.downArrow && sel < choices.length) {
      setSel(s => s + 1)
    }

    if (key.return) {
      sel === choices.length ? setTyping(true) : choices[sel] && onAnswer(choices[sel]!)
    }

    const n = parseInt(ch, 10)

    if (n >= 1 && n <= choices.length) {
      onAnswer(choices[n - 1]!)
    } else if (n === choices.length + 1) {
      setSel(choices.length)
      setTyping(true)
    }
  })

  if (typing || !choices.length) {
    return (
      <PromptFrame
        color={t.color.accent}
        cols={cols}
        hint={`Enter to send, Esc to ${choices.length ? 'go back' : 'cancel'}`}
        t={t}
        title={req.question}
      >
        <Box marginTop={1} paddingLeft={1}>
          <Text color={t.color.prompt}>{'❯ '}</Text>
          <TextInput
            color={t.color.text}
            columns={Math.max(20, cols - 6)}
            onChange={setCustom}
            onSubmit={onAnswer}
            value={custom}
          />
        </Box>
      </PromptFrame>
    )
  }

  return (
    <PromptFrame color={t.color.accent} cols={cols} hint="Enter to choose, Esc to cancel" t={t} title={req.question}>
      <PromptChoices choices={[...choices, 'Something else'].map(label => ({ label }))} sel={sel} t={t} />
    </PromptFrame>
  )
}

export function ConfirmPrompt({ cols = 80, onCancel, onConfirm, req, t }: ConfirmPromptProps) {
  const [sel, setSel] = useState(0)

  useInput((ch, key) => {
    const lower = ch.toLowerCase()

    if (key.escape || (key.ctrl && lower === 'c') || lower === 'n') {
      return onCancel()
    }

    if (lower === 'y' || ch === '2') {
      return onConfirm()
    }

    if (ch === '1') {
      return onCancel()
    }

    if (key.upArrow) {
      setSel(0)
    }

    if (key.downArrow) {
      setSel(1)
    }

    if (key.return) {
      sel === 0 ? onCancel() : onConfirm()
    }
  })

  const accent = req.danger ? t.color.error : t.color.warn

  const rows = [
    { color: t.color.text, label: req.cancelLabel ?? 'No' },
    { color: req.danger ? t.color.error : t.color.text, label: req.confirmLabel ?? 'Yes' }
  ]

  return (
    <PromptFrame color={accent} cols={cols} hint="Enter to choose, Esc to cancel" t={t} title={req.title}>
      {req.detail ? (
        <Box marginTop={1} paddingLeft={3}>
          <Text color={t.color.text}>{req.detail}</Text>
        </Box>
      ) : null}

      <PromptChoices choices={rows} sel={sel} t={t} />
    </PromptFrame>
  )
}

interface ApprovalPromptProps {
  cols?: number
  onChoice: (s: string) => void
  req: ApprovalReq
  t: Theme
  /** Other commands waiting behind this one. */
  waiting?: number
}

interface ClarifyPromptProps {
  cols?: number
  onAnswer: (s: string) => void
  onCancel: () => void
  req: ClarifyReq
  t: Theme
}

interface PromptChoicesProps {
  choices: { color?: string; label: string }[]
  sel: number
  t: Theme
}

interface PromptFrameProps {
  children: ReactNode
  color: string
  cols: number
  hint: string
  t: Theme
  title: string
}

interface ConfirmPromptProps {
  cols?: number
  onCancel: () => void
  onConfirm: () => void
  req: ConfirmReq
  t: Theme
}
