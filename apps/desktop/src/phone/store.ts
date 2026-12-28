// The phone layout: one full-screen view at a time, switched from a bottom bar.
// Only in a browser or the Android app; a narrow desktop window keeps its panes.

import { atom } from 'nanostores'

import { $terminalTakeover, setTerminalTakeover } from '@/app/right-sidebar/store'
import { NEW_CHAT_ROUTE, sessionRoute } from '@/app/routes'
import { PANE_TOGGLE_REVEAL_EVENT } from '@/components/pane-shell'
import { $revealedPane } from '@/components/pane-shell/tree/store'
import { CHAT_SIDEBAR_PANE_ID, FILE_BROWSER_PANE_ID } from '@/store/layout'
import { $reviewOpen, openReview, REVIEW_PANE_ID } from '@/store/review'
import { $selectedStoredSessionId } from '@/store/session'

const PHONE_QUERY = '(max-width: 640px), (max-height: 480px) and (pointer: coarse)'

const inBrowser = typeof document !== 'undefined' && Boolean(document.documentElement.dataset.shell)
const query = inBrowser ? window.matchMedia?.(PHONE_QUERY) : undefined

export const $phone = atom(Boolean(query?.matches))
export const $phoneView = atom('workspace')
export const $phoneMenuOpen = atom(false)

export function showPhoneView(id: string): void {
  $phoneMenuOpen.set(false)

  if (id === 'terminal') {
    setTerminalTakeover(true)
  } else if (id === 'review' && !$reviewOpen.get()) {
    openReview()
  }

  $phoneView.set(id)
}

/** Leave a page for the chat that was open before it. */
export function returnToChat(): void {
  const id = $selectedStoredSessionId.get()
  window.location.hash = `#${id ? sessionRoute(id) : NEW_CHAT_ROUTE}`
}

const PANE_BY_ALIAS: Record<string, string> = { [FILE_BROWSER_PANE_ID]: 'files', [REVIEW_PANE_ID]: 'review' }

/** Anything in the app that asks for a pane switches to it here. */
export function watchPhoneReveals(): () => void {
  const onReveal = (event: Event) => {
    const { id, mode } = (event as CustomEvent<{ id: string; mode: 'close' | 'open' | 'toggle' }>).detail

    if (id === CHAT_SIDEBAR_PANE_ID) {
      $phoneMenuOpen.set(mode === 'toggle' ? !$phoneMenuOpen.get() : mode === 'open')
    } else if (mode !== 'close') {
      showPhoneView(PANE_BY_ALIAS[id] ?? id)
    }
  }

  window.addEventListener(PANE_TOGGLE_REVEAL_EVENT, onReveal)

  const stops = [
    $revealedPane.listen(pane => pane && showPhoneView(pane.id)),
    $terminalTakeover.listen(open => {
      if (open) {
        showPhoneView('terminal')
      } else if ($phoneView.get() === 'terminal') {
        $phoneView.set('workspace')
      }
    })
  ]

  return () => {
    window.removeEventListener(PANE_TOGGLE_REVEAL_EVENT, onReveal)
    stops.forEach(stop => stop())
  }
}

function applyPhone(phone: boolean) {
  document.documentElement.toggleAttribute('data-phone', phone)
  $phone.set(phone)
}

if (query) {
  applyPhone(query.matches)
  query.addEventListener('change', event => applyPhone(event.matches))
}
