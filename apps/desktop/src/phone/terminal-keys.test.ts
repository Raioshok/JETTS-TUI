import { beforeEach, expect, test } from 'vitest'

import { $stickyKeys, toggleStickyKey, withStickyKeys } from './terminal-keys'

beforeEach(() => $stickyKeys.set(new Set()))

test('held Ctrl turns the next key into its control code, then lets go', () => {
  toggleStickyKey('ctrl')
  expect(withStickyKeys('c')).toBe('\x03')
  expect(withStickyKeys('c')).toBe('c')
})

test('Alt adds an escape, and a second press releases it', () => {
  toggleStickyKey('alt')
  expect(withStickyKeys('b')).toBe('\x1bb')
  toggleStickyKey('alt')
  toggleStickyKey('alt')
  expect(withStickyKeys('b')).toBe('b')
})

test('Ctrl leaves pasted text and digits alone', () => {
  toggleStickyKey('ctrl')
  expect(withStickyKeys('cd ..')).toBe('cd ..')
  toggleStickyKey('ctrl')
  expect(withStickyKeys('1')).toBe('1')
})
