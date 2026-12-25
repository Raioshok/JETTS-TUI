import {
  AGENTS_ROUTE,
  ARTIFACTS_ROUTE,
  BOARD_ROUTE,
  BOTS_ROUTE,
  BRAIN_ROUTE,
  COMMAND_CENTER_ROUTE,
  CRON_ROUTE,
  INBOX_ROUTE,
  MESSAGING_ROUTE,
  ORCHESTRATOR_ROUTE,
  PROFILES_ROUTE,
  SETTINGS_ROUTE,
  SKILLS_ROUTE,
  SPECS_ROUTE,
  STARMAP_ROUTE,
  WEBHOOKS_ROUTE
} from './routes'

/** One place a user can go. Feeds the sidebar, ⌘K and page tiles, so a feature
 *  has exactly one name, one icon and one home. Labels are `t.sidebar.nav[id]`. */
export interface Destination {
  codicon: string
  id: string
  /** Keybind action id — its shortcut shows in tooltips and ⌘K. */
  keybind?: string
  /** Extra ⌘K search words. */
  keywords?: string[]
  route: string
}

export type NavGroupId = 'automate' | 'build' | 'library' | 'system' | 'team'

export const INBOX_DESTINATION: Destination = {
  codicon: 'inbox',
  id: 'inbox',
  keywords: ['approvals', 'questions', 'needs you', 'waiting', 'notifications'],
  route: INBOX_ROUTE
}

export const USAGE_ROUTE = `${COMMAND_CENTER_ROUTE}?section=usage`

export const NAV_GROUPS: readonly { id: NavGroupId; items: readonly Destination[] }[] = [
  {
    id: 'build',
    items: [
      {
        codicon: 'checklist',
        id: 'specs',
        keywords: ['spec', 'requirements', 'design', 'tasks', 'plan'],
        route: SPECS_ROUTE
      },
      {
        codicon: 'type-hierarchy',
        id: 'orchestrator',
        keywords: ['flow', 'team', 'review', 'planner', 'multi-agent', 'models'],
        route: ORCHESTRATOR_ROUTE
      },
      { codicon: 'project', id: 'board', keywords: ['kanban', 'tasks', 'cards', 'queue'], route: BOARD_ROUTE }
    ]
  },
  {
    id: 'team',
    items: [
      {
        codicon: 'organization',
        id: 'bots',
        keywords: ['bot', 'teammates', 'team', 'jetts bot', 'routines'],
        route: BOTS_ROUTE
      },
      {
        codicon: 'hubot',
        id: 'agents',
        keybind: 'nav.agents',
        keywords: ['agents', 'subagents', 'spawn tree'],
        route: AGENTS_ROUTE
      },
      { codicon: 'comment-discussion', id: 'messaging', keybind: 'nav.messaging', route: MESSAGING_ROUTE }
    ]
  },
  {
    id: 'automate',
    items: [
      {
        codicon: 'watch',
        id: 'cron',
        keybind: 'nav.cron',
        keywords: ['cron', 'schedule', 'scheduled', 'jobs'],
        route: CRON_ROUTE
      },
      { codicon: 'globe', id: 'webhooks', keywords: ['hooks', 'http', 'subscriptions'], route: WEBHOOKS_ROUTE }
    ]
  },
  {
    id: 'library',
    items: [
      {
        codicon: 'notebook',
        id: 'brain',
        keywords: ['notes', 'vault', 'obsidian', 'knowledge', 'memory', 'wiki'],
        route: BRAIN_ROUTE
      },
      {
        codicon: 'tools',
        id: 'skills',
        keybind: 'nav.skills',
        keywords: ['skills', 'tools', 'toolsets', 'mcp', 'capabilities'],
        route: SKILLS_ROUTE
      },
      { codicon: 'package', id: 'artifacts', keybind: 'nav.artifacts', route: ARTIFACTS_ROUTE },
      {
        codicon: 'graph-scatter',
        id: 'starmap',
        keywords: ['star map', 'memory', 'memories', 'skills', 'graph', 'learning', 'constellation'],
        route: STARMAP_ROUTE
      }
    ]
  },
  {
    id: 'system',
    items: [
      { codicon: 'graph', id: 'usage', keywords: ['tokens', 'cost', 'quota', 'spend'], route: USAGE_ROUTE },
      {
        codicon: 'dashboard',
        id: 'command-center',
        keybind: 'nav.commandCenter',
        keywords: ['system', 'status', 'logs', 'maintenance', 'doctor'],
        route: COMMAND_CENTER_ROUTE
      },
      { codicon: 'account', id: 'profiles', keybind: 'nav.profiles', route: PROFILES_ROUTE },
      { codicon: 'settings-gear', id: 'settings', keybind: 'nav.settings', route: SETTINGS_ROUTE }
    ]
  }
]

/** Is `destination` where the app is now? Usage shares Command Center's path,
 *  so the section in the query tells the two apart. */
export function isAtDestination(route: string, pathname: string, search: string): boolean {
  const [path] = route.split('?')

  if (path !== pathname) {
    return false
  }

  return (
    path !== COMMAND_CENTER_ROUTE ||
    (route === USAGE_ROUTE) === (new URLSearchParams(search).get('section') === 'usage')
  )
}
