import { lazy, type ReactNode } from 'react'

import {
  AGENTS_ROUTE,
  ARTIFACTS_ROUTE,
  BOARD_ROUTE,
  BOTS_ROUTE,
  BRAIN_ROUTE,
  CRON_ROUTE,
  INBOX_ROUTE,
  MESSAGING_ROUTE,
  ORCHESTRATOR_ROUTE,
  PROFILES_ROUTE,
  SKILLS_ROUTE,
  SPECS_ROUTE,
  STARMAP_ROUTE,
  WEBHOOKS_ROUTE
} from './routes'

const AgentsView = lazy(async () => ({ default: (await import('./agents')).AgentsView }))
const ArtifactsView = lazy(async () => ({ default: (await import('./artifacts')).ArtifactsView }))
const BoardView = lazy(async () => ({ default: (await import('./board')).BoardView }))
const BotsView = lazy(async () => ({ default: (await import('./bots')).BotsView }))
const BrainView = lazy(async () => ({ default: (await import('./brain')).BrainView }))
const CronView = lazy(async () => ({ default: (await import('./cron')).CronView }))
const InboxView = lazy(async () => ({ default: (await import('./inbox')).InboxView }))
const MessagingView = lazy(async () => ({ default: (await import('./messaging')).MessagingView }))
const OrchestratorView = lazy(async () => ({ default: (await import('./orchestrator')).OrchestratorView }))
const ProfilesView = lazy(async () => ({ default: (await import('./profiles')).ProfilesView }))
const SkillsView = lazy(async () => ({ default: (await import('./skills')).SkillsView }))
const SpecsView = lazy(async () => ({ default: (await import('./specs')).SpecsView }))
const StarmapView = lazy(async () => ({ default: (await import('./starmap')).StarmapView }))
const WebhooksView = lazy(async () => ({ default: (await import('./webhooks')).WebhooksView }))

/** Every self-contained built-in page, keyed by route. The workspace route
 *  table and "Open in split" tiles both mount from here. `id` names it via
 *  `t.sidebar.nav`. */
export const BUILTIN_PAGES: Readonly<Record<string, { id: string; render: () => ReactNode }>> = {
  [AGENTS_ROUTE]: { id: 'agents', render: () => <AgentsView /> },
  [ARTIFACTS_ROUTE]: { id: 'artifacts', render: () => <ArtifactsView /> },
  [BOARD_ROUTE]: { id: 'board', render: () => <BoardView /> },
  [BOTS_ROUTE]: { id: 'bots', render: () => <BotsView /> },
  [BRAIN_ROUTE]: { id: 'brain', render: () => <BrainView /> },
  [CRON_ROUTE]: { id: 'cron', render: () => <CronView /> },
  [INBOX_ROUTE]: { id: 'inbox', render: () => <InboxView /> },
  [MESSAGING_ROUTE]: { id: 'messaging', render: () => <MessagingView /> },
  [ORCHESTRATOR_ROUTE]: { id: 'orchestrator', render: () => <OrchestratorView /> },
  [PROFILES_ROUTE]: { id: 'profiles', render: () => <ProfilesView /> },
  [SKILLS_ROUTE]: { id: 'skills', render: () => <SkillsView /> },
  [SPECS_ROUTE]: { id: 'specs', render: () => <SpecsView /> },
  [STARMAP_ROUTE]: { id: 'starmap', render: () => <StarmapView /> },
  [WEBHOOKS_ROUTE]: { id: 'webhooks', render: () => <WebhooksView /> }
}
