import { describe, expect, it } from 'vitest'

import { groupNotes, linkWikilinks, resolveNoteLink, splitNote } from './note-text'

const files = ['Dashboard.md', '01-Projects/Alpha/map.md', '02-Knowledge/Alpha.md'].map(path => ({
  modified: 0,
  path,
  size: 1
}))

describe('brain note text', () => {
  it('separates front matter from the body and drops empty properties', () => {
    expect(splitNote('---\ntype: skill\nsource_hash: ""\ntags: []\n---\n\n# Hi')).toEqual({
      body: '\n# Hi',
      properties: [['type', 'skill']]
    })
    expect(splitNote('# Hi\n---\n').body).toBe('# Hi\n---\n')
  })

  it('turns wikilinks into links but leaves code alone', () => {
    expect(linkWikilinks('See [[01-Projects/Alpha/map|the map]] and [[Alpha#Top]]')).toBe(
      'See [the map](#note:01-Projects%2FAlpha%2Fmap) and [Alpha](#note:Alpha)'
    )
    expect(linkWikilinks('`[[raw]]`\n```\n[[raw]]\n```')).toBe('`[[raw]]`\n```\n[[raw]]\n```')
  })

  it('resolves links by path first, then by name', () => {
    expect(resolveNoteLink('01-projects/alpha/MAP', files)).toBe('01-Projects/Alpha/map.md')
    expect(resolveNoteLink('Alpha', files)).toBe('02-Knowledge/Alpha.md')
    expect(resolveNoteLink('Nowhere', files)).toBeUndefined()
  })

  it('groups by top-level folder with loose notes first', () => {
    expect(groupNotes(files).map(([folder, notes]) => [folder, notes.length])).toEqual([
      ['', 1],
      ['01-Projects', 1],
      ['02-Knowledge', 1]
    ])
  })
})
