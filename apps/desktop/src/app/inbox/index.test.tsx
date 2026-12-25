import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { I18nProvider } from '@/i18n'
import { createClientSessionState } from '@/lib/chat-runtime'
import { $gateway } from '@/store/gateway'
import { $sudoRequests, clearAllPrompts, setSudoRequest } from '@/store/prompts'
import { $sessionStates } from '@/store/session-states'

import { InboxView } from './index'

afterEach(() => {
  cleanup()
  clearAllPrompts()
  $sessionStates.set({})
  $gateway.set(null)
})

describe('Inbox', () => {
  it('takes a password without opening the session, and only asks once the user chooses to', async () => {
    const request = vi.fn(async () => ({ status: 'ok' }))
    $gateway.set({ request } as never)
    $sessionStates.set({ r1: { ...createClientSessionState(), needsInput: true, storedSessionId: 'stored-1' } })
    setSudoRequest({ requestId: 'q1', sessionId: 'r1' })

    render(
      <I18nProvider configClient={null}>
        <MemoryRouter>
          <InboxView />
        </MemoryRouter>
      </I18nProvider>
    )

    expect(screen.queryByPlaceholderText('sudo password')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Enter password' }))
    fireEvent.change(screen.getByPlaceholderText('sudo password'), { target: { value: 'test-value' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))

    await waitFor(() => expect($sudoRequests.get()).toEqual({}))
    expect(request).toHaveBeenCalledWith('sudo.respond', { password: 'test-value', request_id: 'q1' })
  })
})
