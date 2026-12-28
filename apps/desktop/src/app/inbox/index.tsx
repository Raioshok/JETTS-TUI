import { useStore } from '@nanostores/react'
import { type ReactNode, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { SecretDialog, SudoDialog } from '@/components/prompt-overlays'
import { Button } from '@/components/ui/button'
import { Codicon } from '@/components/ui/codicon'
import { Input } from '@/components/ui/input'
import { RowButton } from '@/components/ui/row-button'
import { useI18n } from '@/i18n'
import { sessionTitle } from '@/lib/chat-runtime'
import { relativeTime } from '@/lib/time'
import { setCronFocusJobId } from '@/store/cron'
import { $failedCronJobs, $inboxRequests, answerQuestion, type InboxRequest } from '@/store/inbox'
import { answerApproval } from '@/store/native-notifications'
import { notifyError } from '@/store/notifications'
import { $sessions, $unreadFinishedSessionIds, sessionMatchesStoredId } from '@/store/session'
import { $workingSessionIds } from '@/store/session-states'

import { openSession } from '../open-session'
import { Panel, PanelEmpty, PanelHeader } from '../overlays/panel'
import { CRON_ROUTE, navigateToWorkspacePage } from '../routes'

/** Everything that needs the user, from every session and job, in one place. */
export function InboxView() {
  const { t } = useI18n()
  const c = t.inbox
  const navigate = useNavigate()
  const requests = useStore($inboxRequests)
  const working = useStore($workingSessionIds)
  const finished = useStore($unreadFinishedSessionIds)
  const failedJobs = useStore($failedCronJobs)
  const sessions = useStore($sessions)

  const waiting = new Set(requests.map(request => request.storedId))
  const running = working.filter(id => !waiting.has(id))
  const session = (id: string) => sessions.find(item => sessionMatchesStoredId(item, id))

  const title = (id: string) => {
    const match = session(id)

    return match ? sessionTitle(match) : t.sidebar.nav['new-session']
  }

  const when = (id: string) => {
    const at = session(id)?.last_active

    return at ? relativeTime(at * 1000) : ''
  }

  const open = (id: string) => openSession(id, navigate)

  return (
    <Panel>
      <PanelHeader subtitle={c.subtitle} title={t.sidebar.nav.inbox} />
      <div className="mx-auto flex min-h-0 w-full max-w-3xl flex-1 flex-col gap-8 overflow-y-auto pb-8">
        {requests.length + running.length + finished.length + failedJobs.length === 0 && (
          <PanelEmpty description={c.emptyBody} icon="inbox" title={c.emptyTitle} />
        )}
        <Section count={requests.length} label={c.needsYou}>
          {requests.map(request => (
            <NeedsYouCard
              key={request.runtimeId}
              onOpen={() => open(request.storedId)}
              request={request}
              title={title(request.storedId)}
            />
          ))}
        </Section>
        <Section count={running.length} label={c.running}>
          {running.map(id => (
            <InboxRow icon="sync" key={id} meta={when(id)} onOpen={() => open(id)} title={title(id)} />
          ))}
        </Section>
        <Section
          action={
            <Button onClick={() => $unreadFinishedSessionIds.set([])} size="xs" variant="ghost">
              {c.markRead}
            </Button>
          }
          count={finished.length}
          label={c.finished}
        >
          {finished.map(id => (
            <InboxRow icon="pass" key={id} meta={when(id)} onOpen={() => open(id)} title={title(id)} />
          ))}
        </Section>
        <Section count={failedJobs.length} label={c.failedJobs}>
          {failedJobs.map(job => (
            <InboxRow
              detail={job.last_error}
              icon="error"
              key={job.id}
              onOpen={() => {
                setCronFocusJobId(job.id)
                navigateToWorkspacePage(navigate, CRON_ROUTE)
              }}
              title={job.name || job.id}
            />
          ))}
        </Section>
      </div>
    </Panel>
  )
}

function Section({
  action,
  children,
  count,
  label
}: {
  action?: ReactNode
  children: ReactNode
  count: number
  label: string
}) {
  if (count === 0) {
    return null
  }

  return (
    <section className="grid gap-2">
      <div className="flex min-h-6 items-center gap-2">
        <h2 className="text-sm font-medium text-(--ui-text-primary)">{label}</h2>
        <span className="text-xs tabular-nums text-(--ui-text-tertiary)">{count}</span>
        <div className="ml-auto">{action}</div>
      </div>
      {children}
    </section>
  )
}

function InboxRow({
  detail,
  icon,
  meta,
  onOpen,
  title
}: {
  detail?: null | string
  icon: string
  meta?: string
  onOpen: () => void
  title: string
}) {
  return (
    <RowButton
      className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-(--ui-row-hover-background)"
      onClick={onOpen}
    >
      <Codicon className="shrink-0 text-(--ui-text-tertiary)" name={icon} size="0.95rem" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[0.8125rem] text-(--ui-text-primary)">{title}</span>
        {detail && <span className="block truncate text-xs text-(--ui-text-tertiary)">{detail}</span>}
      </span>
      {meta && <span className="shrink-0 text-xs text-(--ui-text-tertiary)">{meta}</span>}
    </RowButton>
  )
}

function NeedsYouCard({ onOpen, request, title }: { onOpen: () => void; request: InboxRequest; title: string }) {
  const { t } = useI18n()
  const c = t.inbox
  const { approval, question, secret, sudo } = request
  const [entering, setEntering] = useState(false)
  const [answer, setAnswer] = useState('')
  const [busy, setBusy] = useState(false)

  const send = async (work: () => Promise<void>) => {
    setBusy(true)

    try {
      await work()
    } catch (err) {
      notifyError(err, c.answerFailed)
    } finally {
      setBusy(false)
    }
  }

  const reply = (text: string) => {
    if (question && text.trim()) {
      void send(() => answerQuestion(question, text.trim()))
    }
  }

  return (
    <article className="grid gap-3 rounded-xl border border-(--ui-stroke-secondary) bg-(--ui-bg-elevated) p-4">
      <header className="flex items-center gap-2">
        <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-amber-500" />
        <h3 className="min-w-0 flex-1 truncate text-[0.8125rem] font-medium">{title}</h3>
        <Button onClick={onOpen} size="xs" variant="ghost">
          {c.open}
        </Button>
      </header>
      {approval ? (
        <>
          <p className="text-sm text-(--ui-text-secondary)">{approval.description || c.wantsToRun}</p>
          {approval.command && (
            <pre className="max-h-40 overflow-auto rounded-lg bg-(--ui-bg-tertiary) px-3 py-2 font-mono text-xs whitespace-pre-wrap wrap-anywhere">
              {approval.command}
            </pre>
          )}
          <div className="flex gap-2">
            <Button
              disabled={busy}
              onClick={() => void send(() => answerApproval(approval, 'once'))}
              size="sm"
            >
              {c.allow}
            </Button>
            <Button
              disabled={busy}
              onClick={() => void send(() => answerApproval(approval, 'deny'))}
              size="sm"
              variant="outline"
            >
              {t.assistant.approval.reject}
            </Button>
          </div>
        </>
      ) : question ? (
        <>
          <p className="text-sm text-(--ui-text-primary)">{question.question}</p>
          {question.choices && question.choices.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {question.choices.map(choice => (
                <Button
                  className="h-auto min-h-8 max-w-full shrink text-left whitespace-normal wrap-anywhere"
                  disabled={busy}
                  key={choice}
                  onClick={() => reply(choice)}
                  size="sm"
                  variant="outline"
                >
                  {choice}
                </Button>
              ))}
            </div>
          )}
          <form
            className="flex gap-2"
            onSubmit={event => {
              event.preventDefault()
              reply(answer)
            }}
          >
            <Input
              aria-label={t.assistant.clarify.placeholder}
              className="flex-1"
              onChange={event => setAnswer(event.target.value)}
              placeholder={t.assistant.clarify.placeholder}
              value={answer}
            />
            <Button disabled={busy || !answer.trim()} size="sm" type="submit">
              {c.send}
            </Button>
          </form>
        </>
      ) : secret || sudo ? (
        <>
          <p className="text-sm text-(--ui-text-secondary)">
            {sudo ? t.prompts.sudoDesc : secret?.prompt || t.prompts.secretDesc}
          </p>
          <Button className="justify-self-start" onClick={() => setEntering(true)} size="sm">
            {sudo ? c.enterPassword : c.enterSecret(secret?.envVar || t.prompts.secretPlaceholder)}
          </Button>
          {entering && (sudo ? <SudoDialog sessionId={request.runtimeId} /> : <SecretDialog sessionId={request.runtimeId} />)}
        </>
      ) : (
        <p className="text-sm text-(--ui-text-secondary)">{c.answerInSession}</p>
      )}
    </article>
  )
}
