import { useCallback, useEffect, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

import { type CommandCenterSection } from '@/app/command-center'
import {
  AGENTS_ROUTE,
  appViewForPath,
  COMMAND_CENTER_ROUTE,
  isOverlayView,
  NEW_CHAT_ROUTE,
  STARMAP_ROUTE
} from '@/app/routes'

export function useOverlayRouting() {
  const location = useLocation()
  const navigate = useNavigate()

  const currentView = appViewForPath(location.pathname)
  const settingsOpen = currentView === 'settings'
  const commandCenterOpen = currentView === 'command-center'
  const agentsOpen = currentView === 'agents'

  const chatOpen = currentView === 'chat'
  const overlayOpen = isOverlayView(currentView)

  // Settings stashes the path beneath it so closing returns there instead of
  // bouncing to /.
  const returnPathRef = useRef(NEW_CHAT_ROUTE)
  // Where to go when a toggled page is dismissed: the last chat on screen.
  const lastChatPathRef = useRef(NEW_CHAT_ROUTE)

  // eslint-disable-next-line no-restricted-syntax -- legitimate non-atom ref write (see eslint rule comment)
  useEffect(() => {
    if (!overlayOpen) {
      returnPathRef.current = `${location.pathname}${location.search}${location.hash}`
    }

    if (chatOpen) {
      lastChatPathRef.current = location.pathname
    }
  }, [chatOpen, location.hash, location.pathname, location.search, overlayOpen])

  const openCommandCenterSection = useCallback(
    (section: CommandCenterSection) => navigate(`${COMMAND_CENTER_ROUTE}?section=${section}`),
    [navigate]
  )

  const resetOverlayReturnRoute = useCallback(() => {
    returnPathRef.current = NEW_CHAT_ROUTE
    lastChatPathRef.current = NEW_CHAT_ROUTE
  }, [])

  const closeOverlayToPreviousRoute = useCallback(
    () => navigate(returnPathRef.current || NEW_CHAT_ROUTE, { replace: true }),
    [navigate]
  )

  const toggleCommandCenter = useCallback(() => {
    navigate(commandCenterOpen ? lastChatPathRef.current : COMMAND_CENTER_ROUTE)
  }, [commandCenterOpen, navigate])

  // A toggle, like Command Center: its status bar label says "Close" while open.
  const openAgents = useCallback(
    () => navigate(agentsOpen ? lastChatPathRef.current : AGENTS_ROUTE),
    [agentsOpen, navigate]
  )

  const openStarmap = useCallback(() => navigate(STARMAP_ROUTE), [navigate])

  return {
    agentsOpen,
    chatOpen,
    closeOverlayToPreviousRoute,
    commandCenterOpen,
    currentView,
    openAgents,
    openCommandCenterSection,
    openStarmap,
    resetOverlayReturnRoute,
    settingsOpen,
    toggleCommandCenter
  }
}
