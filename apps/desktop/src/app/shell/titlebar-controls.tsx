import { useStore } from '@nanostores/react'
import { type ComponentProps, type MouseEvent, type ReactNode, useEffect, useLayoutEffect } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

import { Button } from '@/components/ui/button'
import { Codicon } from '@/components/ui/codicon'
import { Tip, TipKeybindLabel } from '@/components/ui/tooltip'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import { $phone } from '@/phone/store'
import { openCommandPalette } from '@/store/command-palette'
import { $fileBrowserOpen, $sidebarOpen, toggleFileBrowserOpen, toggleSidebarOpen } from '@/store/layout'
import { $flowPanelOpen } from '@/store/orchestrator-flow'
import { $reviewOpen, toggleReview } from '@/store/review'
import { $currentCwd } from '@/store/session'
import { $sessionDetailsVisible, toggleSessionDetails } from '@/store/session-details'

import { $terminalTakeover, setTerminalTakeover } from '../right-sidebar/store'
import { appViewForPath, isOverlayView } from '../routes'

import { titlebarButtonClass } from './titlebar'
import { publishTitlebarClusters } from './titlebar-drag'

/** Buttons in the fixed right cluster; the shell reserves this much width. */
export const PANE_TOGGLE_COUNT = 5

export interface TitlebarTool {
  id: string
  label: string
  active?: boolean
  className?: string
  disabled?: boolean
  hidden?: boolean
  href?: string
  icon: ReactNode
  onSelect?: (event?: MouseEvent) => void
  /** Keybind action id — when set, the tooltip shows the label + keybind hint. */
  actionId?: string
  title?: string
  to?: string
}

export type TitlebarToolSide = 'left' | 'right'
export type SetTitlebarToolGroup = (id: string, tools: readonly TitlebarTool[], side?: TitlebarToolSide) => void

interface TitlebarControlsProps extends ComponentProps<'div'> {
  leftTools?: readonly TitlebarTool[]
  tools?: readonly TitlebarTool[]
}

/** Keep the titlebar drag strips cut around the clusters as they mount, resize or move. */
function usePublishTitlebarClusters() {
  useLayoutEffect(() => {
    publishTitlebarClusters()

    const ro = new ResizeObserver(publishTitlebarClusters)
    document.querySelectorAll('[data-titlebar-cluster]').forEach(el => ro.observe(el))

    return () => ro.disconnect()
  })

  useEffect(() => {
    window.addEventListener('resize', publishTitlebarClusters)

    return () => window.removeEventListener('resize', publishTitlebarClusters)
  }, [])
}

