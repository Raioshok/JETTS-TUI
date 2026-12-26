import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const requestGateway = vi.hoisted(() => vi.fn())

vi.mock('../gateway/hooks/use-gateway-request', () => ({ useGatewayRequest: () => ({ requestGateway }) }))

import { BotAccounts } from './accounts'

afterEach(cleanup)

describe('signing a Bot in', () => {
  it.each([
    [true, /YouTube is signed in/],
    [false, /YouTube is not signed in yet/],
    [null, /check it with a small task/]
  ])('says how it went once the window closes (%s)', async (outcome, message) => {
    let open = false
    let closed = false

    requestGateway.mockImplementation(async (method: string) => {
      open = method === 'bots.open_browser' || (open && method !== 'bots.close_browser')
      closed ||= method === 'bots.close_browser'

      return method === 'bots.sites'
        ? { sites: [] }
        : {
            accounts: [
              {
                api: null,
                id: 'youtube',
                name: 'YouTube',
                signed_in: closed ? outcome : false,
                skill: null,
                strict: false,
                url: 'https://www.youtube.com'
              }
            ],
            window_account: open ? 'youtube' : null,
            window_open: open
          }
    })

    render(
      <QueryClientProvider client={new QueryClient()}>
        <BotAccounts
          bot={{ accounts: ['youtube'], id: 'tube', name: 'Tube', role: 'x' }}
          onChanged={vi.fn()}
          onTask={vi.fn()}
          profile="default"
        />
      </QueryClientProvider>
    )

    fireEvent.click(await screen.findByRole('button', { name: 'Sign in YouTube' }))
    expect(await screen.findByText(/Sign in to YouTube in the window/)).toBeTruthy()
    expect(screen.queryByText(message)).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    expect(await screen.findByText(message)).toBeTruthy()
  })
})
