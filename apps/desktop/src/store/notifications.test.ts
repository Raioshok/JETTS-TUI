import { beforeEach, expect, test } from 'vitest'

import { $notifications, clearNotifications, notify, notifyError } from './notifications'

beforeEach(() => {
  $notifications.set([])
})

function lastMessage(): string {
  return $notifications.get()[0]?.message ?? ''
}

// Regression for #39365: a gateway auth 401 (bad API_SERVER_KEY) must not be
// summarized as a provider (OpenAI/OpenRouter) API key problem.
test('gateway_auth_failed error is summarized as gateway auth, not provider key', () => {
  notifyError(
    new Error(
      '401 {"error": {"message": "Invalid gateway API key (API_SERVER_KEY)", "type": "gateway_auth_error", "code": "gateway_auth_failed"}}'
    ),
    'Request failed'
  )

  expect(lastMessage()).toContain('API_SERVER_KEY')
  expect(lastMessage()).not.toMatch(/OpenAI/i)
})

test('provider invalid_api_key error maps to a summary that names no vendor', () => {
  notifyError(
    new Error('401 {"error": {"message": "Incorrect API key provided", "code": "invalid_api_key"}}'),
    'Request failed'
  )

  expect(lastMessage()).toMatch(/provider rejected the API key/i)
})

test('a chat switch clears chat notifications but keeps app-level confirmations', () => {
  notify({ kind: 'error', message: 'turn failed' })
  notify({ global: true, kind: 'success', message: 'work', title: 'Profile deleted' })

  clearNotifications()

  expect($notifications.get().map(n => n.title ?? n.message)).toEqual(['Profile deleted'])
})

