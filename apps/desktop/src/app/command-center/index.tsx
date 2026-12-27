import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { LogTail } from '@/components/chat/log-tail'
import { PageLoader } from '@/components/page-loader'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { SearchField } from '@/components/ui/search-field'
import { ResponsiveTabs } from '@/components/ui/tab-dropdown'
import { useI18n } from '@/i18n'
import { getActionStatus, getLogs, getStatus, restartGateway, updateJettsTUI } from '@/jettstui'
import type { ActionStatusResponse, StatusResponse } from '@/jettstui'
import { errorText } from '@/lib/error-text'
import { AlertCircle } from '@/lib/icons'
import { cn } from '@/lib/utils'
import { upsertDesktopActionTask } from '@/store/activity'

import { useRefreshHotkey } from '../hooks/use-refresh-hotkey'
import { useRouteEnumParam } from '../hooks/use-route-enum-param'
import { Panel, PanelHeader } from '../overlays/panel'

import { MaintenancePanel } from './maintenance'
import { UsageView } from './usage'

export type CommandCenterSection = 'maintenance' | 'system' | 'usage'

const SECTIONS = ['system', 'maintenance'] as const satisfies readonly CommandCenterSection[]
const ROUTE_SECTIONS = [...SECTIONS, 'usage'] as const satisfies readonly CommandCenterSection[]
const ACTION_POLL_MS = 1200
const ACTION_POLL_LIMIT = 500 // ~10 minutes: a full update reinstalls dependencies.

const LOG_FILES = ['agent', 'errors', 'gateway', 'desktop'] as const
const LOG_LEVELS = ['ALL', 'INFO', 'WARNING', 'ERROR'] as const

function EmptyPanel({ action, description, title }: { action?: ReactNode; description: string; title?: string }) {
  return (
    <div className="grid min-h-48 place-items-center px-6 text-center">
      <div>
        {title && (
          <div className="text-[length:var(--conversation-text-font-size)] font-medium text-foreground">{title}</div>
        )}
        <div className="mt-1 text-[length:var(--conversation-caption-font-size)] leading-(--conversation-caption-line-height) text-(--ui-text-tertiary)">
          {description}
        </div>
        {action && <div className="mt-3 flex justify-center">{action}</div>}
      </div>
    </div>
  )
}

export function CommandCenterView() {
  const [section] = useRouteEnumParam('section', ROUTE_SECTIONS, 'system')

  // Usage is its own destination in the sidebar; it keeps the old
  // `?section=usage` address so existing links still land on it.
  return section === 'usage' ? <UsageView /> : <OperationsView />
}

