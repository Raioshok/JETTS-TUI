// Android's Back button: close what is on top, then go to the chat. Android
// leaves the app when nothing here takes the event.

import { appViewForPath } from '@/app/routes'
import { openOverlay } from '@/lib/open-overlay'
import { $sessionDetailsFloating } from '@/store/session-details'

import { $phone, $phoneMenuOpen, $phoneView, returnToChat, showPhoneView } from './store'

export function goBack(): boolean {
  // Setup screens cover everything and name their own way back.
  const setupBack = document.querySelector<HTMLElement>('.setup-screen [data-phone-back]')

  if (setupBack) {
    setupBack.click()

    return true
  }

  // Dialogs, menus, overlays and a message being edited all close on Escape.
  const editing = document.querySelector('[data-slot="aui_edit-composer-root"] [contenteditable]')

  if (openOverlay() || (editing && !$phoneMenuOpen.get())) {
    const target = openOverlay() ? (document.activeElement ?? document.body) : editing!
    target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, code: 'Escape', key: 'Escape' }))

    return true
  }

  if ($phoneMenuOpen.get()) {
    $phoneMenuOpen.set(false)

    return true
  }

  if ($phone.get() && $phoneView.get() !== 'workspace') {
    showPhoneView($phoneView.get() === 'preview' ? 'files' : 'workspace')

    return true
  }

  if (appViewForPath(window.location.hash.slice(1) || '/') !== 'chat') {
    returnToChat()

    return true
  }

  if ($sessionDetailsFloating.get()) {
    $sessionDetailsFloating.set(false)

    return true
  }

  return false
}

if (window.JettsAndroid) {
  window.addEventListener('jettstui:back', event => goBack() && event.preventDefault())
}
