/** A dialog, menu, list or full page lying over the chat. Each closes on Escape. */
export function openOverlay(): Element | null {
  return document.querySelector(
    '[role="dialog"][data-state="open"], [role="menu"][data-state="open"], [role="listbox"][data-state="open"], [data-overlay-surface]'
  )
}
