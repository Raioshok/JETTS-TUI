import { afterEach, beforeEach, expect, test, vi } from 'vitest'

vi.mock('./bridge', () => ({ webSocketUrl: async (path: string) => `ws://test${path}` }))

import { webTerminal } from './terminal'

class FakeSocket {
  static OPEN = 1
  static all: FakeSocket[] = []
  binaryType = ''
  onclose?: (event: { code: number; reason: string }) => void
  onmessage?: (event: { data: string }) => void
  onopen?: () => void
  readyState = 0
  sent: string[] = []

  constructor() {
    FakeSocket.all.push(this)
    queueMicrotask(() => {
      this.readyState = 1
      this.onopen?.()
    })
  }

  close() {}
  send(data: string) {
    this.sent.push(data)
  }

  drop(code: number) {
    this.readyState = 3
    this.onclose?.({ code, reason: '' })
  }
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('WebSocket', FakeSocket)
  FakeSocket.all = []
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

test('a lost connection comes back and sends what was typed meanwhile', async () => {
  const { id } = await webTerminal.start({})
  const exit = vi.fn()
  webTerminal.onExit(id, exit)
  FakeSocket.all[0].drop(1006)
  await webTerminal.write(id, 'ls\r')
  await vi.advanceTimersByTimeAsync(2000)

  expect(FakeSocket.all).toHaveLength(2)
  expect(FakeSocket.all[1].sent).toContain('ls\r')
  expect(exit).not.toHaveBeenCalled()
})

test('a shell that ended is not dialled again', async () => {
  const { id } = await webTerminal.start({})
  const exit = vi.fn()
  webTerminal.onExit(id, exit)
  FakeSocket.all[0].drop(4410)
  await vi.advanceTimersByTimeAsync(30_000)

  expect(exit).toHaveBeenCalledOnce()
  expect(FakeSocket.all).toHaveLength(1)
})
