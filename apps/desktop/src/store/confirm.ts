import { atom } from 'nanostores'

export interface ConfirmRequest {
  confirmLabel: string
  description: string
  onConfirm: () => Promise<void> | void
  title: string
}

/** The one question on screen; `ConfirmHost` renders it. */
export const $confirmRequest = atom<ConfirmRequest | null>(null)

/** Ask before a destructive one-click action. */
export const askConfirm = (request: ConfirmRequest): void => $confirmRequest.set(request)
