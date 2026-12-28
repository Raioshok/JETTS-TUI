import { afterEach, expect, test, vi } from 'vitest'

import { $selectedStoredSessionId } from '@/store/session'

import { goBack } from './back'
import { $phone, $phoneMenuOpen, $phoneView } from './store'

afterEach(() => {
  $phone.set(false)
  $phoneMenuOpen.set(false)
  $phoneView.set('workspace')
  window.location.hash = ''
})

test('Back unwinds one layer at a time and then leaves the app', () => {
  window.location.hash = '#/bots'
  $phone.set(true)
  $phoneView.set('preview')
  $phoneMenuOpen.set(true)

  expect(goBack()).toBe(true)
  expect($phoneMenuOpen.get()).toBe(false)
  expect(goBack()).toBe(true)
  expect($phoneView.get()).toBe('files')
  expect(goBack()).toBe(true)
  expect($phoneView.get()).toBe('workspace')
  expect(goBack()).toBe(true)
  expect(window.location.hash).toBe('#/')
  expect(goBack()).toBe(false)
})

test('Back returns from a page to the chat that was open', () => {
  $selectedStoredSessionId.set('abc')
  window.location.hash = '#/inbox'

  expect(goBack()).toBe(true)
  expect(window.location.hash).toBe('#/abc')
  $selectedStoredSessionId.set(null)
})

test('Back closes an open menu before the sidebar behind it', () => {
  $phoneMenuOpen.set(true)
  document.body.innerHTML = '<div role="menu" data-state="open"></div>'
  const keys: string[] = []
  const onKey = (event: KeyboardEvent) => keys.push(event.key)
  document.addEventListener('keydown', onKey)

  expect(goBack()).toBe(true)
  expect(keys).toEqual(['Escape'])
  expect($phoneMenuOpen.get()).toBe(true)

  document.removeEventListener('keydown', onKey)
  document.body.innerHTML = ''
  expect(goBack()).toBe(true)
  expect($phoneMenuOpen.get()).toBe(false)
})

test('Back stops editing a message instead of leaving the app', () => {
  document.body.innerHTML = '<div data-slot="aui_edit-composer-root"><div contenteditable="true"></div></div>'
  const onKey = vi.fn()
  document.querySelector('[contenteditable]')!.addEventListener('keydown', onKey)

  expect(goBack()).toBe(true)
  expect(onKey).toHaveBeenCalledOnce()
  document.body.innerHTML = ''
})

test('Back uses the way back a setup screen offers', () => {
  document.body.innerHTML = '<div class="setup-screen"><button data-phone-back></button></div>'
  const clicked = vi.fn()
  document.querySelector('button')!.addEventListener('click', clicked)

  expect(goBack()).toBe(true)
  expect(clicked).toHaveBeenCalledOnce()

  document.body.innerHTML = ''
  expect(goBack()).toBe(false)
})
