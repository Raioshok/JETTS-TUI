import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import { createClientSessionState } from '@/lib/chat-runtime'
import { $approvalModes } from '@/store/approval-mode'
import { $gateway } from '@/store/gateway'
import { $activeSessionId, setYoloActive } from '@/store/session'
import { clearAllSessionStates, publishSessionState } from '@/store/session-states'
import { $draftWorkMode } from '@/store/work-mode'

import { ModePill } from './mode-pill'

const request = vi.fn(async (_method: string, params?: Record<string, unknown>) => ({ value: params?.value }))

beforeAll(() => {
  Element.prototype.hasPointerCapture ??= () => false
  Element.prototype.setPointerCapture ??= () => undefined
  Element.prototype.releasePointerCapture ??= () => undefined
  HTMLElement.prototype.scrollIntoView ??= () => undefined
})

afterEach(() => {
  cleanup()
  request.mockClear()
  $activeSessionId.set(null)
  $approvalModes.set({})
  $draftWorkMode.set(null)
  $gateway.set(null)
  setYoloActive(false)
  clearAllSessionStates()
})

async function choose(from: RegExp, to: RegExp) {
  fireEvent.pointerDown(screen.getByRole('button', { name: from }), { button: 0 })
  fireEvent.click(await screen.findByRole('menuitemradio', { name: to }))
}

describe('ModePill', () => {
  it('names what the saved setting amounts to until a mode is picked', () => {
    $approvalModes.set({ default: 'manual' })
    render(<ModePill disabled={false} />)

    expect(screen.getByRole('button', { name: /accept edits/i })).toBeTruthy()
  })

  it('switches only the chat it belongs to', async () => {
    $gateway.set({ request } as never)
    publishSessionState('live-1', { ...createClientSessionState(), workMode: 'plan' })
    $activeSessionId.set('live-1')
    render(<ModePill disabled={false} />)

    await choose(/plan/i, /^ask/i)

    await waitFor(() =>
      expect(request).toHaveBeenCalledWith('config.set', { key: 'work_mode', session_id: 'live-1', value: 'ask' })
    )
  })

  it('keeps a mode picked before the chat exists for its first message', async () => {
    $gateway.set({ request } as never)
    render(<ModePill disabled={false} />)

    await choose(/auto/i, /^ask/i)

    await waitFor(() => expect($draftWorkMode.get()).toBe('ask'))
    expect(screen.getByRole('button', { name: /ask/i })).toBeTruthy()
    expect(request).not.toHaveBeenCalled()
  })
})
