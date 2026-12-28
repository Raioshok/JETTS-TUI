import './back'

import { useStore } from '@nanostores/react'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'

import { startNewSession } from '@/app/new-session'
import { appViewForPath, isOverlayView } from '@/app/routes'
import { hiddenPaneProps, PaneGroupContext, PaneVisibleContext } from '@/components/pane-shell/pane-visibility'
import { Button } from '@/components/ui/button'
import { Codicon } from '@/components/ui/codicon'
import { ContribBoundary } from '@/contrib/react/boundary'
import { useContributions } from '@/contrib/react/use-contributions'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import { openCommandPalette } from '@/store/command-palette'
import { $activeSessionId } from '@/store/session'
import { toggleSessionDetails } from '@/store/session-details'

import { $phoneMenuOpen, $phoneView, returnToChat, showPhoneView, watchPhoneReveals } from './store'
import { PhoneTerminal } from './terminal'
import { useKeyboardOpen } from './use-keyboard-open'

/** Which bottom-bar button a view belongs to. Anything else is a chat. */
const TAB_OF: Record<string, string> = { files: 'files', preview: 'files', review: 'review', terminal: 'terminal' }

export function PhoneShell() {
  const { t } = useI18n()
  const location = useLocation()
  const panes = useContributions('panes')
  const wanted = useStore($phoneView)
  const menuOpen = useStore($phoneMenuOpen)
  const keyboardOpen = useKeyboardOpen()
  const hasSession = Boolean(useStore($activeSessionId))
  // A closed chat tab or preview has no pane left to show.
  const view = panes.some(pane => pane.id === wanted) ? wanted : 'workspace'
  const appView = appViewForPath(location.pathname)
  // Pages from the menu belong to no tab.
  const tab = TAB_OF[view] ?? (appView === 'chat' ? 'chat' : '')

  useEffect(watchPhoneReveals, [])

  useEffect(() => {
    $phoneMenuOpen.set(false)

    if (!isOverlayView(appViewForPath(location.pathname))) {
      $phoneView.set('workspace')
    }
  }, [location.key, location.pathname])

  // Once opened, a view stays mounted so it keeps its scroll position.
  const opened = useRef(new Set<string>())
  opened.current.add(view)

  const menu = panes.find(pane => pane.id === 'sessions')
  const title = view === 'terminal' ? t.titlebar.terminal : tab === 'files' ? t.titlebar.files : undefined

  const tabs = [
    { icon: 'comment-discussion', id: 'chat', label: t.titlebar.modeChat, view: 'workspace' },
    { icon: 'folder-opened', id: 'files', label: t.titlebar.files, view: 'files' },
    { icon: 'terminal', id: 'terminal', label: t.titlebar.terminal, view: 'terminal' },
    { icon: 'diff', id: 'review', label: t.titlebar.changes, view: 'review' }
  ]

  return (
    <>
      <header className="flex h-12 shrink-0 items-center gap-1 px-2" data-slot="titlebar">
        <BarButton icon="menu" label={t.titlebar.showSidebar} onClick={() => $phoneMenuOpen.set(true)} />
        {view === 'preview' && (
          <BarButton icon="arrow-left" label={t.titlebar.back} onClick={() => showPhoneView('files')} />
        )}
        <h1 className="min-w-0 flex-1 truncate px-1 text-[0.9375rem] font-medium">
          {title ?? (tab === 'review' ? t.titlebar.changes : appView === 'chat' ? paneTitle(panes, view) : '')}
        </h1>
        <BarButton icon="search" label={t.titlebar.search} onClick={openCommandPalette} />
        {tab === 'chat' && appView === 'chat' && (
          <>
            {hasSession && <BarButton icon="info" label={t.titlebar.details} onClick={toggleSessionDetails} />}
            <BarButton icon="add" label={t.sidebar.nav['new-session']} onClick={startNewSession} />
          </>
        )}
      </header>

      <main className="relative min-h-0 flex-1 overflow-hidden">
        {panes
          .filter(pane => pane.id !== 'sessions' && opened.current.has(pane.id))
          .map(pane => (
            <PhoneView active={pane.id === view} id={pane.id} key={pane.id}>
              {pane.id === 'terminal' ? <PhoneTerminal active={view === 'terminal'} /> : pane.render?.()}
            </PhoneView>
          ))}
      </main>

      {!keyboardOpen && (
        <nav
          aria-label={t.titlebar.modeSwitcher}
          className="phone-nav grid shrink-0 grid-cols-4 border-t border-(--ui-stroke-tertiary) bg-(--ui-sidebar-surface-background)"
        >
          {tabs.map(item => (
            <button
              aria-current={item.id === tab ? 'page' : undefined}
              className={cn(
                'flex h-14 flex-col items-center justify-center gap-1 text-[0.6875rem] transition-colors duration-150',
                item.id === tab ? 'text-foreground' : 'text-(--ui-text-tertiary)'
              )}
              key={item.id}
              onClick={() => {
                showPhoneView(item.view)

                if (item.id === 'chat' && appView !== 'chat') {
                  returnToChat()
                }
              }}
              type="button"
            >
              <span
                className={cn(
                  'grid h-7 w-14 place-items-center rounded-full transition-colors duration-200',
                  item.id === tab && 'bg-(--ui-control-active-background)'
                )}
              >
                <Codicon name={item.icon} size="1.125rem" />
              </span>
              {item.label}
            </button>
          ))}
        </nav>
      )}

      <PhoneMenu open={menuOpen}>{menu?.render?.()}</PhoneMenu>
    </>
  )
}

