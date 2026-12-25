import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { I18nProvider } from '@/i18n'
import { $gateway } from '@/store/gateway'
import { $notifications, clearNotifications } from '@/store/notifications'
import { $subagentsBySession, upsertSubagent } from '@/store/subagents'

import { AgentsView } from './index'

function show(request = vi.fn(async () => ({ found: true }))) {
  $gateway.set({ request } as never)
  render(
    <I18nProvider configClient={null}>
      <AgentsView />
    </I18nProvider>
  )

  return request
}

// jsdom has no Web Animations; rows animate in.
Element.prototype.animate = vi.fn() as never

const agent = (id: string, status: string) => ({ goal: `goal ${id}`, status, subagent_id: id })

afterEach(() => {
  cleanup()
  $subagentsBySession.set({})
  $gateway.set(null)
  clearNotifications()
})

describe('Spawn tree controls', () => {
  it('stops a running agent', async () => {
    upsertSubagent('s1', agent('sa-1', 'running'))
    const request = show()

    fireEvent.click(screen.getByRole('button', { name: 'Stop: goal sa-1' }))

    await waitFor(() => expect(request).toHaveBeenCalledWith('subagent.interrupt', { subagent_id: 'sa-1' }))
    expect(screen.getByText('Stopping…')).toBeTruthy()
  })

  it('messages a running agent, and keeps the text when the agent has already gone', async () => {
    upsertSubagent('s1', agent('sa-1', 'running'))
    const request = show(vi.fn(async () => ({ found: false })))

    fireEvent.click(screen.getByRole('button', { name: 'Message: goal sa-1' }))
    const input = screen.getByRole('textbox') as HTMLInputElement
    fireEvent.change(input, { target: { value: ' use v2 ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))

    await waitFor(() =>
      expect(request).toHaveBeenCalledWith('subagent.steer', { subagent_id: 'sa-1', text: 'use v2' })
    )
    await waitFor(() => expect($notifications.get()).toHaveLength(1))
    expect(input.value).toBe(' use v2 ')
  })

  it('offers no controls for finished agents or placeholder rows', () => {
    upsertSubagent('s1', agent('sa-1', 'completed'))
    upsertSubagent('s1', agent('delegate-tool:t:0', 'running'))
    show()

    expect(screen.queryByRole('button', { name: /^Stop/ })).toBeNull()
  })
})
