/**
 * When a lone pane must keep its tab strip (name card + close).
 *
 * Default: a single pane isn't a "tab", so the header auto-hides. Exceptions
 * force it on so a closeable surface never becomes an unclosable dead zone:
 *  - session tiles (`session-tile:*`) — even before chrome registers
 *  - any closeable `placement: 'main'` contribution
 *  - a collapse tool panel dragged into its own zone
 */

export interface LoneHeaderChrome {
  placement?: string
  uncloseable?: boolean
}

export function forceLoneHeaderForPanes(
  shown: readonly string[],
  chromeOf: (id: string) => LoneHeaderChrome,
  isCollapsePane: (id: string) => boolean
): boolean {
  if (shown.some(id => id.startsWith('session-tile:'))) {
    return true
  }

  if (
    shown.some(id => {
      const chrome = chromeOf(id)

      return !chrome.uncloseable && chrome.placement === 'main'
    })
  ) {
    return true
  }

  return shown.length === 1 && isCollapsePane(shown[0])
}

/** The tabs a zone's strip draws. Chats never line up as tabs (the sidebar
 *  switches them), so a zone shows at most ONE chat: the active one, else its
 *  first. Tool panes and pages keep a tab each. */
export function zoneStripTabs(shown: readonly string[], activeId: string, isChat: (id: string) => boolean): string[] {
  const chat = isChat(activeId) ? activeId : shown.find(isChat)

  return shown.filter(id => !isChat(id) || id === chat)
}
