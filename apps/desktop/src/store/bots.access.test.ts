import { describe, expect, it } from 'vitest'

import { botAccess, type BotLimits, withBotAccess } from './bots'

const web = ['web_search', 'web_extract']
const shell = ['terminal']
const every = [...web, ...shell]
const open: BotLimits = { ask_before: [], tools: null }

describe('Bot access', () => {
  it('turns a capability off and back on without leaving a limit behind', () => {
    const limited = withBotAccess(open, shell, 'off', every)

    expect(botAccess(limited, shell)).toBe('off')
    expect(botAccess(limited, web)).toBe('allow')
    expect(withBotAccess(limited, shell, 'allow', every)).toEqual(open)
  })

  it('never reads "everything off" as "everything allowed"', () => {
    const none = [web, shell].reduce((limits, set) => withBotAccess(limits, set, 'off', every), open)

    expect(none.tools).not.toEqual([])
    expect(none.tools).not.toBeNull()
    expect(botAccess(none, web)).toBe('off')
  })

  it('asks per capability and shows hand-made mixes as custom', () => {
    const asking = withBotAccess(open, web, 'ask', every)

    expect(botAccess(asking, web)).toBe('ask')
    expect(asking.tools).toBeNull()
    expect(botAccess({ ask_before: ['web_search'], tools: null }, web)).toBe('custom')
  })
})
