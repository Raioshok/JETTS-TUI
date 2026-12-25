import type { NavigateFunction } from 'react-router-dom'

import { $selectedStoredSessionId } from '@/store/session'

import { navigateToWorkspacePage, NEW_CHAT_ROUTE, sessionRoute } from './routes'

/** Back to the chat the user had open, or a new one when there is none. */
export function returnToChat(navigate: NavigateFunction): void {
  const selected = $selectedStoredSessionId.get()
  navigateToWorkspacePage(navigate, selected ? sessionRoute(selected) : NEW_CHAT_ROUTE)
}
