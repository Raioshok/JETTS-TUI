import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { ModelPickerDialog } from '@/components/model-picker'
import { SetupScreen, SetupTick } from '@/components/setup-screen'
import { Button } from '@/components/ui/button'
import { ErrorIcon } from '@/components/ui/error-state'
import { Input } from '@/components/ui/input'
import { Loader } from '@/components/ui/loader'
import { useI18n } from '@/i18n'
import { getGlobalModelOptions } from '@/jettstui'
import { ExternalLink, Loader2 } from '@/lib/icons'
import { cn } from '@/lib/utils'
import {
  cancelOnboardingFlow,
  copyDeviceCode,
  copyExternalCommand,
  type OnboardingContext,
  type OnboardingFlow,
  recheckExternalSignin,
  setOnboardingCode,
  setOnboardingModel,
  startProviderOAuth,
  submitOnboardingCode
} from '@/store/onboarding'

import { providerTitle } from './providers'

export function FlowPanel({
  children,
  ctx,
  flow,
  leaving,
  onBegin
}: {
  children?: React.ReactNode
  ctx: OnboardingContext
  flow: OnboardingFlow
  leaving: boolean
  onBegin: () => void
}) {
  const { t } = useI18n()
  const title = 'provider' in flow && flow.provider ? providerTitle(flow.provider) : ''

  const screen = { children, className: 'z-(--z-onboarding)' }

  if (flow.status === 'starting') {
    return <SetupScreen {...screen} progress={0.4} step="starting" title={t.onboarding.startingSignIn(title)} />
  }

  if (flow.status === 'submitting') {
    return <SetupScreen {...screen} progress={0.75} step="submitting" title={t.onboarding.verifyingCode(title)} />
  }

  if (flow.status === 'success') {
    return <SetupScreen {...screen} progress={0.9} step="success" title={t.onboarding.connectedPicking(title)} />
  }

  if (flow.status === 'confirming_model') {
    return (
      <ConfirmingModelPanel flow={flow} leaving={leaving} onBegin={onBegin} profile={ctx.profile}>
        {children}
      </ConfirmingModelPanel>
    )
  }

  if (flow.status === 'error') {
    return (
      <SetupScreen
        {...screen}
        footer={
          <>
            <Button className="-ml-2" onClick={cancelOnboardingFlow} variant="ghost">
              {t.onboarding.pickDifferentProvider}
            </Button>
            {flow.provider && (
              <Button onClick={() => flow.provider && void startProviderOAuth(flow.provider, ctx)}>
                {t.onboarding.tryAgain}
              </Button>
            )}
          </>
        }
        progress={0.4}
        step="error"
        title={title ? t.onboarding.signInWith(title) : t.onboarding.headerTitle}
      >
        {children}
        <div className="flex items-start gap-1.5 text-sm text-destructive" role="alert">
          <ErrorIcon className="mt-0.5 shrink-0" size="0.875rem" />
          <span>{flow.message || t.onboarding.signInFailed}</span>
        </div>
      </SetupScreen>
    )
  }

  if (flow.status === 'awaiting_user') {
    return (
      <Step close={children} title={t.onboarding.signInWith(title)}>
        <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
          <li>{t.onboarding.openedBrowser(title)}</li>
          <li>{t.onboarding.authorizeThere}</li>
          <li>
            {flow.start.loopback === true
              ? t.onboarding.autoPickupHint
              : flow.start.loopback === false
                ? t.onboarding.noAutoPickup
                : t.onboarding.copyAuthCode}
          </li>
        </ol>
        <Input
          autoFocus
          onChange={e => setOnboardingCode(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && void submitOnboardingCode(ctx)}
          placeholder={t.onboarding.pasteAuthCode}
          value={flow.code}
        />
        {flow.error && (
          <div className="flex items-start gap-1.5 text-sm text-destructive" role="alert">
            <ErrorIcon className="mt-0.5 shrink-0" size="0.875rem" />
            <span>{flow.error}</span>
          </div>
        )}
        <FlowFooter left={<DocsLink href={flow.start.auth_url}>{t.onboarding.reopenAuthPage}</DocsLink>}>
          <CancelBtn />
          <Button disabled={!flow.code.trim()} onClick={() => void submitOnboardingCode(ctx)}>
            {t.common.continue}
          </Button>
        </FlowFooter>
      </Step>
    )
  }

  if (flow.status === 'external_pending') {
    return (
      <Step close={children} title={t.onboarding.signInWith(title)}>
        <p className="text-sm text-muted-foreground">{t.onboarding.externalPending(title)}</p>
        <CodeBlock copied={flow.copied} onCopy={() => void copyExternalCommand()} text={flow.provider.cli_command} />
        <FlowFooter
          left={
            flow.provider.docs_url ? (
              <DocsLink href={flow.provider.docs_url}>{t.onboarding.docs(title)}</DocsLink>
            ) : null
          }
        >
          <CancelBtn />
          <Button onClick={() => void recheckExternalSignin(ctx)}>{t.onboarding.signedIn}</Button>
        </FlowFooter>
      </Step>
    )
  }

  if (flow.status !== 'polling') {
    return null
  }

  return (
    <Step close={children} title={t.onboarding.signInWith(title)}>
      <p className="text-sm text-muted-foreground">{t.onboarding.deviceCodeOpened(title)}</p>
      <DeviceCode code={flow.start.user_code} copied={flow.copied} onCopy={() => void copyDeviceCode()} />
      <FlowFooter left={<DocsLink href={flow.start.verification_url}>{t.onboarding.reopenVerification}</DocsLink>}>
        <span className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="size-3 animate-spin" />
          {t.onboarding.waitingAuthorize}
        </span>
        <CancelBtn size="sm" />
      </FlowFooter>
    </Step>
  )
}

function Step({ children, close, title }: { children: React.ReactNode; close?: React.ReactNode; title: string }) {
  return (
    <SetupScreen className="z-(--z-onboarding)" progress={0.6} step="sign-in" title={title}>
      {close}
      <div className="grid gap-5">{children}</div>
    </SetupScreen>
  )
}

// Device-code display: OTP-style — each character in its own readonly cell.
// The whole row is the copy button (no side button, no checkmark); on copy the
// cells flash emerald for feedback. Dashes render as quiet separators.
function DeviceCode({ code, copied, onCopy }: { code: string; copied: boolean; onCopy: () => void }) {
  const { t } = useI18n()

  return (
    <button
      aria-label={t.onboarding.copy}
      className="group flex w-full flex-wrap items-center gap-1.5"
      onClick={onCopy}
      type="button"
    >
      {[...code].map((ch, i) =>
        ch === '-' || ch === ' ' ? (
          <span className="w-1.5 text-center text-lg text-muted-foreground" key={i}>
            –
          </span>
        ) : (
          <span
            className={cn(
              'flex size-10 phone:size-8 items-center justify-center rounded-md border font-mono text-xl font-semibold uppercase transition-colors',
              copied
                ? 'border-primary/50 text-primary'
                : 'border-(--stroke-float) text-foreground group-hover:border-(--ui-stroke-secondary)'
            )}
            key={i}
          >
            {ch}
          </span>
        )
      )}
    </button>
  )
}

function CodeBlock({ copied, onCopy, text }: { copied: boolean; onCopy: () => void; text: string }) {
  const { t } = useI18n()

  return (
    <div className="flex items-center justify-between gap-3 rounded-md border border-(--stroke-float) px-3 py-2">
      <code className="min-w-0 flex-1 truncate font-mono text-sm">
        <span className="mr-2 select-none text-muted-foreground">$</span>
        {text}
      </code>
      <Button onClick={onCopy} size="sm" variant="outline">
        {copied ? t.common.copied : t.onboarding.copy}
      </Button>
    </div>
  )
}

function FlowFooter({ children, left }: { children: React.ReactNode; left?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0">{left}</div>
      <div className="flex items-center gap-3">{children}</div>
    </div>
  )
}

function CancelBtn({ size = 'default' }: { size?: 'default' | 'sm' }) {
  const { t } = useI18n()

  return (
    <Button onClick={cancelOnboardingFlow} size={size} variant="ghost">
      {t.common.cancel}
    </Button>
  )
}

function ConfirmingModelPanel({
  children,
  flow,
  leaving,
  onBegin,
  profile
}: {
  children?: React.ReactNode
  flow: Extract<OnboardingFlow, { status: 'confirming_model' }>
  leaving: boolean
  onBegin: () => void
  profile?: string
}) {
  const { t } = useI18n()
  // Local state controls whether the model picker dialog is open.
  // We reuse the existing ModelPickerDialog component (the same picker
  // available from the chat shell) rather than building an inline
  // dropdown — gives us search, multi-provider listing if relevant, and
  // a familiar UI for users who'll see this picker again later.
  const [pickerOpen, setPickerOpen] = useState(false)

  // Pull pricing + tier for the just-picked default so the confirm card
  // shows the same $/Mtok + Free/Pro info the picker and CLI do.
  const options = useQuery({
    queryKey: ['onboarding-model-options', flow.providerSlug],
    queryFn: () => getGlobalModelOptions({ includeUnconfigured: true, explicitOnly: false })
  })

  const providerRow = options.data?.providers?.find(
    p => String(p.slug).toLowerCase() === flow.providerSlug.toLowerCase()
  )

  const price = providerRow?.pricing?.[flow.currentModel]
  const freeTier = providerRow?.free_tier

  return (
    <SetupScreen
      className="z-(--z-onboarding)"
      footer={
        <Button autoFocus className="phone:h-12 phone:w-full" disabled={flow.saving} onClick={onBegin} size="lg">
          {flow.saving ? <Loader2 className="animate-spin" /> : null}
          {t.onboarding.startChatting}
        </Button>
      }
      leaving={leaving}
      progress={1}
      step="connected"
      title={
        <span className="inline-flex items-center gap-2.5">
          {t.onboarding.connectedProvider(flow.label)}
          <SetupTick className="size-6" />
        </span>
      }
    >
      {children}
      <div className="flex items-center justify-between gap-3 border-y border-(--ui-stroke-tertiary) py-3">
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">
            {t.onboarding.defaultModel}
            {typeof freeTier === 'boolean' ? ` (${freeTier ? t.onboarding.freeTier : t.onboarding.pro})` : null}
          </p>
          <p className="truncate text-base">{flow.currentModel}</p>
          {price && (price.input || price.output) && (
            <p className="text-xs text-muted-foreground tabular-nums">
              {price.free ? t.onboarding.free : t.onboarding.price(price.input || '?', price.output || '?')}
            </p>
          )}
        </div>
        <Button disabled={flow.saving} onClick={() => setPickerOpen(true)} variant="outline">
          {t.onboarding.change}
        </Button>
      </div>

      {/*
        ModelPickerDialog's content sits on the modal rung, which is below the
        onboarding overlay — it would render underneath and swallow pointer
        events. Lift it to the rung above onboarding. Its own dim-backdrop
        layer stays on the modal-backdrop rung: onboarding already dims the
        rest of the screen, so a second backdrop would double up.
      */}
      <ModelPickerDialog
        contentClassName="z-(--z-onboarding-popover)"
        currentModel={flow.currentModel}
        currentProvider={flow.providerSlug}
        onOpenChange={setPickerOpen}
        onSelect={({ model }) => {
          void setOnboardingModel(model)
          setPickerOpen(false)
        }}
        open={pickerOpen}
        profile={profile}
      />
    </SetupScreen>
  )
}

export function DocsLink({ children, href }: { children: React.ReactNode; href: string }) {
  return (
    <Button asChild size="xs" variant="text">
      <a href={href} rel="noreferrer" target="_blank">
        <ExternalLink className="size-3" />
        {children}
      </a>
    </Button>
  )
}

export function Status({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2.5 py-1 text-sm text-muted-foreground" role="status">
      <Loader className="size-7" type="lemniscate-bloom" />
      {children}
    </div>
  )
}
