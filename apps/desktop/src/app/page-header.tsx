import type { ReactNode } from 'react'

import { cn } from '@/lib/utils'

interface PageHeaderProps {
  /** Right-aligned controls (search, "+ New", tabs, …). */
  actions?: ReactNode
  className?: string
  subtitle?: ReactNode
  title: ReactNode
}

/** The one header every full page in the workspace opens with, so moving
 *  between features never moves the title. */
export function PageHeader({ actions, className, subtitle, title }: PageHeaderProps) {
  return (
    <header className={cn('flex shrink-0 flex-wrap items-end justify-between gap-x-6 gap-y-3', className)}>
      <div className="grid min-w-0 max-w-2xl gap-1">
        <h1 className="text-[1.625rem] font-semibold leading-8 tracking-tight text-(--ui-text-primary)" data-slot="page-title">
          {title}
        </h1>
        {subtitle ? <p className="text-sm leading-5 text-(--ui-text-secondary)">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  )
}
