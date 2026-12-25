import { focusManager } from '@tanstack/react-query'
import { afterEach, expect, it, vi } from 'vitest'

import { $petOverlayActive } from './pet-overlay'
import { pollsPaused, watchWindowHidden } from './window-hidden'

let stop = () => {}

afterEach(() => {
  stop()
  $petOverlayActive.set(false)
  vi.unstubAllGlobals()
})

it('pauses refresh timers while minimised, but not while the pet overlay is up', () => {
  let emit: (state: { isMinimized: boolean }) => void = () => {}
  vi.stubGlobal('jettstuiDesktop', { onWindowStateChanged: (fn: typeof emit) => ((emit = fn), () => {}) })
  stop = watchWindowHidden()

  expect(pollsPaused()).toBe(false)
  emit({ isMinimized: true })
  expect([pollsPaused(), focusManager.isFocused()]).toEqual([true, false])
  $petOverlayActive.set(true)
  expect([pollsPaused(), focusManager.isFocused()]).toEqual([false, true])
  $petOverlayActive.set(false)
  emit({ isMinimized: false })
  expect([pollsPaused(), focusManager.isFocused()]).toEqual([false, true])
})
