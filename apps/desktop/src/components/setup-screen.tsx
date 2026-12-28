import * as React from 'react'

import { cn } from '@/lib/utils'

interface SetupMarkProps extends React.ComponentProps<'svg'> {
  /** 0–1. The prompt's cursor grows with it; without it, it blinks. */
  progress?: number
}

/** The `>_` prompt every setup and start screen opens with. Its cursor is the progress bar. */
export function SetupMark({ className, progress, style, ...props }: SetupMarkProps) {
  return (
    <svg
      aria-hidden="true"
      className={cn('setup-mark h-13 w-18 shrink-0', className)}
      data-working={progress !== undefined || undefined}
      style={{ '--done': Math.min(1, Math.max(0.16, progress ?? 0.16)), ...style } as React.CSSProperties}
      viewBox="0 0 90 60"
      {...props}
    >
      <path className="setup-mark-chevron" d="M8 10 28 30 8 50" />
      <path className="setup-mark-cursor" d="M38 50H86" pathLength="1" />
    </svg>
  )
}

/** A tick that draws itself when it appears. */
export function SetupTick({ className, ...props }: React.ComponentProps<'svg'>) {
  return (
    <svg aria-hidden="true" className={cn('setup-tick size-4', className)} viewBox="0 0 16 16" {...props}>
      <path d="M3 8.5 6.5 12 13 4.5" />
    </svg>
  )
}

interface SetupScreenProps extends Omit<React.ComponentProps<'div'>, 'title'> {
  description?: React.ReactNode
  /** Actions, kept in reach at the bottom while the content scrolls. */
  footer?: React.ReactNode
  /** Fades the whole screen out to reveal the app. */
  leaving?: boolean
  progress?: number
  /** Changing it glides the next step in; the mark stays put. */
  step: string
  title: React.ReactNode
}

/** One full-page setup step: mark, heading, content, actions. */
export function SetupScreen({
  children,
  className,
  description,
  footer,
  leaving = false,
  progress,
  step,
  title,
  ...props
}: SetupScreenProps) {
  // A phone keyboard left open by the chat would cover most of the choices.
  React.useEffect(() => {
    if (document.documentElement.hasAttribute('data-phone')) {
      (document.activeElement as HTMLElement | null)?.blur()
    }
  }, [])

  return (
    <div
      className={cn(
        'setup-screen fixed inset-0 overflow-y-auto overscroll-contain bg-(--ui-chat-surface-background)',
        className
      )}
      data-leaving={leaving || undefined}
      {...props}
    >
      <div className="mx-auto flex min-h-full w-full max-w-[36rem] flex-col px-6 pt-[max(3.5rem,11dvh)]">
        <SetupMark className="-ml-1" progress={progress} />
        <div className="setup-step flex flex-1 flex-col" key={step}>
          <h2 className="mt-5 text-[1.75rem] leading-tight text-balance" data-slot="page-title">
            {title}
          </h2>
          {description ? (
            <p className="mt-2 max-w-prose text-sm leading-6 text-(--ui-text-tertiary)">{description}</p>
          ) : null}
          <div className="mt-6 pb-6">{children}</div>
          {footer ? (
            <div className="sticky bottom-0 -mx-3 mt-auto flex flex-wrap items-center justify-between gap-x-3 gap-y-2 bg-(--ui-chat-surface-background) px-3 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:mt-0 sm:pb-10 phone:flex-col-reverse phone:items-stretch phone:[&_button]:m-0 phone:[&_button]:h-11">
              {footer}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}
