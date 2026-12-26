import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { useI18n } from '@/i18n'
import { createCronJob, deleteCronJob, getCronJobs, pauseCronJob, resumeCronJob, triggerCronJob } from '@/jettstui'
import { errorText } from '@/lib/error-text'
import type { JettsBot } from '@/store/bots'
import { askConfirm } from '@/store/confirm'
import { notify, notifyError } from '@/store/notifications'
import type { CronJob } from '@/types/jettstui'

import { JobIdeas } from './jobs'

const SCHEDULES = {
  hourly: '0 * * * *',
  daily: '0 9 * * *',
  weekdays: '0 9 * * 1-5',
  weekly: '0 9 * * 1'
} as const

type Schedule = keyof typeof SCHEDULES

/** A Bot's routines are ordinary scheduled jobs that carry its id. */
export function BotRoutines({ bot, profile }: { bot: JettsBot; profile: string }) {
  const { t } = useI18n()
  const d = t.botDesk
  const jobs = useQuery({ queryKey: ['bot-jobs', profile], queryFn: () => getCronJobs(profile), staleTime: 0 })
  const [prompt, setPrompt] = useState('')
  const [schedule, setSchedule] = useState<Schedule>('daily')
  const [busy, setBusy] = useState(false)
  const routines = jobs.data?.filter(job => job.bot === bot.id)

  const run = async (action: () => Promise<unknown>, done?: string) => {
    setBusy(true)

    try {
      await action()

      if (done) {
        notify({ kind: 'success', message: done })
      }

      return true
    } catch (err) {
      notifyError(err, d.routineFailed)

      return false
    } finally {
      await jobs.refetch()
      setBusy(false)
    }
  }

  const add = async () => {
    const task = prompt.trim()

    const added = await run(() =>
      createCronJob({
        bot: bot.id,
        deliver: 'local',
        name: `${bot.name}: ${task.split('\n')[0].slice(0, 48)}`,
        prompt: task,
        schedule: SCHEDULES[schedule]
      })
    )

    if (added) {
      setPrompt('')
    }
  }

  return (
    <div className="grid gap-4">
      <p className="max-w-prose text-sm text-(--ui-text-secondary)">
        {d.routinesHint}
        {bot.accounts?.length ? ` ${d.routinesDraft}` : ''}
      </p>
      {jobs.error && <p className="text-xs text-destructive">{errorText(jobs.error)}</p>}
      {routines && routines.length > 0 && (
        <ul className="grid divide-y divide-(--ui-stroke-tertiary)">
          {routines.map(job => (
            <Routine busy={busy} job={job} key={job.id} run={run} />
          ))}
        </ul>
      )}
      <form
        className="grid gap-3 rounded-xl border border-(--ui-stroke-tertiary) p-4"
        onSubmit={event => {
          event.preventDefault()
          void add()
        }}
      >
        <Field label={d.routineWhat}>
          <Textarea
            onChange={event => setPrompt(event.target.value)}
            placeholder={d.routinePlaceholder}
            rows={2}
            value={prompt}
          />
        </Field>
        {!prompt && <JobIdeas accounts={bot.accounts ?? []} onPick={setPrompt} />}
        <div className="flex flex-wrap items-center gap-2">
          <Select onValueChange={value => setSchedule(value as Schedule)} value={schedule}>
            <SelectTrigger aria-label={d.routineWhen} className="w-52">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(SCHEDULES) as Schedule[]).map(id => (
                <SelectItem key={id} value={id}>
                  {d.schedules[id]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button disabled={busy || !prompt.trim()} size="sm" type="submit">
            {d.addRoutine}
          </Button>
        </div>
      </form>
    </div>
  )
}

function Routine({
  busy,
  job,
  run
}: {
  busy: boolean
  job: CronJob
  run: (action: () => Promise<unknown>, done?: string) => Promise<boolean>
}) {
  const { t } = useI18n()
  const d = t.botDesk
  const on = job.enabled && job.state !== 'paused'

  return (
    <li className="flex flex-wrap items-center gap-3 py-3 first:pt-0">
      <Switch
        aria-label={job.name ?? job.id}
        checked={on}
        disabled={busy}
        onCheckedChange={next => void run(() => (next ? resumeCronJob(job.id) : pauseCronJob(job.id)))}
      />
      <div className="grid min-w-0 flex-1 gap-0.5">
        <span className="line-clamp-2 text-sm">{job.prompt}</span>
        <span className="text-xs text-(--ui-text-tertiary)">
          {on && job.next_run_at
            ? d.nextRun(new Date(job.next_run_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }))
            : d.paused}
        </span>
        {job.last_error && <span className="line-clamp-2 text-xs text-destructive">{job.last_error}</span>}
      </div>
      <Button
        disabled={busy}
        onClick={() => void run(() => triggerCronJob(job.id), d.routineStarted)}
        size="sm"
        variant="ghost"
      >
        {t.common.run}
      </Button>
      <Button
        disabled={busy}
        onClick={() =>
          askConfirm({
            confirmLabel: t.common.remove,
            description: job.prompt ?? '',
            onConfirm: async () => void (await run(() => deleteCronJob(job.id))),
            title: d.removeRoutine
          })
        }
        size="sm"
        variant="ghost"
      >
        {t.common.remove}
      </Button>
    </li>
  )
}