function OperationsView() {
  const { t } = useI18n()
  const cc = t.commandCenter
  const [section, setSection] = useRouteEnumParam('section', SECTIONS, 'system')

  const [status, setStatus] = useState<StatusResponse | null>(null)
  const [logs, setLogs] = useState<string[]>([])
  const [logFile, setLogFile] = useState<(typeof LOG_FILES)[number]>('agent')
  const [logLevel, setLogLevel] = useState<(typeof LOG_LEVELS)[number]>('ALL')
  const [logQuery, setLogQuery] = useState('')
  const [systemLoading, setSystemLoading] = useState(false)
  const [systemError, setSystemError] = useState('')
  const [systemAction, setSystemAction] = useState<ActionStatusResponse | null>(null)
  const [pendingAction, setPendingAction] = useState<'restart' | 'update' | null>(null)
  const [actionBusy, setActionBusy] = useState(false)
  const mountedRef = useRef(true)

  // eslint-disable-next-line no-restricted-syntax -- mount flag, not an atom mirror
  useEffect(() => {
    mountedRef.current = true  

    return () => void (mountedRef.current = false)
  }, [])

  const refreshSystem = useCallback(async () => {
    setSystemLoading(true)
    setSystemError('')

    try {
      const [nextStatus, nextLogs] = await Promise.all([
        getStatus(),
        getLogs({
          file: logFile,
          level: logLevel,
          lines: 200
        })
      ])

      setStatus(nextStatus)
      setLogs(nextLogs.lines)
    } catch (error) {
      setSystemError(errorText(error))
    } finally {
      setSystemLoading(false)
    }
  }, [logFile, logLevel])

  useEffect(() => {
    // Refetch when the panel opens and whenever the log file/level filters
    // change (refreshSystem's identity tracks them).
    if (section === 'system') {
      void refreshSystem()
    }
  }, [refreshSystem, section])

  useRefreshHotkey(() => {
    if (section === 'system') {
      void refreshSystem()
    }
  })

  // Client-side substring filter over the fetched tail (matches `jettstui logs --search`).
  const visibleLogs = useMemo(() => {
    const needle = logQuery.trim().toLowerCase()

    if (!needle) {
      return logs
    }

    return logs.filter(line => line.toLowerCase().includes(needle))
  }, [logQuery, logs])

  const runSystemAction = async (kind: 'restart' | 'update') => {
    setSystemError('')
    setActionBusy(true)

    try {
      const started = kind === 'restart' ? await restartGateway() : await updateJettsTUI()

      const pending = {
        exit_code: null,
        lines: [cc.actionStartedWaiting],
        name: started.name,
        pid: started.pid,
        running: true
      }

      setSystemAction(pending)
      upsertDesktopActionTask(pending)

      for (let attempt = 0; attempt < ACTION_POLL_LIMIT && mountedRef.current; attempt += 1) {
        await new Promise(resolve => window.setTimeout(resolve, ACTION_POLL_MS))
        const polled = await getActionStatus(started.name, 180)
        setSystemAction(polled)
        upsertDesktopActionTask(polled)

        if (!polled.running) {
          break
        }
      }
    } catch (error) {
      setSystemError(errorText(error))
    } finally {
      setActionBusy(false)

      if (mountedRef.current) {
        void refreshSystem()
      }
    }
  }

  return (
    <Panel>
      <PanelHeader
        subtitle={cc.sectionDescriptions[section]}
        title={t.sidebar.nav['command-center']}
      />
      <ResponsiveTabs
        onChange={id => setSection(id as typeof section)}
        tabs={SECTIONS.map(value => ({ id: value, label: cc.sections[value] }))}
        value={section}
        wideClassName="mb-4"
      />

      {section === 'maintenance' ? (
        <MaintenancePanel />
      ) : (
        <div className="grid min-h-0 flex-1 grid-rows-[auto_minmax(0,1fr)] gap-4">
          <div>
            {status ? (
              <div className="grid gap-2">
                <div className="flex items-start justify-between gap-3 max-[47.5rem]:flex-col max-[47.5rem]:gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className={cn(
                          'size-2 shrink-0 rounded-full',
                          status.gateway_running ? 'bg-emerald-500' : 'bg-amber-500'
                        )}
                      />
                      <span className="text-[length:var(--conversation-text-font-size)] font-medium text-foreground">
                        {status.gateway_running ? cc.gatewayRunning : cc.gatewayStopped}
                      </span>
                    </div>
                    <div className="mt-1 text-[length:var(--conversation-caption-font-size)] text-(--ui-text-tertiary)">
                      {cc.jettstuiActiveSessions(status.version, status.active_sessions)}
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 whitespace-nowrap max-[47.5rem]:whitespace-normal">
                    <Button disabled={actionBusy} onClick={() => setPendingAction('restart')} size="xs" variant="text">
                      {cc.restartGateway}
                    </Button>
                    <Button
                      disabled={actionBusy}
                      onClick={() => setPendingAction('update')}
                      size="xs"
                      variant="textStrong"
                    >
                      {cc.updateJettsTUI}
                    </Button>
                  </div>
                </div>
                {systemAction && (
                  <div className="text-[length:var(--conversation-caption-font-size)] text-(--ui-text-tertiary)">
                    {systemAction.name} ·{' '}
                    {systemAction.running
                      ? cc.actionRunning
                      : systemAction.exit_code === 0
                        ? cc.actionDone
                        : cc.actionFailed}
                  </div>
                )}
              </div>
            ) : systemError ? (
              <EmptyPanel
                action={
                  <Button onClick={() => void refreshSystem()} size="xs" variant="text">
                    {cc.retry}
                  </Button>
                }
                description={systemError}
                title={cc.statusFailed}
              />
            ) : (
              <PageLoader className="min-h-32" label={cc.loadingStatus} />
            )}
          </div>

          <div className="flex min-h-0 min-w-0 flex-col pt-2">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <span className="text-[0.625rem] font-medium uppercase tracking-[0.08em] text-(--ui-text-tertiary)">
                {cc.recentLogs}
              </span>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <ResponsiveTabs
                  align="end"
                  onChange={id => setLogFile(id as (typeof LOG_FILES)[number])}
                  tabs={LOG_FILES.map(value => ({ id: value, label: value }))}
                  value={logFile}
                />
                <ResponsiveTabs
                  align="end"
                  onChange={id => setLogLevel(id as (typeof LOG_LEVELS)[number])}
                  tabs={LOG_LEVELS.map(value => ({
                    id: value,
                    label: value === 'ALL' ? 'all' : value.toLowerCase()
                  }))}
                  value={logLevel}
                />
                <SearchField
                  containerClassName="w-44"
                  onChange={next => setLogQuery(next)}
                  placeholder={cc.logSearchPlaceholder}
                  value={logQuery}
                />
              </div>
              {systemError && status && (
                <span className="inline-flex items-center gap-1 text-[length:var(--conversation-caption-font-size)] text-destructive">
                  <AlertCircle className="size-3.5" />
                  {systemError}
                </span>
              )}
            </div>
            <LogTail
              className="flex-1 rounded-lg border border-(--ui-stroke-tertiary) bg-(--ui-bg-quinary)"
              emptyLabel={cc.noLogs}
              lines={systemLoading && logs.length === 0 ? null : visibleLogs}
            />
          </div>
        </div>
      )}

      <ConfirmDialog
        confirmLabel={pendingAction === 'update' ? cc.updateJettsTUI : cc.restartGateway}
        description={pendingAction === 'update' ? cc.updateConfirm : cc.restartConfirm}
        dismissOnConfirm
        onClose={() => setPendingAction(null)}
        onConfirm={() => {
          if (pendingAction) {
            void runSystemAction(pendingAction)
          }
        }}
        open={pendingAction !== null}
        title={pendingAction === 'update' ? cc.updateJettsTUI : cc.restartGateway}
      />
    </Panel>
  )
}
