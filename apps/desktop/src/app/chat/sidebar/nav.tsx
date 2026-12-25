import { useStore } from '@nanostores/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

import { returnToChat } from '@/app/return-to-chat'
import { Codicon } from '@/components/ui/codicon'
import { ContextMenu, ContextMenuContent, ContextMenuTrigger } from '@/components/ui/context-menu'
import { DisclosureCaret } from '@/components/ui/disclosure-caret'
import { KbdGroup } from '@/components/ui/kbd'
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from '@/components/ui/sidebar'
import { TipKeybindLabel } from '@/components/ui/tooltip'
import { useContributions } from '@/contrib/react/use-contributions'
import { useI18n } from '@/i18n'
import { comboTokens } from '@/lib/keybinds/combo'
import { cn } from '@/lib/utils'
import { $codeMode, enterCodeMode, exitCodeMode } from '@/store/code-mode'
import { $inboxCount } from '@/store/inbox'
import { $bindings } from '@/store/keybinds'
import { $collapsedNavGroups, toggleNavGroup } from '@/store/nav-groups'
import { openRouteTile } from '@/store/route-tiles'
import type { SplitDir } from '@/store/session-states'

import { BUILTIN_PAGES } from '../../builtin-pages'
import { type Destination, INBOX_DESTINATION, isAtDestination, NAV_GROUPS } from '../../navigation'
import { startNewSession } from '../../new-session'
import { appViewForPath, navigateToWorkspacePage, SIDEBAR_NAV_AREA, type SidebarNavContribution } from '../../routes'

import { CONTEXT_SPLIT_KIT, SplitSubmenu } from './split-submenu'

/** Chat | Code. Code is a layout around the same chat (file tree + editor), not
 *  a page, so both return to the chat first. */
function ModeSwitch() {
  const { t } = useI18n()
  const navigate = useNavigate()
  const onChat = appViewForPath(useLocation().pathname) === 'chat'
  const codeMode = useStore($codeMode)

  const modes = [
    { active: !codeMode, id: 'chat', label: t.titlebar.modeChat, select: exitCodeMode },
    { active: codeMode, id: 'code', label: t.titlebar.modeCode, select: enterCodeMode }
  ]

  return (
    <div
      aria-label={t.titlebar.modeSwitcher}
      className="mb-2 grid grid-cols-2 gap-0.5 rounded-lg bg-(--ui-control-active-background) p-0.5"
      data-slot="nav-mode"
      role="group"
    >
      {modes.map(mode => (
        <button
          aria-current={onChat && mode.active ? 'page' : undefined}
          className={cn(
            'h-6 cursor-pointer rounded-md text-[0.8125rem] font-medium transition-colors [-webkit-app-region:no-drag]',
            onChat && mode.active
              ? 'bg-(--ui-bg-elevated) text-foreground shadow-xs'
              : 'text-(--ui-text-tertiary) hover:text-foreground'
          )}
          key={mode.id}
          onClick={() => {
            mode.select()

            if (!onChat) {
              returnToChat(navigate)
            }
          }}
          type="button"
        >
          {mode.label}
        </button>
      ))}
    </div>
  )
}

interface NavRowProps {
  active?: boolean
  badge?: number
  codicon: string
  id: string
  keybind?: string
  label: string
  onSelect: () => void
  onSplit?: (dir: SplitDir) => void
  trailing?: React.ReactNode
}

function NavRow({ active, badge, codicon, id, keybind, label, onSelect, onSplit, trailing }: NavRowProps) {
  const { t } = useI18n()
  const ref = useRef<HTMLButtonElement>(null)

  // A page opened from elsewhere (palette, link) can sit below the fold here.
  useEffect(() => {
    if (active) {
      ref.current?.scrollIntoView?.({ block: 'nearest' })
    }
  }, [active])

  const button = (
    <SidebarMenuButton
      aria-current={active ? 'page' : undefined}
      className={cn(
        // no-drag: the top rows sit under the titlebar's drag strips, which win
        // hit-testing over the DOM and have swallowed clicks on Linux/WSLg.
        'flex h-6.5 w-full justify-start gap-2 rounded-md px-2 text-left text-[0.8125rem] text-(--ui-text-secondary) [-webkit-app-region:no-drag] hover:bg-(--ui-control-hover-background) hover:text-foreground',
        active && 'bg-(--ui-control-active-background) font-medium text-foreground'
      )}
      data-nav={id}
      onClick={onSelect}
      ref={ref}
      tooltip={keybind ? { children: <TipKeybindLabel actionId={keybind} text={label} /> } : label}
      type="button"
    >
      <Codicon
        className="grid size-4 shrink-0 place-items-center text-(--ui-text-tertiary)"
        name={codicon}
        size="1rem"
      />
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {badge ? (
        <span
          className="grid h-4 min-w-4 shrink-0 place-items-center rounded-full bg-(--ui-accent) px-1 text-[0.6875rem] font-semibold tabular-nums leading-none text-(--ui-bg-elevated)"
          data-slot="nav-badge"
        >
          {badge > 99 ? '99+' : badge}
        </span>
      ) : null}
      {trailing}
    </SidebarMenuButton>
  )

  return (
    <SidebarMenuItem>
      {onSplit ? (
        <ContextMenu>
          <ContextMenuTrigger asChild>{button}</ContextMenuTrigger>
          <ContextMenuContent aria-label={label}>
            <SplitSubmenu kit={CONTEXT_SPLIT_KIT} label={t.sidebar.row.openInSplit} onSplit={onSplit} />
          </ContextMenuContent>
        </ContextMenu>
      ) : (
        button
      )}
    </SidebarMenuItem>
  )
}

