import type * as React from 'react'
import { useEffect, useMemo, useRef, useState } from 'react'

import { SetupScreen, SetupTick } from '@/components/setup-screen'
import { Button } from '@/components/ui/button'
import { ErrorIcon } from '@/components/ui/error-state'
import { Loader } from '@/components/ui/loader'
import { LogView } from '@/components/ui/log-view'
import type {
  DesktopBootstrapEvent,
  DesktopBootstrapStageDescriptor,
  DesktopBootstrapStageResult,
  DesktopBootstrapStageState,
  DesktopBootstrapState
} from '@/global'
import { useI18n } from '@/i18n'
import { AlertCircle, ChevronDown, ChevronRight, Globe, iconSize, Loader2, Monitor } from '@/lib/icons'
import { capitalize } from '@/lib/text'
import { cn } from '@/lib/utils'

import { FirstRunRemoteForm } from './first-run-remote-form'

/**
 * DesktopInstallOverlay
 *
 * Renders the first-launch install progress for JettsTUI. Mounted always;
 * shows itself only when main.ts reports an in-flight bootstrap (state.active)
 * OR an error from a completed-failed bootstrap (state.error). When the
 * bootstrap finishes successfully the overlay fades out and the rest of the
 * app (existing onboarding overlay -> main UI) takes over.
 *
 * Subscribes to two channels:
 *   - getBootstrapState()           -- initial snapshot on mount
 *   - onBootstrapEvent(callback)    -- live event stream
 *
 * The reducer is intentionally simple: every event mutates an in-component
 * snapshot the same way main.ts mutates its server-side snapshot. We don't
 * try to reconcile -- if we miss an event (shouldn't happen) the initial
 * getBootstrapState() call will resync the picture on the next render.
 *
 * Stages flagged needs_user_input render with a deliberately subdued style:
 * they're expected to come back as skipped=true (install.ps1 short-circuits
 * them under -NonInteractive). The post-install configuration flow that
 * those stages cover (API key, model, persona, gateway autostart) is handled
 * by the existing DesktopOnboardingOverlay, NOT by the install overlay.
 */

interface DesktopInstallOverlayProps {
  /** When false, the overlay never renders -- useful for dev when we want
   * to suppress it entirely. */
  enabled?: boolean
}

interface StageRowProps {
  descriptor: DesktopBootstrapStageDescriptor
  index: number
  result: DesktopBootstrapStageResult | undefined
  now: number
}

function formatStageName(name: string): string {
  // 'system-packages' -> 'System packages'; 'uv' stays 'uv'
  if (name.length <= 3) {
    return name
  }

  return name
    .split('-')
    .map((word, i) => (i === 0 ? capitalize(word) : word))
    .join(' ')
}

function formatDuration(ms: number | null | undefined): string {
  if (typeof ms !== 'number' || !Number.isFinite(ms)) {
    return ''
  }

  if (ms < 1000) {
    return `${ms} ms`
  }

  const s = ms / 1000

  if (s < 60) {
    return `${s.toFixed(1)}s`
  }

  const m = Math.floor(s / 60)
  const rs = Math.round(s - m * 60)

  return `${m}m ${rs}s`
}

// Live elapsed for a running stage, as m:ss (or s for sub-minute).
function formatElapsed(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000))

  if (s < 60) {
    return `${s}s`
  }

  const m = Math.floor(s / 60)

  return `${m}:${String(s - m * 60).padStart(2, '0')}`
}

function StageRow({ descriptor, index, result, now }: StageRowProps) {
  const { t } = useI18n()
  const copy = t.install
  const state: DesktopBootstrapStageState = result?.state || 'pending'

  const elapsed =
    state === 'running' && typeof result?.startedAt === 'number' ? formatElapsed(now - result.startedAt) : ''

  const done = state === 'succeeded' || state === 'skipped'

  const reason = result?.json?.reason || result?.error || null

  return (
    <li className="setup-row flex min-h-9 items-center gap-3" style={{ '--i': index } as React.CSSProperties}>
      <span className="flex size-4 shrink-0 items-center justify-center">
        {done ? (
          <SetupTick />
        ) : state === 'failed' ? (
          <ErrorIcon size="1rem" />
        ) : (
          <span
            className={cn(
              'size-2 rounded-full border transition-colors duration-300',
              state === 'running' ? 'animate-pulse border-primary bg-primary' : 'border-(--ui-stroke-secondary)'
            )}
          />
        )}
      </span>
      <div className="min-w-0 flex-1">
        <span
          className={cn(
            'block truncate text-sm transition-colors duration-300',
            state === 'pending' ? 'text-(--ui-text-tertiary)' : 'text-foreground'
          )}
        >
          {formatStageName(descriptor.name)}
        </span>
        {reason && state !== 'pending' && <p className="truncate text-xs text-muted-foreground">{reason}</p>}
      </div>
      <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
        {state === 'running' ? elapsed || copy.stageStates[state] : null}
        {done ? formatDuration(result?.durationMs) : null}
        {state === 'failed' ? copy.stageStates[state] : null}
      </span>
    </li>
  )
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err || 'Unknown error')
}

