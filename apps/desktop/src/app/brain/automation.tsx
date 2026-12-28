import { useStore } from '@nanostores/react'
import { useQuery } from '@tanstack/react-query'
import { type ReactNode, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { Button } from '@/components/ui/button'
import { RowButton } from '@/components/ui/row-button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useI18n } from '@/i18n'
import {
  checkBrain,
  createCronJob,
  getBrainPrompt,
  getCronJobs,
  openBrainInObsidian,
  pauseCronJob,
  resumeCronJob,
  updateCronJob
} from '@/jettstui'
import { errorText } from '@/lib/error-text'
import { setCronFocusJobId } from '@/store/cron'
import { notify, notifyError } from '@/store/notifications'
import { $currentCwd } from '@/store/session'
import type { BrainStatus, CronJob } from '@/types/jettstui'

import { runInNewSession } from '../new-session'
import { CRON_ROUTE, navigateToWorkspacePage } from '../routes'

type BrainAction = 'improve' | 'sync'

// The schedule is an ordinary job on the Scheduled jobs page, found by name.
const JOB_NAMES: Record<BrainAction, string> = { improve: 'Brain: tidy up', sync: 'Brain: sync project' }

const SCHEDULES = { daily: '0 9 * * *', weekly: '0 9 * * 1' } as const
export type BrainSchedule = 'custom' | 'off' | keyof typeof SCHEDULES

export function brainScheduleOf(job: CronJob | undefined): BrainSchedule {
  if (!job?.enabled || job.state === 'paused') {
    return 'off'
  }

  const expr = job.schedule?.expr

  return expr === SCHEDULES.daily ? 'daily' : expr === SCHEDULES.weekly ? 'weekly' : 'custom'
}

export function BrainAutomation({
  onOpenNote,
  profile,
  status
}: {
  onOpenNote: (path: string) => void
  profile: string
  status: BrainStatus
}) {
  const { t } = useI18n()
  const c = t.brain
  // The chat's folder is what "this project" means everywhere else in the app.
  const project = useStore($currentCwd) || status.project || ''
  const jobs = useQuery({ queryFn: () => getCronJobs(profile), queryKey: ['brain-jobs', profile], staleTime: 0 })
  const check = useQuery({ queryFn: checkBrain, queryKey: ['brain-check', profile], staleTime: 0 })

  const openInObsidian = async () => {
    try {
      await openBrainInObsidian()
    } catch (err) {
      notifyError(err, c.obsidianFailed)
    }
  }

  return (
    <div className="relative grid min-h-0 max-w-3xl flex-1 grid-cols-[minmax(0,1fr)] content-start gap-8 overflow-y-auto pb-8">
      <section className="grid gap-3">
        <h2 className="text-sm font-medium">{c.keepUpToDate}</h2>
        {jobs.error && <p className="text-xs text-destructive">{errorText(jobs.error)}</p>}
        <AutomationCard
          action="sync"
          description={c.syncBody(project || c.noProject)}
          disabled={!project || !jobs.data}
          job={jobs.data?.find(job => job.name === JOB_NAMES.sync)}
          onChanged={() => jobs.refetch()}
          project={project}
          title={c.syncTitle}
        />
        <AutomationCard
          action="improve"
          description={c.improveBody}
          disabled={!jobs.data}
          job={jobs.data?.find(job => job.name === JOB_NAMES.improve)}
          onChanged={() => jobs.refetch()}
          project={project}
          title={c.improveTitle}
        />
        <p className="text-xs text-(--ui-text-tertiary)">{c.runsUseTokens}</p>
      </section>

      <section className="grid gap-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-medium">{c.health}</h2>
          <Button disabled={check.isFetching} onClick={() => void check.refetch()} size="xs" variant="ghost">
            {c.checkAgain}
          </Button>
        </div>
        {check.error ? (
          <p className="text-xs text-destructive">{errorText(check.error)}</p>
        ) : check.data?.ok ? (
          <p className="text-sm text-(--ui-text-secondary)">{c.healthy}</p>
        ) : (
          check.data && (
            <div className="grid gap-1 text-sm text-(--ui-text-secondary)">
              {check.data.missing_folders.length > 0 && (
                <p>{c.missingFolders(check.data.missing_folders.join(', '))}</p>
              )}
              {check.data.unresolved_links.length > 0 && (
                <p className="wrap-anywhere">
                  {c.brokenLinks(check.data.unresolved_links.length)}{' '}
                  {check.data.unresolved_links.slice(0, 12).join(', ')}
                </p>
              )}
            </div>
          )
        )}
      </section>

      <section className="grid gap-3">
        <h2 className="text-sm font-medium">{c.aboutVault}</h2>
        <dl className="grid grid-cols-[8rem_1fr] gap-y-1.5 text-sm">
          <dt className="text-(--ui-text-tertiary)">{c.folder}</dt>
          <dd className="font-mono text-xs leading-5 wrap-anywhere">{status.vault}</dd>
          <dt className="text-(--ui-text-tertiary)">{c.tabNotes}</dt>
          <dd className="tabular-nums">{status.notes}</dd>
        </dl>
        <div className="flex gap-2">
          <Button onClick={() => onOpenNote('00-System/Agent Protocol.md')} size="sm" variant="outline">
            {c.openRules}
          </Button>
          {status.obsidian_cli && (
            <Button onClick={() => void openInObsidian()} size="sm" variant="outline">
              {c.openObsidian}
            </Button>
          )}
        </div>
      </section>
    </div>
  )
}

function AutomationCard({
  action,
  description,
  disabled,
  job,
  onChanged,
  project,
  title
}: {
  action: BrainAction
  description: ReactNode
  disabled: boolean
  job: CronJob | undefined
  onChanged: () => Promise<unknown>
  project: string
  title: string
}) {
  const { t } = useI18n()
  const c = t.brain
  const navigate = useNavigate()
  const [saving, setSaving] = useState(false)
  const schedule = brainScheduleOf(job)

  const setSchedule = async (next: BrainSchedule) => {
    if (next === 'custom') {
      return
    }

    setSaving(true)

    try {
      if (next === 'off') {
        // Paused, not deleted, so a prompt edited on the jobs page survives.
        if (job) {
          await pauseCronJob(job.id)
        }
      } else if (job) {
        await updateCronJob(job.id, { schedule: SCHEDULES[next] })

        if (schedule === 'off') {
          await resumeCronJob(job.id)
        }
      } else {
        const { prompt } = await getBrainPrompt(action, project)

        await createCronJob({
          deliver: 'local',
          name: JOB_NAMES[action],
          prompt,
          schedule: SCHEDULES[next],
          workdir: project || undefined
        })
      }
    } catch (err) {
      notifyError(err, c.scheduleFailed)
    } finally {
      await onChanged()
      setSaving(false)
    }
  }

  return (
    <article className="flex flex-wrap items-center gap-3 rounded-xl border border-(--ui-stroke-tertiary) bg-(--ui-bg-elevated) p-4">
      <div className="min-w-60 flex-1">
        <h3 className="text-[0.8125rem] font-medium">{title}</h3>
        <p className="mt-0.5 text-xs leading-5 wrap-anywhere text-(--ui-text-tertiary)">{description}</p>
        {job && (
          <RowButton
            className="mt-1 text-xs text-(--ui-text-secondary) underline-offset-2 hover:underline"
            onClick={() => {
              setCronFocusJobId(job.id)
              navigateToWorkspacePage(navigate, CRON_ROUTE)
            }}
          >
            {c.seeJob}
          </RowButton>
        )}
      </div>
      <Select
        disabled={disabled || saving}
        onValueChange={value => void setSchedule(value as BrainSchedule)}
        value={schedule}
      >
        <SelectTrigger aria-label={c.scheduleFor(title)} className="w-44">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="off">{c.schedules.off}</SelectItem>
          <SelectItem value="daily">{c.schedules.daily}</SelectItem>
          <SelectItem value="weekly">{c.schedules.weekly}</SelectItem>
          {schedule === 'custom' && (
            <SelectItem value="custom">{job?.schedule_display || c.schedules.custom}</SelectItem>
          )}
        </SelectContent>
      </Select>
      <Button
        onClick={() => {
          if (!runInNewSession(`/brain ${action}`)) {
            notify({ kind: 'warning', message: c.runFailed })
          }
        }}
        size="sm"
        variant="outline"
      >
        {c.runNow}
      </Button>
    </article>
  )
}
