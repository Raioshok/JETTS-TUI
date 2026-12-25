import { expect, it } from 'vitest'

import { $sessionDetailsFits, $sessionDetailsVisible, toggleSessionDetails } from './session-details'

it('never covers a narrow chat unless asked, and keeps the wide choice', () => {
  expect($sessionDetailsVisible.get()).toBe(true)

  $sessionDetailsFits.set(false)
  expect($sessionDetailsVisible.get()).toBe(false)
  toggleSessionDetails()
  expect($sessionDetailsVisible.get()).toBe(true)
  toggleSessionDetails()

  $sessionDetailsFits.set(true)
  expect($sessionDetailsVisible.get()).toBe(true)
})
