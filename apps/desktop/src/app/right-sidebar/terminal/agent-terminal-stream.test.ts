import { describe, expect, it } from 'vitest'

import { registerAgentTerminalWriter, writeAgentTerminalChunk } from './agent-terminal-stream'

const replay = (procId: string) => {
  let text = ''
  registerAgentTerminalWriter(procId, chunk => (text += chunk))()

  return text
}

describe('agent terminal history', () => {
  it('forgets the longest-quiet closed processes but never an open one', () => {
    writeAgentTerminalChunk('open', 'still here')
    const close = registerAgentTerminalWriter('open', () => {})
    writeAgentTerminalChunk('old', 'gone')

    for (let i = 0; i < 60; i++) {
      writeAgentTerminalChunk(`p${i}`, String(i))
    }

    close()
    expect(replay('open')).toBe('still here')
    expect(replay('old')).toBe('')
    expect(replay('p59')).toBe('59')
  })
})
