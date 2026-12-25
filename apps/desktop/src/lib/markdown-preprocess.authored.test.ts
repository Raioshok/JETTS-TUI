import { describe, expect, it } from 'vitest'

import { preprocessMarkdown } from './markdown-preprocess'

const FENCE = '```text\nCapture an idea when you have one\nSort the inbox later on\nThen review the results together\n- one\n```'

describe('preprocessMarkdown', () => {
  it('unwraps prose a model fenced, but keeps the fences an author wrote', () => {
    expect(preprocessMarkdown(FENCE)).not.toContain('```')
    expect(preprocessMarkdown(FENCE, true)).toBe(FENCE)
  })
})
