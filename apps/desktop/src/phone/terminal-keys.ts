// Keys an on-screen keyboard lacks. Ctrl and Alt stick until the next key.

import { atom } from 'nanostores'

export type StickyKey = 'alt' | 'ctrl'

interface TerminalKey {
  id: string
  label: string
  name: string
  sequence?: string
}

export const TERMINAL_KEYS: readonly TerminalKey[] = [
  { id: 'esc', label: 'esc', name: 'Escape', sequence: '\x1b' },
  { id: 'tab', label: 'tab', name: 'Tab', sequence: '\t' },
  { id: 'ctrl', label: 'ctrl', name: 'Control' },
  { id: 'alt', label: 'alt', name: 'Alt' },
  { id: 'left', label: '←', name: 'Left', sequence: '\x1b[D' },
  { id: 'up', label: '↑', name: 'Up', sequence: '\x1b[A' },
  { id: 'down', label: '↓', name: 'Down', sequence: '\x1b[B' },
  { id: 'right', label: '→', name: 'Right', sequence: '\x1b[C' },
  { id: 'dash', label: '-', name: 'Dash', sequence: '-' },
  { id: 'slash', label: '/', name: 'Slash', sequence: '/' },
  { id: 'pipe', label: '|', name: 'Pipe', sequence: '|' },
  { id: 'home', label: 'home', name: 'Home', sequence: '\x1b[H' },
  { id: 'end', label: 'end', name: 'End', sequence: '\x1b[F' },
  { id: 'pgup', label: 'pgup', name: 'Page up', sequence: '\x1b[5~' },
  { id: 'pgdn', label: 'pgdn', name: 'Page down', sequence: '\x1b[6~' }
]

const NONE: ReadonlySet<StickyKey> = new Set()

export const $stickyKeys = atom<ReadonlySet<StickyKey>>(NONE)

export function toggleStickyKey(key: StickyKey): void {
  const next = new Set($stickyKeys.get())

  if (!next.delete(key)) {
    next.add(key)
  }

  $stickyKeys.set(next)
}

/** Apply the held Ctrl and Alt to what was typed, then let go of them. */
export function withStickyKeys(data: string): string {
  const held = $stickyKeys.get()

  if (held.size === 0 || !data) {
    return data
  }

  $stickyKeys.set(NONE)

  const code = data.toUpperCase().charCodeAt(0)
  // Ctrl+A..Z and @ [ \ ] ^ _ are codes 0-31; Ctrl+Space is 0.
  const control = data === ' ' ? '\x00' : code >= 64 && code <= 95 ? String.fromCharCode(code - 64) : data
  const typed = held.has('ctrl') && data.length === 1 ? control : data

  return held.has('alt') ? `\x1b${typed}` : typed
}

let send: ((data: string) => void) | null = null

/** The terminal in front takes the key row's input. */
export function connectTerminalKeys(next: (data: string) => void): () => void {
  send = next

  return () => {
    if (send === next) {
      send = null
    }
  }
}

export const pressTerminalKey = (sequence: string) => send?.(sequence)
