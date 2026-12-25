import { describe, expect, it } from 'vitest'

import { allKeybindActions } from '@/lib/keybinds/actions'

import { $comboIndex, bindingsFor, conflictsFor } from './keybinds'

describe('shipped shortcuts', () => {
  it('every default combo reaches the action that ships it', () => {
    const conflicts = allKeybindActions().flatMap(action =>
      bindingsFor(action.id).flatMap(combo =>
        conflictsFor(action.id, combo).map(other => `${combo}: ${action.id} / ${other}`)
      )
    )

    expect(conflicts).toEqual([])
  })

  it('never binds a bare Shift+letter, which would swallow the first letter of a message', () => {
    expect([...$comboIndex.get().keys()].filter(combo => /^shift\+[a-z]$/.test(combo))).toEqual([])
  })
})
