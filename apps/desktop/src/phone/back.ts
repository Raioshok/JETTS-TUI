// Android's Back button: close what is on top, then go to the chat. Android
// leaves the app when nothing here takes the event.

import { appViewForPath } from '@/app/routes'

import { $phone, $phoneMenuOpen, $phoneView, showPhoneView } from './store'

export function goBack(): boolean {
  if ($phoneMenuOpen.get()) {
    $phoneMenuOpen.set(false)

    return true
  }

  // Setup screens cover everything and name their own way back.
  const setupBack = document.querySelector<HTMLElement>('.setup-screen [data-phone-back]')

  if (setupBack) {
    setupBack.click()

    return true
  }

  // Dialogs, menus and overlays all close on Escape.
  if (document.querySelector('[role="dialog"][data-state="open"], [role="menu"][data-state="open"], [data-overlay-surface]')) {
    const target = document.activeElement ?? document.body
    target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, code: 'Escape', key: 'Escape' }))

    return true
  }

  if ($phone.get() && $phoneView.get() !== 'workspace') {
    showPhoneView($phoneView.get() === 'preview' ? 'files' : 'workspace')

    return true
  }

  if (appViewForPath(window.location.hash.slice(1) || '/') !== 'chat') {
    window.location.hash = '#/'

    return true
  }

  return false
}

if (window.JettsAndroid) {
  window.addEventListener('jettstui:back', event => goBack() && event.preventDefault())
}