function paneTitle(panes: ReturnType<typeof useContributions>, id: string) {
  return panes.find(pane => pane.id === id)?.title ?? ''
}

function BarButton({ icon, label, onClick }: { icon: string; label: string; onClick: () => void }) {
  return (
    <Button aria-label={label} className="size-11 shrink-0" onClick={onClick} size="icon" type="button" variant="ghost">
      <Codicon name={icon} size="1.125rem" />
    </Button>
  )
}

function PhoneView({ active, children, id }: { active: boolean; children: ReactNode; id: string }) {
  return (
    <section
      aria-hidden={!active || undefined}
      className={cn(
        'absolute inset-0 flex flex-col overflow-auto bg-(--ui-bg-editor)',
        // The terminal is drawn over its slot, which must have no size while hidden.
        !active && (id === 'terminal' ? 'hidden' : 'pointer-events-none invisible'),
        active && id !== 'terminal' && 'phone-view-enter'
      )}
      data-tree-group={`phone-${id}`}
      {...hiddenPaneProps(!active)}
    >
      <PaneGroupContext.Provider value={`phone-${id}`}>
        <PaneVisibleContext.Provider value={active}>
          <ContribBoundary id={id}>{children}</ContribBoundary>
        </PaneVisibleContext.Provider>
      </PaneGroupContext.Provider>
    </section>
  )
}

const SWIPE_CLOSE_PX = 60

function PhoneMenu({ children, open }: { children: ReactNode; open: boolean }) {
  const { t } = useI18n()
  const panel = useRef<HTMLDivElement>(null)
  const start = useRef<null | { x: number; y: number }>(null)
  // First open mounts it; after that it only slides, so its lists stay loaded.
  const [mounted, setMounted] = useState(open)

  useEffect(() => {
    if (!open) {
      return
    }

    setMounted(true)
    panel.current?.focus()

    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && !event.defaultPrevented && $phoneMenuOpen.set(false)
    window.addEventListener('keydown', onKey)

    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  return (
    <div className={cn('fixed inset-0 z-80', !open && 'pointer-events-none')} inert={!open}>
      <button
        aria-label={t.titlebar.hideSidebar}
        className={cn(
          'absolute inset-0 bg-black/40 transition-opacity duration-200 ease-out',
          open ? 'opacity-100' : 'opacity-0'
        )}
        onClick={() => $phoneMenuOpen.set(false)}
        type="button"
      />
      <div
        aria-label={t.titlebar.showSidebar}
        aria-modal="true"
        className={cn(
          'phone-menu absolute inset-y-0 left-0 flex w-[min(20rem,86vw)] flex-col overflow-hidden bg-(--ui-sidebar-surface-background) outline-none transition-transform duration-[260ms] ease-[cubic-bezier(0.22,1,0.36,1)]',
          open ? 'translate-x-0 shadow-2xl' : '-translate-x-full'
        )}
        data-tree-group="phone-menu"
        onTouchEnd={event => {
          const end = event.changedTouches[0]
          const from = start.current
          start.current = null

          if (from && from.x - end.clientX > SWIPE_CLOSE_PX && Math.abs(from.y - end.clientY) < SWIPE_CLOSE_PX) {
            $phoneMenuOpen.set(false)
          }
        }}
        onTouchStart={event =>
          void (start.current = { x: event.touches[0].clientX, y: event.touches[0].clientY })
        }
        ref={panel}
        role="dialog"
        tabIndex={-1}
      >
        {mounted && children}
      </div>
    </div>
  )
}
