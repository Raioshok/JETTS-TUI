import { focusManager } from '@tanstack/react-query'
import { atom } from 'nanostores'

import { createRendererLoopPauseController } from '@/lib/renderer-loop-pause'

import { $petOverlayActive } from './pet-overlay'

// The window runs with `backgroundThrottling: false`, so minimising it never
// flips `document.visibilityState` — polls that only check that keep going.
export const $windowHidden = atom(false)

/** True when nobody can see what a poll would refresh. The pet overlay is a
 *  separate window fed from this one, so it counts as being seen. */
export const pollsPaused = (): boolean => $windowHidden.get() && !$petOverlayActive.get()

/** Follow the real window state. Live chat events arrive over the websocket and
 *  are unaffected; only refresh timers stop. Returns the cleanup. */
export function watchWindowHidden(): () => void {
  const sync = () => {
    $windowHidden.set(controller.isPaused())
    focusManager.setFocused(pollsPaused() ? false : undefined)
  }

  const controller = createRendererLoopPauseController(sync, { pauseWhenUnfocused: false })
  const offOverlay = $petOverlayActive.listen(sync)

  return () => {
    offOverlay()
    controller.dispose()
  }
}
