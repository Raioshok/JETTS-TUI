import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import type { WebhookRoute } from '@/types/jettstui'

const updateWebhook = vi.fn(async (_name: string, _body: unknown) => ({}))

const hook: WebhookRoute = {
  created_at: null,
  deliver: 'matrix',
  deliver_chat_id: '42',
  deliver_only: false,
  description: 'Pushes',
  enabled: true,
  events: ['push', 'tag'],
  name: 'hook1',
  prompt: 'Summarise',
  secret_set: true,
  skills: [],
  url: 'http://x/webhooks/hook1'
}

vi.mock('@/jettstui', async original => ({
  ...(await original<object>()),
  getWebhooks: async () => ({ base_url: 'http://x', enabled: true, subscriptions: [hook] }),
  updateWebhook: (name: string, body: unknown) => updateWebhook(name, body)
}))

vi.stubGlobal(
  'ResizeObserver',
  class {
    disconnect() {}
    observe() {}
    unobserve() {}
  }
)

afterEach(cleanup)

it('edits a webhook from its saved values and sends cleared fields', async () => {
  const { WebhooksView } = await import('./index')

  render(
    <QueryClientProvider client={new QueryClient()}>
      <WebhooksView />
    </QueryClientProvider>
  )
  fireEvent.click(await screen.findByRole('button', { name: 'Edit' }))

  expect((screen.getByLabelText('Events') as HTMLInputElement).value).toBe('push, tag')
  fireEvent.change(screen.getByLabelText('Chat or channel ID'), { target: { value: ' 43 ' } })
  fireEvent.change(screen.getByLabelText('Description'), { target: { value: '' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))

  await waitFor(() =>
    expect(updateWebhook).toHaveBeenCalledWith('hook1', {
      // A target the form does not list survives an unrelated edit.
      deliver: 'matrix',
      deliver_chat_id: '43',
      deliver_only: false,
      deliver_pr_number: '',
      deliver_repo: '',
      description: '',
      events: ['push', 'tag'],
      prompt: 'Summarise',
      skills: []
    })
  )
})
