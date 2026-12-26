/**
 * One door for "open this session" — every surface (sidebar, ⌘K, notifications,
 * session switcher, refs, cron/artifacts) goes through here so a chat that's
 * already a tile (or the main tab) is JUMPED TO instead of yanked into main.
 *
 * Intents:
 *   - `in-place` (click / Enter) — focus existing tile/main if on screen; else
 *     load into main (same as the left sessions sidebar).
 *   - `split` (⌘/⌃-click / ⌘-Enter / session refs) — focus if already on screen,
 *     else open beside the current chat (never steals main from under you).
 *   - `window` (⇧⌘-click) — pop into its own window; falls back to `split` when
 *     the bridge has no session-window support.
 */
import { $newChatBot } from '@/store/bots'
import { $selectedStoredSessionId } from '@/store/session'
import { focusedSessionNeedsRoute, focusOpenSession, openSessionTile } from '@/store/session-states'
import { canOpenSessionWindow, openSessionInNewWindow } from '@/store/windows'

import { $workspaceIsPage, appViewForPath, isOverlayView, NEW_CHAT_ROUTE, sessionRoute } from './routes'

export type OpenSessionIntent = 'in-place' | 'split' | 'window'

export type OpenSessionNavigate = (to: string, options?: { replace?: boolean }) => void

/** Read modifiers the way session rows do — meta OR ctrl for split, +shift for window. */
export function openSessionIntentFromModifiers(
  event?: null | { ctrlKey?: boolean; metaKey?: boolean; shiftKey?: boolean }
): OpenSessionIntent {
  if (!event) {
    return 'in-place'
  }

  const mod = Boolean(event.metaKey || event.ctrlKey)

  if (mod && event.shiftKey) {
    return 'window'
  }

  if (mod) {
    return 'split'
  }

  return 'in-place'
}

/**
 * @param navigate Required for `in-place` (route into main when not on screen).
 *   `split` / `window` ignore it — pass a no-op when you don't have a router handle.
 */
export function openSession(
  storedSessionId: string,
  navigate: OpenSessionNavigate,
  intent: OpenSessionIntent = 'in-place'
): void {
  if (!storedSessionId) {
    return
  }

  $newChatBot.set(null)

  let resolved: OpenSessionIntent = intent

  if (resolved === 'window') {
    if (canOpenSessionWindow()) {
      void openSessionInNewWindow(storedSessionId)

      return
    }

    // No pop-out support → open beside instead.
    resolved = 'split'
  }

  if (resolved === 'split') {
    // Already on screen? Front it. openSessionTile would no-op on main without
    // focusing, or try to relocate an existing tile — neither is right for a
    // soft "open beside" link.
    if (focusOpenSession(storedSessionId)) {
      return
    }

    openSessionTile(storedSessionId)

    return
  }

  // Already on screen (open tile, or the main session)? Jump to its tab;
  // otherwise load it into main. From a full page (artifacts, skills, …) a
  // `'main'` hit still has to route back: fronting the workspace tab alone
  // leaves the page showing.
  // Settings floats over the chat, so it has to be routed away too.
  const underSettings = isOverlayView(appViewForPath(window.location.hash.slice(1).split('?')[0]))
  const focused = focusOpenSession(storedSessionId)

  if (focusedSessionNeedsRoute(focused, $workspaceIsPage.get() || underSettings)) {
    navigate(sessionRoute(storedSessionId))
  } else if (underSettings) {
    // Its own tab is in front; only the overlay has to go.
    const main = $selectedStoredSessionId.get()
    navigate(main ? sessionRoute(main) : NEW_CHAT_ROUTE)
  }
}
