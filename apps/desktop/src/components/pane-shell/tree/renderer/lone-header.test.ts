import { describe, expect, it } from 'vitest'

import { forceLoneHeaderForPanes, zoneStripTabs } from './lone-header'

describe('forceLoneHeaderForPanes', () => {
  const chrome =
    (placement?: string, uncloseable = false) =>
    () => ({ placement, uncloseable })

  const noCollapse = () => false

  it('forces a header for session-tile ids even without registered chrome', () => {
    expect(forceLoneHeaderForPanes(['session-tile:abc'], () => ({}), noCollapse)).toBe(true)
  })

  it('forces a header for closeable placement:main panes', () => {
    expect(forceLoneHeaderForPanes(['workspace'], chrome('main', true), noCollapse)).toBe(false)
    expect(forceLoneHeaderForPanes(['some-page'], chrome('main', false), noCollapse)).toBe(true)
  })

  it('forces a header for a lone collapse tool pane', () => {
    expect(
      forceLoneHeaderForPanes(
        ['terminal'],
        () => ({}),
        id => id === 'terminal'
      )
    ).toBe(true)
  })

  it('leaves a lone uncloseable workspace headerless', () => {
    expect(forceLoneHeaderForPanes(['workspace'], chrome('main', true), noCollapse)).toBe(false)
  })
})

describe('zoneStripTabs', () => {
  const isChat = (id: string) => id === 'workspace' || id.startsWith('session-tile:')
  const shown = ['workspace', 'session-tile:a', 'terminal', 'session-tile:b']

  it('never lines chats up as tabs: only the active one shows', () => {
    expect(zoneStripTabs(shown, 'session-tile:b', isChat)).toEqual(['terminal', 'session-tile:b'])
  })

  it('keeps a way back to the chat while a tool pane is active', () => {
    expect(zoneStripTabs(shown, 'terminal', isChat)).toEqual(['workspace', 'terminal'])
  })
})
