import { useStore } from '@nanostores/react'
import { useEffect, useRef, useState } from 'react'

import { TerminalPaneChrome } from '@/app/right-sidebar/terminal/chrome'
import { cn } from '@/lib/utils'

import { $stickyKeys, pressTerminalKey, type StickyKey, TERMINAL_KEYS, toggleStickyKey } from './terminal-keys'

const COVER_CHECK_MS = 150

/** The terminal tab. The Android app puts its own terminal over this area. */
export function PhoneTerminal({ active }: { active: boolean }) {
  return window.JettsAndroid?.showTerminal ? <NativeTerminalArea active={active} /> : <WebTerminal />
}

function NativeTerminalArea({ active }: { active: boolean }) {
  const area = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const element = area.current

    if (!active || !element) {
      return
    }

    let shown = ''

    // The native terminal is drawn over the page, so it steps aside for
    // whatever the page puts there: the menu, a dialog, the command palette.
    const place = () => {
      const { bottom, left, right, top } = element.getBoundingClientRect()
      const covered = !element.contains(document.elementFromPoint((left + right) / 2, (top + bottom) / 2))
      const next = covered ? '' : `${top}:${bottom}:${window.innerHeight}`

      if (next === shown) {
        return
      }

      shown = next

      if (covered) {
        window.JettsAndroid?.hideTerminal?.()
      } else {
        window.JettsAndroid?.showTerminal?.(top / window.innerHeight, bottom / window.innerHeight)
      }
    }

    place()
    const coverCheck = setInterval(place, COVER_CHECK_MS)

    const observer = new ResizeObserver(place)
    observer.observe(element)
    window.addEventListener('resize', place)

    return () => {
      clearInterval(coverCheck)
      observer.disconnect()
      window.removeEventListener('resize', place)
      window.JettsAndroid?.hideTerminal?.()
    }
  }, [active])

  return <div className="min-h-0 flex-1" ref={area} />
}

function WebTerminal() {
  return (
    <>
      <div className="flex min-h-0 flex-1">
        <TerminalPaneChrome />
      </div>
      <TerminalKeys />
    </>
  )
}

function TerminalKeys() {
  const sticky = useStore($stickyKeys)
  const [pressed, setPressed] = useState<null | string>(null)

  return (
    <div className="flex h-11 shrink-0 overflow-x-auto border-t border-(--ui-stroke-tertiary) [scrollbar-width:none]">
      {TERMINAL_KEYS.map(key => {
        const isSticky = key.id === 'ctrl' || key.id === 'alt'

        return (
          <button
            aria-label={key.name}
            aria-pressed={isSticky ? sticky.has(key.id as StickyKey) : undefined}
            className={cn(
              'h-full min-w-11 flex-1 shrink-0 px-2 font-mono text-[0.8125rem] text-(--ui-text-secondary) transition-colors duration-100',
              (pressed === key.id || sticky.has(key.id as StickyKey)) &&
                'bg-(--ui-control-active-background) text-foreground'
            )}
            key={key.id}
            onClick={() => (isSticky ? toggleStickyKey(key.id as StickyKey) : pressTerminalKey(key.sequence!))}
            onPointerCancel={() => setPressed(null)}
            // Keeps the on-screen keyboard open: the terminal never loses focus.
            onPointerDown={event => {
              event.preventDefault()
              setPressed(key.id)
            }}
            onPointerUp={() => setPressed(null)}
            type="button"
          >
            {key.label}
          </button>
        )
      })}
    </div>
  )
}
