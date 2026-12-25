import { useStore } from '@nanostores/react'
import { useNavigate } from 'react-router-dom'

import { toggleLayoutEditMode } from '@/components/pane-shell/edit-mode'
import { resetLayoutTree } from '@/components/pane-shell/tree/store'
import { Codicon } from '@/components/ui/codicon'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { useI18n } from '@/i18n'
import { $hapticsMuted, toggleHapticsMuted } from '@/store/haptics'
import { $panesFlipped, togglePanesFlipped } from '@/store/layout'
import { useTheme } from '@/themes/context'

import { NAV_GROUPS } from '../../navigation'
import { navigateToWorkspacePage, SETTINGS_ROUTE } from '../../routes'

const SYSTEM_PAGES = NAV_GROUPS.find(group => group.id === 'system')!.items

/** The account button at the foot of the sidebar: who you are, plus the app
 *  settings that used to be loose icons in the title bar. */
export function AccountMenu({
  name,
  onNewProfile,
  subtitle
}: {
  name: string
  onNewProfile: () => void
  subtitle: string
}) {
  const { t } = useI18n()
  const navigate = useNavigate()
  const { resolvedMode, setMode } = useTheme()
  const hapticsMuted = useStore($hapticsMuted)
  const flipped = useStore($panesFlipped)

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="group/user flex w-full cursor-pointer select-none items-center gap-2 rounded-lg px-1.5 py-1.5 text-left transition-colors hover:bg-(--ui-control-hover-background) focus-visible:ring-1 focus-visible:ring-ring/50 focus-visible:outline-hidden data-[state=open]:bg-(--ui-control-active-background)"
        data-slot="account-menu"
      >
        <span
          aria-hidden
          className="grid size-7 shrink-0 place-items-center rounded-full bg-foreground text-xs font-semibold text-background"
        >
          {(name[0] || 'J').toUpperCase()}
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-[0.8125rem] font-medium leading-tight">{name}</span>
          <span className="truncate text-[0.6875rem] leading-tight text-(--ui-text-tertiary)">{subtitle}</span>
        </span>
        <Codicon className="text-(--ui-text-tertiary)" name="chevron-up" size="0.75rem" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-60" side="top">
        {SYSTEM_PAGES.map(page => (
          <DropdownMenuItem key={page.id} onSelect={() => navigateToWorkspacePage(navigate, page.route)}>
            <Codicon name={page.codicon} size="0.875rem" />
            {t.sidebar.nav[page.id]}
          </DropdownMenuItem>
        ))}
        <DropdownMenuItem onSelect={onNewProfile}>
          <Codicon name="person-add" size="0.875rem" />
          {t.profiles.newProfile}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => setMode(resolvedMode === 'dark' ? 'light' : 'dark')}>
          <Codicon name="color-mode" size="0.875rem" />
          {resolvedMode === 'dark' ? t.titlebar.lightMode : t.titlebar.darkMode}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => navigate(`${SETTINGS_ROUTE}?tab=keybinds`)}>
          <Codicon name="keyboard" size="0.875rem" />
          {t.titlebar.openKeybinds}
        </DropdownMenuItem>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            <Codicon name="layout" size="0.875rem" />
            {t.sidebar.account.layout}
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            <DropdownMenuItem onSelect={toggleLayoutEditMode}>{t.sidebar.account.editLayout}</DropdownMenuItem>
            <DropdownMenuItem onSelect={resetLayoutTree}>{t.sidebar.account.resetLayout}</DropdownMenuItem>
            <DropdownMenuCheckboxItem checked={flipped} onCheckedChange={togglePanesFlipped}>
              {t.titlebar.swapSidebarSides}
            </DropdownMenuCheckboxItem>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuCheckboxItem checked={hapticsMuted} onCheckedChange={toggleHapticsMuted}>
          {t.titlebar.muteHaptics}
        </DropdownMenuCheckboxItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
