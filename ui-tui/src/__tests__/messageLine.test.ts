import { describe, expect, it } from 'vitest'

import { shouldShowThinkingTrail, splitTextUrls } from '../components/messageLine.js'

describe('shouldShowThinkingTrail', () => {
  it('hides an ordinary reasoning trail when every section is hidden', () => {
    const msg = { role: 'system', text: '', thinking: 'plan' } as const
    expect(shouldShowThinkingTrail(msg, 'hidden', 'hidden', 'hidden')).toBe(false)
  })

  it('shows an ordinary reasoning trail when any section is visible', () => {
    const msg = { role: 'system', text: '', thinking: 'plan' } as const
    expect(shouldShowThinkingTrail(msg, 'collapsed', 'hidden', 'hidden')).toBe(true)
    expect(shouldShowThinkingTrail(msg, 'hidden', 'collapsed', 'hidden')).toBe(true)
    expect(shouldShowThinkingTrail(msg, 'hidden', 'hidden', 'expanded')).toBe(true)
  })

  it('keeps a MoA reference block visible even when every section is hidden (#64657)', () => {
    const msg = {
      role: 'system',
      text: '',
      thinking: '◇ Reference 1/2 — model-a\nadvice-a',
      isMoaReference: true
    } as const

    expect(shouldShowThinkingTrail(msg, 'hidden', 'hidden', 'hidden')).toBe(true)
  })
})

describe('splitTextUrls', () => {
  it('returns plain text when no url is present', () => {
    expect(splitTextUrls('hello world')).toEqual([{ isUrl: false, text: 'hello world' }])
  })

  it('splits out a bare url', () => {
    expect(splitTextUrls('https://example.com/oauth')).toEqual([
      { isUrl: true, text: 'https://example.com/oauth', url: 'https://example.com/oauth' }
    ])
  })

  it('splits out url with surrounding text and trailing punctuation', () => {
    expect(splitTextUrls('Sign in at https://example.com/oauth?code=123. Return here.')).toEqual([
      { isUrl: false, text: 'Sign in at ' },
      { isUrl: true, text: 'https://example.com/oauth?code=123', url: 'https://example.com/oauth?code=123' },
      { isUrl: false, text: '. Return here.' }
    ])
  })

  it('handles parentheses around a url', () => {
    expect(splitTextUrls('(see https://example.com/docs)')).toEqual([
      { isUrl: false, text: '(see ' },
      { isUrl: true, text: 'https://example.com/docs', url: 'https://example.com/docs' },
      { isUrl: false, text: ')' }
    ])
  })
})