const EMPTY_STATE: DesktopBootstrapState = {
  active: false,
  manifest: null,
  stages: {},
  error: null,
  log: [],
  startedAt: null,
  completedAt: null,
  setupChoice: null,
  unsupportedPlatform: null
}

function applyEvent(state: DesktopBootstrapState, ev: DesktopBootstrapEvent): DesktopBootstrapState {
  if (ev.type === 'dismissed') {
    return { ...EMPTY_STATE }
  }

  if (ev.type === 'setup-choice') {
    return {
      ...state,
      active: false,
      manifest: null,
      stages: {},
      error: null,
      setupChoice: ev.active
        ? {
            platform: ev.platform || state.setupChoice?.platform || 'unknown',
            activeRoot: ev.activeRoot || state.setupChoice?.activeRoot || ''
          }
        : null,
      unsupportedPlatform: null
    }
  }

  if (ev.type === 'manifest') {
    const stages: Record<string, DesktopBootstrapStageResult> = {}

    for (const stage of ev.stages) {
      stages[stage.name] = { state: 'pending', durationMs: null, startedAt: null, json: null, error: null }
    }

    return {
      ...state,
      active: true,
      manifest: { type: 'manifest', stages: ev.stages, protocolVersion: ev.protocolVersion },
      stages,
      error: null,
      setupChoice: null,
      startedAt: state.startedAt || Date.now()
    }
  }

  if (ev.type === 'stage') {
    const prev = state.stages[ev.name]

    return {
      ...state,
      stages: {
        ...state.stages,
        [ev.name]: {
          state: ev.state,
          durationMs: ev.durationMs ?? null,
          // Stamp the start time on the running transition so the UI can show
          // a live elapsed timer; preserve it across repeated running events.
          startedAt: ev.state === 'running' ? (prev?.startedAt ?? Date.now()) : (prev?.startedAt ?? null),
          json: ev.json ?? null,
          error: ev.error ?? null
        }
      }
    }
  }

  if (ev.type === 'log') {
    const next = state.log.concat({ ts: Date.now(), stage: ev.stage ?? null, line: ev.line, stream: ev.stream })

    while (next.length > 500) {
      next.shift()
    }

    return { ...state, log: next }
  }

  if (ev.type === 'complete') {
    return { ...state, active: false, completedAt: Date.now(), error: null }
  }

  if (ev.type === 'failed') {
    return { ...state, active: false, error: ev.error || 'unknown error', setupChoice: null }
  }

  if (ev.type === 'unsupported-platform') {
    return {
      ...state,
      active: false,
      setupChoice: null,
      unsupportedPlatform: {
        platform: ev.platform,
        activeRoot: ev.activeRoot,
        installCommand: ev.installCommand,
        docsUrl: ev.docsUrl
      }
    }
  }

  return state
}

