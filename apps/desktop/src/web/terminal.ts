// The terminal tab over a WebSocket. The shell belongs to the backend and is
// found again by id, so a phone that slept or lost its network carries on.

import { webSocketUrl } from './bridge'

type TerminalBridge = Window['jettstuiDesktop']['terminal']

interface Shell {
  attempts: number
  closed: boolean
  cwd: string
  data: Set<(payload: string) => void>
  exit: Set<(payload: { code: null | number; signal: null | string }) => void>
  pending: string[]
  size: { cols: number; rows: number }
  socket: null | WebSocket
}

const SHELL_ENDED = 4410
const GIVE_UP_CODES = new Set([1011, 4400, 4401, 4403, 4409])
const MAX_ATTEMPTS = 8
const RESET_SCREEN = '\x1bc'

const shells = new Map<string, Shell>()

const resizeCode = ({ cols, rows }: Shell['size']) => `\x1b[RESIZE:${cols};${rows}]`

function end(id: string, shell: Shell) {
  if (!shell.closed) {
    shell.closed = true
    shells.delete(id)
    shell.exit.forEach(callback => callback({ code: null, signal: null }))
  }
}

async function connect(id: string, shell: Shell): Promise<void> {
  const again = shell.attempts > 0
  const socket = new WebSocket(await webSocketUrl('/api/terminal', { attach: id, cwd: shell.cwd }))
  const decoder = new TextDecoder()
  socket.binaryType = 'arraybuffer'

  if (shell.closed) {
    socket.close()

    return
  }

  shell.socket = socket

  await new Promise<void>((resolve, reject) => {
    socket.onopen = () => {
      shell.attempts = 0
      socket.send(resizeCode(shell.size))
      shell.pending.splice(0).forEach(data => socket.send(data))

      // The backend replays the recent output, so start from an empty screen.
      if (again) {
        shell.data.forEach(callback => callback(RESET_SCREEN))
      }

      resolve()
    }

    socket.onmessage = event => {
      const text = typeof event.data === 'string' ? event.data : decoder.decode(event.data, { stream: true })
      shell.data.forEach(callback => callback(text))
    }

    socket.onclose = event => {
      shell.socket = null
      reject(new Error(event.reason || 'The terminal connection closed'))

      if (shell.closed || event.code === SHELL_ENDED || GIVE_UP_CODES.has(event.code)) {
        end(id, shell)
      } else {
        retry(id, shell)
      }
    }
  })
}

function retry(id: string, shell: Shell) {
  shell.attempts += 1

  if (shell.attempts > MAX_ATTEMPTS) {
    end(id, shell)

    return
  }

  setTimeout(() => {
    if (!shell.closed) {
      // A failed dial reports through onclose; only minting the address can throw first.
      connect(id, shell).catch(() => void (shell.socket === null && shell.attempts === 0 && end(id, shell)))
    }
  }, Math.min(10_000, 500 * 2 ** shell.attempts))
}

export const webTerminal: TerminalBridge = {
  cwd: async () => null,
  dispose: async id => {
    const shell = shells.get(id)

    if (!shell) {
      return false
    }

    shell.closed = true
    shells.delete(id)

    if (shell.socket?.readyState === WebSocket.OPEN) {
      shell.socket.send('\x1b[CLOSE]')
    }

    return true
  },
  onData: (id, callback) => {
    shells.get(id)?.data.add(callback)

    return () => shells.get(id)?.data.delete(callback)
  },
  onExit: (id, callback) => {
    shells.get(id)?.exit.add(callback)

    return () => shells.get(id)?.exit.delete(callback)
  },
  resize: async (id, size) => {
    const shell = shells.get(id)

    if (!shell) {
      return false
    }

    shell.size = size

    if (shell.socket?.readyState === WebSocket.OPEN) {
      shell.socket.send(resizeCode(size))
    }

    return true
  },
  start: async (options = {}) => {
    const id = Array.from(crypto.getRandomValues(new Uint8Array(12)), byte => byte.toString(16).padStart(2, '0')).join('')

    const shell: Shell = {
      attempts: 0,
      closed: false,
      cwd: options.cwd ?? '',
      data: new Set(),
      exit: new Set(),
      pending: [],
      size: { cols: options.cols ?? 80, rows: options.rows ?? 24 },
      socket: null
    }

    shells.set(id, shell)
    await connect(id, shell)

    return { cwd: options.cwd ?? '', id, shell: 'shell' }
  },
  write: async (id, data) => {
    const shell = shells.get(id)

    if (!shell) {
      return false
    }

    if (shell.socket?.readyState === WebSocket.OPEN) {
      shell.socket.send(data)
    } else {
      shell.pending.push(data)
    }

    return true
  }
}
