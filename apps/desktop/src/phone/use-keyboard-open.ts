import { useEffect, useState } from 'react'

const KEYBOARD_MIN_PX = 150

/** True while the on-screen keyboard covers part of the page. */
export function useKeyboardOpen(): boolean {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const viewport = window.visualViewport

    if (!viewport) {
      return
    }

    // The tallest this orientation has been is the height without a keyboard.
    let full = { height: viewport.height, width: viewport.width }

    const measure = () => {
      if (Math.abs(viewport.width - full.width) > 1 || viewport.height > full.height) {
        full = { height: viewport.height, width: viewport.width }
      }

      setOpen(full.height - viewport.height > KEYBOARD_MIN_PX)
    }

    viewport.addEventListener('resize', measure)

    return () => viewport.removeEventListener('resize', measure)
  }, [])

  return open
}
