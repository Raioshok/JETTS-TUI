import { afterEach, expect, test, vi } from 'vitest'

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

test('Back uses the way back a setup screen offers', () => {
  document.body.innerHTML = '<div class="setup-screen"><button data-phone-back></button></div>'
  const clicked = vi.fn()
  document.querySelector('button')!.addEventListener('click', clicked)

  expect(goBack()).toBe(true)
  expect(clicked).toHaveBeenCalledOnce()

  document.body.innerHTML = ''
  expect(goBack()).toBe(false)
})