export function TitlebarControls({ leftTools = [], tools = [] }: TitlebarControlsProps) {
  const { t } = useI18n()
  const navigate = useNavigate()
  const location = useLocation()
  const sidebarOpen = useStore($sidebarOpen)
  const filesOpen = useStore($fileBrowserOpen)
  const reviewOpen = useStore($reviewOpen)
  const terminalOpen = useStore($terminalTakeover)
  const flowOpen = useStore($flowPanelOpen)
  const detailsOpen = useStore($sessionDetailsVisible)
  const phone = useStore($phone)
  const onChat = appViewForPath(location.pathname) === 'chat'
  const hasProject = Boolean(useStore($currentCwd).trim())

  usePublishTitlebarClusters()

  const leftToolbarTools: TitlebarTool[] = [
    {
      actionId: 'view.toggleSidebar',
      icon: <Codicon name="layout-sidebar-left" />,
      id: 'sidebar',
      label: sidebarOpen ? t.titlebar.hideSidebar : t.titlebar.showSidebar,
      onSelect: toggleSidebarOpen
    },
    {
      actionId: 'nav.commandPalette',
      icon: <Codicon name="search" />,
      id: 'search',
      label: t.titlebar.search,
      onSelect: openCommandPalette,
      title: t.titlebar.searchTitle
    },
    {
      icon: <Codicon name="arrow-left" />,
      id: 'history-back',
      label: t.titlebar.back,
      onSelect: () => window.history.back()
    },
    {
      icon: <Codicon name="arrow-right" />,
      id: 'history-forward',
      label: t.titlebar.forward,
      onSelect: () => window.history.forward()
    },
    ...leftTools
  ]

  // One button per side pane, each owning only its own pane. Files and changes
  // need a project folder, so they say so instead of doing nothing.
  const paneToggles: TitlebarTool[] = [
    {
      active: terminalOpen,
      actionId: 'view.showTerminal',
      icon: <Codicon name="terminal" />,
      id: 'terminal',
      label: t.titlebar.terminal,
      onSelect: () => setTerminalTakeover(!terminalOpen)
    },
    {
      active: reviewOpen && hasProject,
      actionId: 'view.toggleReview',
      disabled: !hasProject,
      icon: <Codicon name="diff" />,
      id: 'review',
      label: t.titlebar.changes,
      onSelect: toggleReview
    },
    {
      active: filesOpen && hasProject,
      actionId: 'view.toggleRightSidebar',
      disabled: !hasProject,
      icon: <Codicon name="folder-opened" />,
      id: 'files',
      label: t.titlebar.files,
      onSelect: toggleFileBrowserOpen
    },
    {
      active: flowOpen,
      icon: <Codicon name="type-hierarchy" />,
      id: 'flow',
      label: t.titlebar.flow,
      onSelect: () => $flowPanelOpen.set(!flowOpen)
    },
    {
      active: detailsOpen && onChat,
      disabled: !onChat,
      icon: <Codicon name="layout-sidebar-right" />,
      id: 'details',
      label: t.titlebar.details,
      onSelect: toggleSessionDetails
    }
  ]

  // While a full-screen overlay (settings, command center, …) is open it should
  // visually own the window. These control clusters are `fixed` at a higher
  // z-index than the overlay card, so they'd otherwise bleed over it — hide them
  // and let the overlay's own chrome (close button, drag region) take over.
  // The phone layout has its own bars.
  if (phone || isOverlayView(appViewForPath(location.pathname))) {
    return null
  }

  const visiblePaneTools = tools.filter(tool => !tool.hidden)

  return (
    <>
      <div
        aria-label={t.shell.windowControls}
        className="fixed left-(--titlebar-controls-left) top-(--titlebar-controls-top) z-70 flex translate-y-0.5 flex-row items-center gap-x-1 pointer-events-auto select-none [-webkit-app-region:no-drag]"
        data-titlebar-cluster
      >
        {leftToolbarTools
          .filter(tool => !tool.hidden)
          .map(tool => (
            <TitlebarToolButton key={tool.id} navigate={navigate} tool={tool} />
          ))}
      </div>

      {/*
        Pane-scoped tools (preview's monitor / devtools / refresh / X) render
        as their own fixed cluster. AppShell sets --shell-preview-toolbar-gap
        to either the static cluster's width (file-browser closed → cluster
        sits flush against system tools) or the file-browser pane's width
        (file-browser open → cluster sits flush against the file-browser pane,
        i.e. at the preview pane's right edge). No margin hacks needed.
      */}
      {visiblePaneTools.length > 0 && (
        <div
          aria-label={t.shell.paneControls}
          className="fixed top-[calc(var(--titlebar-controls-top)+var(--right-rail-top-inset,0px))] right-[calc(var(--titlebar-tools-right)+var(--shell-preview-toolbar-gap,0))] z-70 flex flex-row items-center gap-x-1 pointer-events-auto select-none [-webkit-app-region:no-drag]"
          data-titlebar-cluster
        >
          {visiblePaneTools.map(tool => (
            <TitlebarToolButton key={tool.id} navigate={navigate} tool={tool} />
          ))}
        </div>
      )}

      <div
        aria-label={t.shell.appControls}
        className="fixed right-(--titlebar-tools-right) top-(--titlebar-controls-top) z-70 flex flex-row items-center justify-end gap-x-1 pointer-events-auto select-none [-webkit-app-region:no-drag]"
        data-titlebar-cluster
      >
        {paneToggles.map(tool => (
          <TitlebarToolButton key={tool.id} navigate={navigate} tool={tool} />
        ))}
      </div>
    </>
  )
}

function TitlebarToolButton({ navigate, tool }: { navigate: ReturnType<typeof useNavigate>; tool: TitlebarTool }) {
  // Open panes read from the icon's own strength, not a background chip.
  const className = cn(
    titlebarButtonClass,
    'bg-transparent select-none',
    tool.active && 'text-foreground',
    tool.className
  )

  const tooltipLabel = tool.actionId ? (
    <TipKeybindLabel actionId={tool.actionId} text={tool.title ?? tool.label} />
  ) : (
    (tool.title ?? tool.label)
  )

  if (tool.href) {
    return (
      <Tip label={tooltipLabel}>
        <Button asChild className={className} size="icon-titlebar" variant="ghost">
          <a
            aria-label={tool.label}
            href={tool.href}
            onPointerDown={event => event.stopPropagation()}
            rel="noreferrer"
            target="_blank"
          >
            {tool.icon}
          </a>
        </Button>
      </Tip>
    )
  }

  return (
    <Tip label={tooltipLabel}>
      <Button
        aria-label={tool.label}
        aria-pressed={tool.active ?? undefined}
        className={className}
        disabled={tool.disabled}
        onClick={event => {
          if (tool.to) {
            navigate(tool.to)
          }

          tool.onSelect?.(event)
        }}
        onPointerDown={event => event.stopPropagation()}
        size="icon-titlebar"
        type="button"
        variant="ghost"
      >
        {tool.icon}
      </Button>
    </Tip>
  )
}
