// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { MessagingPlatformInfo } from '@/types/jettstui'

const getMessagingPlatforms = vi.fn()
const sendMessagingTest = vi.fn()
const updateMessagingPlatform = vi.fn()
const openExternalLink = vi.fn()

vi.mock('../hooks/use-on-profile-switch', () => ({ useOnProfileSwitch: () => {} }))

vi.mock('@/jettstui', () => ({
  getMessagingPlatforms: () => getMessagingPlatforms(),
  sendMessagingTest: (id: string) => sendMessagingTest(id),
  updateMessagingPlatform: (id: string, body: unknown) => updateMessagingPlatform(id, body)
}))

vi.mock('@/lib/external-link', () => ({
  openExternalLink: (href: string) => openExternalLink(href)
}))

vi.mock('@/store/notifications', () => ({
  notify: vi.fn(),
  notifyError: vi.fn()
}))

vi.mock('@/store/system-actions', () => ({
  runGatewayRestart: vi.fn()
}))

function platform(patch: Partial<MessagingPlatformInfo> = {}): MessagingPlatformInfo {
  return {
    configured: false,
    description: 'A platform.',
    docs_url: '',
    enabled: false,
    env_vars: [],
    gateway_running: true,
    id: 'teams',
    name: 'Microsoft Teams',
    state: 'disabled',
    ...patch
  }
}

beforeEach(() => {
  updateMessagingPlatform.mockResolvedValue({ ok: true, platform: 'teams' })
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

async function renderMessaging() {
  const { MessagingView } = await import('./index')
  let result: ReturnType<typeof render>
  await act(async () => {
    result = render(
      <MemoryRouter>
        <MessagingView />
      </MemoryRouter>
    )
  })

  return result!
}

describe('MessagingView setup-guide link', () => {
  it('hides the setup-guide button for a plugin platform with no docs URL', async () => {
    // Teams (and other plugin platforms) ship an empty docs_url. Rendering an
    // anchor with href="" let Electron resolve it to the app's own packaged
    // index.html and fail with an OS "file not found" dialog. The button must
    // simply not appear when there is no guide to open.
    getMessagingPlatforms.mockResolvedValue({ platforms: [platform({ docs_url: '' })] })

    await renderMessaging()

    expect((await screen.findAllByText('Microsoft Teams')).length).toBeGreaterThan(0)
    expect(screen.queryByText('Open setup guide')).toBeNull()
  })

  it('opens a real docs URL through the validated external opener', async () => {
    const docsUrl = 'https://github.com/Raioshok/JETTS-TUI/blob/main/docs/user-guide/messaging/teams.md'
    getMessagingPlatforms.mockResolvedValue({ platforms: [platform({ docs_url: docsUrl })] })

    await renderMessaging()

    const link = await screen.findByText('Open setup guide')
    await act(async () => {
      fireEvent.click(link)
    })

    await waitFor(() => expect(openExternalLink).toHaveBeenCalledWith(docsUrl))
  })
})

describe('MessagingView test message', () => {
  it('sends to a ready platform and explains a missing home channel', async () => {
    const { notify } = await import('@/store/notifications')
    getMessagingPlatforms.mockResolvedValue({ platforms: [platform({ configured: true, enabled: true })] })
    sendMessagingTest.mockResolvedValue({ detail: 'No home channel set for teams', status: 'no_home' })
    await renderMessaging()

    fireEvent.click(screen.getByRole('button', { name: 'Send test message' }))

    await waitFor(() =>
      expect(notify).toHaveBeenCalledWith(
        expect.objectContaining({ kind: 'error', message: expect.stringContaining('/sethome') })
      )
    )
    expect(sendMessagingTest).toHaveBeenCalledWith('teams')
  })

  it.each([
    ['is off', { configured: true }],
    ['is not set up', { enabled: true }],
    ['only receives', { configured: true, enabled: true, id: 'webhook' }]
  ])('has no button when the platform %s', async (_why, patch) => {
    getMessagingPlatforms.mockResolvedValue({ platforms: [platform(patch)] })
    await renderMessaging()

    expect(screen.queryByRole('button', { name: 'Send test message' })).toBeNull()
  })
})