export function DesktopInstallOverlay({ enabled = true }: DesktopInstallOverlayProps) {
  const { t } = useI18n()
  const copy = t.install

  const [state, setState] = useState<DesktopBootstrapState>(EMPTY_STATE)
  const [logOpen, setLogOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [remoteOpen, setRemoteOpen] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const logEndRef = useRef<HTMLDivElement | null>(null)

  // Tick once a second while a bootstrap is in flight so running steps show a
  // live elapsed timer. Stops when nothing is active to avoid idle renders.
  useEffect(() => {
    if (!state.active) {
      return
    }

    const id = window.setInterval(() => setNow(Date.now()), 1000)

    return () => window.clearInterval(id)
  }, [state.active])

  // Subscribe to bootstrap events + load initial snapshot
  useEffect(() => {
    if (!enabled) {
      return
    }

    const desktop = window.jettstuiDesktop

    if (!desktop || typeof desktop.onBootstrapEvent !== 'function') {
      return
    }

    let cancelled = false

    desktop
      .getBootstrapState()
      .then(snapshot => {
        if (!cancelled && snapshot) {
          setState(snapshot)
        }
      })
      .catch(() => {
        // Older Electron build without the IPC handler -- bootstrap UI just
        // stays empty, app falls through to existing onboarding flow.
      })

    const off = desktop.onBootstrapEvent(ev => setState(prev => applyEvent(prev, ev)))

    return () => {
      cancelled = true
      off?.()
    }
  }, [enabled])

  // Autoscroll log to bottom when new lines arrive AND the log is open
  useEffect(() => {
    if (logOpen && logEndRef.current) {
      logEndRef.current.scrollIntoView({ behavior: 'auto', block: 'end' })
    }
  }, [state.log.length, logOpen])

  // Auto-expand the log panel when a bootstrap fails so the user immediately
  // sees the install.ps1 output. Without this, the failure block shows just
  // the top-level error message and the user has to click "Show installer
  // output" to see WHY the stage failed.
  useEffect(() => {
    if (state.error) {
      setLogOpen(true)
    }
  }, [state.error])

  // The choice remains mounted while main hands off to local bootstrap. Once
  // a manifest/failure takes ownership (or a later repair presents a fresh
  // choice), this transient button state must not leak across phases — so it
  // records the root it was produced under and is read back only under that
  // same root. Deriving it beats clearing it in an effect: the choice paints
  // as soon as the first snapshot commits, and a click landing before such an
  // effect flushed would have its error wiped before it ever rendered.
  const [localStart, setLocalStart] = useState<{
    root: string | null
    starting: boolean
    error: string | null
  }>({ root: null, starting: false, error: null })

  const activeRoot = state.setupChoice?.activeRoot ?? null
  const forActiveRoot = localStart.root === activeRoot
  const localStarting = forActiveRoot && localStart.starting
  const localStartError = forActiveRoot ? localStart.error : null

  // Mount logic: show whenever a bootstrap is in flight, completed-with-error,
  // or actively running with a manifest. Hide entirely after a successful
  // completion so the rest of the UI can take over.
  const shouldShow = useMemo(() => {
    if (!enabled) {
      return false
    }

    if (state.active) {
      return true
    }

    if (state.error) {
      return true
    }

    if (state.unsupportedPlatform) {
      return true
    }

    if (state.setupChoice) {
      return true
    }

    return false
  }, [enabled, state.active, state.error, state.setupChoice, state.unsupportedPlatform])

  if (!shouldShow) {
    return null
  }

  if (remoteOpen) {
    return <FirstRunRemoteForm onBack={() => setRemoteOpen(false)} />
  }

  if (state.setupChoice) {
    return (
      <SetupScreen
        className="z-(--z-setup)"
        description={copy.setupChoiceDesc}
        footer={
          <span className="text-xs text-muted-foreground">
            {copy.installTo}{' '}
            <code className="font-mono break-all text-(--ui-text-secondary)">{state.setupChoice.activeRoot}</code>
          </span>
        }
        step="choice"
        title={copy.setupChoiceTitle}
      >
        <div className="-mx-3 divide-y divide-(--ui-stroke-quaternary)">
          <ChoiceRow
            description={copy.installLocalDesc}
            disabled={localStarting}
            icon={localStarting ? Loader2 : Monitor}
            iconClassName={localStarting ? 'animate-spin' : undefined}
            index={2}
            onClick={async () => {
              setLocalStart({ root: activeRoot, starting: true, error: null })

              try {
                const desktop = window.jettstuiDesktop

                if (!desktop || typeof desktop.continueBootstrapLocal !== 'function') {
                  throw new Error(copy.localStartUnavailable)
                }

                await desktop.continueBootstrapLocal()
              } catch (err) {
                setLocalStart({ root: activeRoot, starting: false, error: errorMessage(err) })
              }
            }}
            title={copy.installLocalTitle}
          />
          <ChoiceRow
            description={copy.connectExistingDesc}
            icon={Globe}
            index={3}
            onClick={() => setRemoteOpen(true)}
            title={copy.connectExistingTitle}
          />
        </div>

        {localStartError ? (
          <div className="mt-4 flex items-start gap-2 text-sm text-destructive" role="alert">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <span>{localStartError}</span>
          </div>
        ) : null}
      </SetupScreen>
    )
  }

  // Unsupported-platform branch: macOS/Linux packaged builds hit this when
  // there's no JettsTUI installed yet and we can't drive install.sh
  // (no stage protocol equivalent yet). Show a copy-paste install command
  // and the docs URL; user runs it from Terminal and relaunches the app.
  if (state.unsupportedPlatform) {
    const ups = state.unsupportedPlatform
    const platformLabel = ups.platform === 'darwin' ? 'macOS' : ups.platform === 'linux' ? 'Linux' : ups.platform

    return (
      <SetupScreen
        className="z-(--z-setup)"
        description={copy.unsupportedDesc(platformLabel)}
        footer={
          <>
            <Button className="-ml-2" onClick={() => setRemoteOpen(true)} variant="ghost">
              <Globe className="size-4" />
              {copy.connectExistingShort}
            </Button>
            <Button onClick={() => window.location.reload()}>{copy.retryAfterRun}</Button>
          </>
        }
        step="unsupported"
        title={copy.oneTimeTitle}
      >
        <div className="mb-1.5 text-xs text-muted-foreground">{copy.installCommand}</div>
        <pre className="overflow-x-auto rounded-md border border-(--ui-stroke-tertiary) px-3 py-2.5 font-mono text-xs">
          <code>{ups.installCommand}</code>
        </pre>
        <div className="mt-2 flex items-center gap-2">
          <Button
            onClick={() => {
              void navigator.clipboard?.writeText(ups.installCommand).catch(() => {})
            }}
            size="sm"
            variant="secondary"
          >
            {copy.copyCommand}
          </Button>
          <Button
            onClick={() => {
              window.jettstuiDesktop?.openExternal?.(ups.docsUrl)
            }}
            size="sm"
            variant="ghost"
          >
            {copy.viewDocs}
          </Button>
        </div>
        <p className="mt-4 text-xs text-muted-foreground">
          {copy.installTo} <code className="font-mono break-all text-(--ui-text-secondary)">{ups.activeRoot}</code>
        </p>
      </SetupScreen>
    )
  }

  const stages = state.manifest?.stages || []
  const currentStage = stages.find(s => state.stages[s.name]?.state === 'running')?.name

  const completedCount = stages.filter(
    s => state.stages[s.name]?.state === 'succeeded' || state.stages[s.name]?.state === 'skipped'
  ).length

  const totalCount = stages.length
  const failed = Boolean(state.error)
  // Count the running stage as half-done so the bar advances *during* a long
  // stage instead of sitting frozen at the last completed step while its logs
  // stream (e.g. "0 of 2" pinned at 0% for the whole first stage).
  const progressUnits = completedCount + (!failed && currentStage ? 0.5 : 0)
  const progressPct = totalCount > 0 ? Math.round((progressUnits / totalCount) * 100) : 0

  return (
    <SetupScreen
      className="z-(--z-setup)"
      description={failed ? copy.failedDesc : copy.activeDesc}
      footer={
        failed ? (
          <>
            <span className="text-xs text-muted-foreground">
              {copy.transcriptSaved}{' '}
              <code className="font-mono text-(--ui-text-secondary)">%LOCALAPPDATA%\jettstui\logs\</code>
            </span>
            <div className="flex gap-2">
                <Button
                  onClick={async () => {
                    const text = state.log
                      .map(entry => (entry.stage ? `[${entry.stage}] ${entry.line}` : entry.line))
                      .join('\n')

                    const fullText = state.error ? `Error: ${state.error}\n\n${text}` : text

                    try {
                      await navigator.clipboard.writeText(fullText)
                      setCopied(true)
                      window.setTimeout(() => setCopied(false), 1500)
                    } catch {
                      // ignore -- some environments forbid clipboard writes
                    }
                  }}
                  size="sm"
                  variant="secondary"
                >
                  {copied ? copy.copiedOutput : copy.copyOutput}
                </Button>
                <Button
                  onClick={async () => {
                    // Tell main.ts to clear its latched failure BEFORE we
                    // reload. Otherwise the renderer reload calls getConnection
                    // and main short-circuits to the latched error without
                    // re-running install.ps1.
                    try {
                      await window.jettstuiDesktop?.resetBootstrap?.()
                    } catch {
                      // best-effort -- continue with reload regardless
                    }

                    window.location.reload()
                  }}
                  size="sm"
                  variant="default"
                >
                  {copy.reloadRetry}
                </Button>
            </div>
          </>
        ) : state.active ? (
              <Button
                disabled={cancelling}
                onClick={async () => {
                  setCancelling(true)

                  try {
                    await window.jettstuiDesktop?.cancelBootstrap?.()
                  } catch {
                    // ignore -- the failed/cancelled event will surface the result
                  }
                }}
                size="sm"
                variant="ghost"
              >
                {cancelling ? <Loader className="size-4" type="fourier-flow" /> : null}
                {cancelling ? copy.cancelling : copy.cancelInstall}
              </Button>
        ) : null
      }
      progress={progressPct / 100}
      step={failed ? 'failed' : 'installing'}
      title={failed ? copy.failedTitle : state.active ? copy.settingUpTitle : copy.finishingTitle}
    >
          {totalCount > 0 && (
            <div className="mb-4 flex items-center justify-between gap-3 text-xs text-muted-foreground" role="status">
              <span className="min-w-0 truncate">
                {copy.progress(completedCount, totalCount)}
                {currentStage && copy.currentStage(formatStageName(currentStage))}
              </span>
              <span className="tabular-nums">{progressPct}%</span>
            </div>
          )}

          {totalCount === 0 && state.active && (
            <p className="mb-4 text-sm text-muted-foreground" role="status">
              {copy.fetchingManifest}
            </p>
          )}

          {failed && state.error && (
            <div className="mb-4 flex items-start gap-2 text-sm">
              <ErrorIcon className="mt-0.5 shrink-0" size="1rem" />
              <div className="min-w-0">
                <div className="font-medium text-destructive">{copy.error}</div>
                <p className="mt-0.5 whitespace-pre-wrap break-words text-foreground/90">{state.error}</p>
              </div>
            </div>
          )}

          {stages.length > 0 && (
            <ol className="mb-4">
              {stages.map((stage, index) => (
                <StageRow descriptor={stage} index={index} key={stage.name} now={now} result={state.stages[stage.name]} />
              ))}
            </ol>
          )}

          <div className="pt-3">
            <Button
              className="-ml-2 text-muted-foreground hover:text-foreground"
              onClick={() => setLogOpen(v => !v)}
              size="xs"
              type="button"
              variant="ghost"
            >
              {logOpen ? <ChevronDown className={iconSize.sm} /> : <ChevronRight className={iconSize.sm} />}
              <span>{logOpen ? copy.hideOutput : copy.showOutput}</span>
              <span className="ml-1 tabular-nums">({copy.lines(state.log.length)})</span>
            </Button>

            {logOpen && (
              <LogView className={cn('mt-2', failed ? 'max-h-96' : 'max-h-64')}>
                {state.log.length === 0 ? (
                  <div>{copy.noOutput}</div>
                ) : (
                  <>
                    {state.log.map((entry, i) => (
                      <div className={cn(entry.stream === 'stderr' && 'text-muted-foreground/70')} key={i}>
                        {entry.stage ? <span className="text-muted-foreground/60">[{entry.stage}] </span> : null}
                        <span>{entry.line}</span>
                      </div>
                    ))}
                    <div ref={logEndRef} />
                  </>
                )}
              </LogView>
            )}
          </div>
    </SetupScreen>
  )
}

interface ChoiceRowProps {
  description: string
  disabled?: boolean
  icon: React.ComponentType<{ className?: string }>
  iconClassName?: string
  index: number
  onClick: () => void
  title: string
}

function ChoiceRow({ description, disabled, icon: Icon, iconClassName, index, onClick, title }: ChoiceRowProps) {
  return (
    <button
      className="setup-row group flex w-full items-start gap-3 rounded-md px-3 py-4 text-left transition-colors hover:bg-(--ui-control-hover-background) disabled:cursor-wait disabled:opacity-60"
      disabled={disabled}
      onClick={onClick}
      style={{ '--i': index } as React.CSSProperties}
      type="button"
    >
      <Icon className={cn('mt-0.5 size-4 shrink-0 text-muted-foreground', iconClassName)} />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">{title}</span>
        <span className="mt-1 block text-sm leading-5 text-muted-foreground">{description}</span>
      </span>
      <ChevronRight className="mt-0.5 size-4 shrink-0 text-muted-foreground transition group-hover:translate-x-0.5" />
    </button>
  )
}
