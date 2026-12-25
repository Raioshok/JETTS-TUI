import { describe, expect, it } from 'vitest'

import { configChanges } from './config-changes'

describe('configChanges', () => {
  it('sends only the edited leaves, and lists whole', () => {
    const before = { agent: { effort: 'low', turns: 5 }, tools: ['a', 'b'], voice: { on: true } }

    expect(configChanges(before, { ...before, agent: { effort: 'high', turns: 5 }, tools: ['a'] })).toEqual({
      agent: { effort: 'high' },
      tools: ['a']
    })
    expect(configChanges(before, structuredClone(before))).toEqual({})
  })

  it('keeps the model and its context length together', () => {
    const before = { model: 'm1', model_context_length: 0 }

    expect(configChanges(before, { ...before, model_context_length: 9 })).toEqual({
      model: 'm1',
      model_context_length: 9
    })
  })
})
