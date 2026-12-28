import { useStore } from '@nanostores/react'
import { type ReactNode, useCallback, useMemo, useRef } from 'react'
import { useNavigate } from 'react-router-dom'

import { StatusItemRow } from '@/app/chat/composer/status-stack/status-row'
import { Button } from '@/components/ui/button'
import { DiffCount } from '@/components/ui/diff-count'
import { useResizeObserver } from '@/hooks/use-resize-observer'
import { useI18n } from '@/i18n'
import { usageContextLabel } from '@/lib/statusbar'
import { useSessionSlice } from '@/lib/use-session-slice'
import { cn } from '@/lib/utils'
import { $repoStatus } from '@/store/coding-status'
import {
  $statusItemsBySession,
  type ComposerStatusItem,
  dismissBackgroundProcess,
  stopBackgroundProcess
} from '@/store/composer-status'
import { openReview } from '@/store/review'
import { $activeSessionId, $currentCwd, $currentModel, $currentUsage } from '@/store/session'
import { $sessionDetailsFits, $sessionDetailsFloating, $sessionDetailsVisible } from '@/store/session-details'
import { openSessionInNewWindow } from '@/store/windows'

import { AGENTS_ROUTE, navigateToWorkspacePage } from '../routes'

// The column (18.5rem) beside a chat that keeps a readable measure.
const MIN_WIDTH_FOR_COLUMN = 960
const SHOWN_FILES = 6

/** The main chat plus its details column. */
export function ChatWithDetails({ children }: { children: ReactNode }) {
  const { t } = useI18n()
  const ref = useRef<HTMLDivElement>(null)
  const hasSession = Boolean(useStore($activeSessionId))
  const visible = useStore($sessionDetailsVisible) && hasSession
  const fits = useStore($sessionDetailsFits)

  const measure = useCallback(() => {
    const width = ref.current?.clientWidth

    if (width) {
      $sessionDetailsFits.set(width >= MIN_WIDTH_FOR_COLUMN)
    }
  }, [])

  useResizeObserver(measure, ref)

  return (
    <div className="relative flex h-full min-w-0" ref={ref}>
      <div className="h-full min-w-0 flex-1">{children}</div>
      {visible && !fits && (
        <button
          aria-label={t.common.close}
          className="absolute inset-0 z-20 hidden bg-black/30 phone:block"
          onClick={() => $sessionDetailsFloating.set(false)}
          type="button"
        />
      )}
      {visible && <SessionDetails floating={!fits} />}
    </div>
  )
}

function SessionDetails({ floating }: { floating: boolean }) {
  const { t } = useI18n()
  const c = t.sessionDetails
  const navigate = useNavigate()
  const sessionId = useStore($activeSessionId)
  const items = useSessionSlice($statusItemsBySession, sessionId)

  const plan = useMemo(() => items.filter(item => item.type === 'goal' || item.type === 'todo'), [items])
  const running = useMemo(() => items.filter(item => item.type === 'subagent' || item.type === 'background'), [items])
  const todos = plan.filter(item => item.type === 'todo')

  const row = (item: ComposerStatusItem) => (
    <StatusItemRow
      item={item}
      key={item.id}
      onDismiss={sessionId ? id => dismissBackgroundProcess(sessionId, id) : undefined}
      onOpen={() =>
        item.sessionId
          ? void openSessionInNewWindow(item.sessionId, { watch: true })
          : navigateToWorkspacePage(navigate, AGENTS_ROUTE)
      }
      onStop={sessionId ? id => void stopBackgroundProcess(sessionId, id) : undefined}
    />
  )

  return (
    <aside
      aria-label={c.title}
      className={cn(
        'flex h-full w-74 shrink-0 flex-col bg-(--ui-chat-surface-background)',
        floating && 'absolute inset-y-0 right-0 z-20 border-l border-(--ui-stroke-tertiary) shadow-lg'
      )}
      data-slot="session-details"
    >
      {/* Lines up with the chat header; the window's pane buttons sit over it. */}
      <div className="h-(--titlebar-height) shrink-0 border-b border-(--ui-stroke-tertiary)" />
      <div className="grid min-h-0 flex-1 content-start gap-3 overflow-y-auto p-3">
        <Card
          meta={
            todos.length > 0
              ? c.stepsDone(todos.filter(item => item.todoStatus === 'completed').length, todos.length)
              : undefined
          }
          title={c.progress}
        >
          {plan.length > 0 ? plan.map(row) : <Empty>{c.progressEmpty}</Empty>}
        </Card>
        <ChangesCard />
        <EnvironmentCard />
        <Card meta={running.length > 0 ? String(running.length) : undefined} title={c.running}>
          {running.length > 0 ? running.map(row) : <Empty>{c.runningEmpty}</Empty>}
        </Card>
      </div>
    </aside>
  )
}

function Card({ children, meta, title }: { children: ReactNode; meta?: ReactNode; title: string }) {
  return (
    <section className="rounded-xl border border-(--ui-stroke-tertiary) bg-(--ui-bg-elevated) p-3">
      <h2 className="flex items-center justify-between gap-2 pb-1.5 text-[0.8125rem] font-medium">
        {title}
        {meta && <span className="text-xs font-normal tabular-nums text-(--ui-text-tertiary)">{meta}</span>}
      </h2>
      {children}
    </section>
  )
}

const Empty = ({ children }: { children: ReactNode }) => (
  <p className="text-xs leading-5 text-(--ui-text-tertiary)">{children}</p>
)

function ChangesCard() {
  const { t } = useI18n()
  const c = t.sessionDetails
  const status = useStore($repoStatus)
  const files = status?.files ?? []

  return (
    <Card
      meta={status && files.length > 0 ? <DiffCount added={status.added} removed={status.removed} /> : undefined}
      title={c.changes}
    >
      {files.length === 0 ? (
        <Empty>{status ? c.changesEmpty : c.noRepo}</Empty>
      ) : (
        <>
          <ul className="grid gap-0.5">
            {files.slice(0, SHOWN_FILES).map(file => (
              <li
                className="truncate font-mono text-[0.6875rem] leading-5 text-(--ui-text-secondary)"
                dir="rtl"
                key={file.path}
              >
                {/* rtl keeps the file name visible when the path is cut */}
                <bdi>{file.path}</bdi>
              </li>
            ))}
          </ul>
          <Button className="mt-2 w-full" onClick={openReview} size="sm" variant="outline">
            {status && status.changed > SHOWN_FILES ? c.reviewAll(status.changed) : c.review}
          </Button>
        </>
      )}
    </Card>
  )
}

function EnvironmentCard() {
  const { t } = useI18n()
  const c = t.sessionDetails
  const cwd = useStore($currentCwd)
  const model = useStore($currentModel)
  const context = usageContextLabel(useStore($currentUsage))
  const branch = useStore($repoStatus)?.branch

  const rows = [
    [c.folder, cwd.split(/[\\/]/).filter(Boolean).at(-1)],
    [c.branch, branch],
    [c.model, model.split('/').at(-1)],
    [c.context, context]
  ].filter((row): row is [string, string] => Boolean(row[1]))

  return (
    <Card title={c.environment}>
      <dl className="grid gap-1 text-xs">
        {rows.map(([label, value]) => (
          <div className="flex justify-between gap-3" key={label}>
            <dt className="text-(--ui-text-tertiary)">{label}</dt>
            <dd className="truncate text-(--ui-text-secondary)">{value}</dd>
          </div>
        ))}
      </dl>
    </Card>
  )
}
