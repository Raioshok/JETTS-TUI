import { $newChatBot } from '@/store/bots'
import { $newChatProfile, requestFreshSession } from '@/store/profile'
import { submitInNewSession } from '@/store/quick-entry'

/** The one "New session" action (sidebar, shortcut, ⌘K). Clears a leftover
 *  per-profile or Bot target so a plain new chat uses the live profile. */
export function startNewSession(): void {
  clearNewChatTarget()
  requestFreshSession()
}

/** Hand work from a page to the agent: opens a new session and sends `text`. */
export function runInNewSession(text: string): boolean {
  clearNewChatTarget()

  return submitInNewSession(text)
}

function clearNewChatTarget(): void {
  $newChatProfile.set(null)
  $newChatBot.set(null)
}
