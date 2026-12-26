import { describe, expect, it } from 'vitest'

import { diffRows } from '../lib/diffRows.js'

describe('diffRows', () => {
  it('numbers each line from its hunk header, old numbers for removed lines', () => {
    const rows = diffRows(['a/x → b/x', '@@ -117,3 +117,4 @@', ' a', '-b', '+c', '+d', ' e'])

    expect(rows.map(r => [r.kind, r.line])).toEqual([
      ['meta', undefined],
      ['context', 117],
      ['del', 118],
      ['add', 118],
      ['add', 119],
      ['context', 120]
    ])
  })

  it('keeps a removed "-- comment" inside its hunk instead of reading a file header', () => {
    const rows = diffRows(['--- a/q.sql', '+++ b/q.sql', '@@ -1,2 +1 @@', '--- old', ' keep', '--- a/z', '@@ -9 +9 @@', '-x', '+y'])

    expect(rows.map(r => r.kind)).toEqual(['meta', 'meta', 'del', 'context', 'meta', 'meta', 'del', 'add'])
    expect(rows.at(-1)!.line).toBe(9)
  })

  it('colours by sign alone when the hunk header has no numbers', () => {
    expect(diffRows(['@@', '-old', '+new'])).toEqual([
      { kind: 'meta', text: '@@' },
      { kind: 'del', text: '-old' },
      { kind: 'add', text: '+new' }
    ])
  })
})
