import { atom, computed } from 'nanostores'

import { Codecs, persistentAtom } from '@/lib/persisted'

/** The details column beside the chat (plan, changes, environment, running). */
const $sessionDetailsOpen = persistentAtom('jettstui.desktop.sessionDetails', true, Codecs.bool)

/** Is there room for the column beside a readable chat? Measured by the chat
 *  surface. When there is not, the column only floats over the chat on request. */
export const $sessionDetailsFits = atom(true)
export const $sessionDetailsFloating = atom(false)

export const $sessionDetailsVisible = computed(
  [$sessionDetailsFits, $sessionDetailsOpen, $sessionDetailsFloating],
  (fits, open, floating) => (fits ? open : floating)
)

export function toggleSessionDetails(): void {
  const target = $sessionDetailsFits.get() ? $sessionDetailsOpen : $sessionDetailsFloating
  target.set(!target.get())
}