/** The New session row's shortcut: shown on hover, and flashed when pressed. */
function NewSessionShortcut() {
  const combo = useStore($bindings)['session.new']?.[0]
  const [flash, setFlash] = useState(false)

  useEffect(() => {
    let timeout: ReturnType<typeof setTimeout> | undefined

    const onShortcut = () => {
      setFlash(true)
      clearTimeout(timeout)
      timeout = setTimeout(() => setFlash(false), 140)
    }

    window.addEventListener('jettstui:new-session-shortcut', onShortcut)

    return () => {
      window.removeEventListener('jettstui:new-session-shortcut', onShortcut)
      clearTimeout(timeout)
    }
  }, [])

  return combo ? (
    <KbdGroup className={cn('ml-auto opacity-55', flash && 'opacity-100')} keys={comboTokens(combo)} size="sm" />
  ) : null
}

export function SidebarNav({ onNewSessionSplit }: { onNewSessionSplit: (dir: SplitDir) => void }) {
  const { t } = useI18n()
  const s = t.sidebar
  const navigate = useNavigate()
  const { pathname, search } = useLocation()
  const collapsed = useStore($collapsedNavGroups)
  const inboxCount = useStore($inboxCount)
  const contributions = useContributions(SIDEBAR_NAV_AREA)

  // Plugins pair a page with a row here; each joins the group it names.
  const contributed = useMemo(
    () =>
      contributions.flatMap(({ data, id }) => {
        const { codicon = 'plug', group, label, path } = (data ?? {}) as Partial<SidebarNavContribution>

        return path?.startsWith('/') && label
          ? [{ codicon, group: NAV_GROUPS.some(known => known.id === group) ? group : 'build', id, label, route: path }]
          : []
      }),
    [contributions]
  )

  const row = (item: Destination, label = s.nav[item.id], badge?: number) => (
    <NavRow
      active={isAtDestination(item.route, pathname, search)}
      badge={badge}
      codicon={item.codicon}
      id={item.id}
      key={item.id}
      keybind={item.keybind}
      label={label}
      onSelect={() => navigateToWorkspacePage(navigate, item.route)}
      // Settings and the Command Center need the app shell around them.
      onSplit={item.route in BUILTIN_PAGES || !(item.id in s.nav) ? dir => openRouteTile(item.route, dir) : undefined}
    />
  )

  return (
    <div className="flex min-h-0 shrink flex-col pt-2" data-region="nav">
      <ModeSwitch />
      <SidebarMenu className="shrink-0 gap-px">
        <NavRow
          codicon="add"
          id="new-session"
          keybind="session.new"
          label={s.nav['new-session']}
          onSelect={startNewSession}
          onSplit={onNewSessionSplit}
          trailing={<NewSessionShortcut />}
        />
        {row(INBOX_DESTINATION, s.nav.inbox, inboxCount)}
      </SidebarMenu>

      {/* On a short window the groups scroll so the sessions keep their share. */}
      <div className="scrollbar-dt min-h-0 shrink overflow-y-auto overflow-x-hidden pb-3 [mask-image:linear-gradient(to_bottom,black_calc(100%-0.75rem),transparent)]">
        {NAV_GROUPS.map(group => {
          const open = !collapsed.includes(group.id)

          return (
            <section className="mt-2" key={group.id}>
              <button
                aria-expanded={open}
                className="group/nav flex h-6 w-full cursor-pointer items-center gap-1 rounded-md px-2 text-left text-xs font-medium text-(--ui-text-tertiary) hover:text-foreground"
                onClick={() => toggleNavGroup(group.id)}
                type="button"
              >
                <span>{s.navGroups[group.id]}</span>
                <DisclosureCaret
                  className={cn(
                    'transition-opacity',
                    open && 'opacity-0 group-hover/nav:opacity-100 group-focus-visible/nav:opacity-100'
                  )}
                  open={open}
                />
              </button>
              {open && (
                <SidebarMenu className="gap-px">
                  {group.items.map(item => row(item))}
                  {contributed.filter(item => item.group === group.id).map(item => row(item, item.label))}
                </SidebarMenu>
              )}
            </section>
          )
        })}
      </div>
    </div>
  )
}
