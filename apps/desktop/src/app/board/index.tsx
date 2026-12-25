import { useStore } from '@nanostores/react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { PageLoader } from '@/components/page-loader'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { ErrorState } from '@/components/ui/error-state'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { RowButton } from '@/components/ui/row-button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { useI18n } from '@/i18n'
import { commentOnBoardTask, createBoardTask, getBoard, getBoardTask, updateBoardTask } from '@/jettstui'
import { errorText } from '@/lib/error-text'
import { relativeTime } from '@/lib/time'
import { cn } from '@/lib/utils'
import { notify, notifyError } from '@/store/notifications'
import { $activeGatewayProfile, $profiles } from '@/store/profile'
import type { BoardResponse, BoardStatus, BoardTask } from '@/types/jettstui'

import { useRefreshHotkey } from '../hooks/use-refresh-hotkey'
import { runInNewSession } from '../new-session'
import { Panel, PanelEmpty, PanelHeader } from '../overlays/panel'

// The dispatcher works cards on its own, so an open board has to follow it.
const REFRESH_MS = 10_000
const UNASSIGNED = '__none__'

/** Shown even when empty; the others appear once a card lands in them. */
const CORE_COLUMNS: readonly BoardStatus[] = ['todo', 'ready', 'running', 'review', 'done']

/** Only the dispatcher may start a card, so `running` is never a target. */
const MOVE_TARGETS: readonly BoardStatus[] = ['triage', 'todo', 'ready', 'blocked', 'scheduled', 'done']

const useBoardKey = () => ['board', useStore($activeGatewayProfile)]

export function BoardView() {
  const { t } = useI18n()
  const c = t.board
  const queryClient = useQueryClient()
  const queryKey = useBoardKey()
  const board = useQuery({ queryFn: getBoard, queryKey, refetchInterval: REFRESH_MS, retry: 1 })
  const [creating, setCreating] = useState(false)
  const [openId, setOpenId] = useState<null | string>(null)
  const [dropTarget, setDropTarget] = useState<BoardStatus | null>(null)

  const refresh = () => queryClient.invalidateQueries({ queryKey })
  useRefreshHotkey(() => void refresh())

  const move = async (id: string, status: BoardStatus) => {
    // Paint the move now; the refetch settles what the backend decided.
    queryClient.setQueryData<BoardResponse>(queryKey, current => (current ? moveCard(current, id, status) : current))

    try {
      await updateBoardTask(id, { status })
    } catch (err) {
      notifyError(err, c.moveFailed)
    } finally {
      void refresh()
    }
  }

  const columns = board.data?.columns.filter(column => CORE_COLUMNS.includes(column.name) || column.tasks.length > 0)
  const empty = columns?.every(column => column.tasks.length === 0)

  // The board lives in a bundled plugin that can be turned off.
  const unavailable = board.error instanceof Error && /\b404\b/.test(board.error.message)

  return (
    <Panel>
      <PanelHeader
        actions={
          board.data && (
            <Button onClick={() => setCreating(true)} size="sm">
              {c.newTask}
            </Button>
          )
        }
        subtitle={c.subtitle}
        title={t.sidebar.nav.board}
      />
      {board.isPending && <PageLoader />}
      {board.error && !board.data && (
        <ErrorState
          className="m-auto max-w-md"
          description={unavailable ? c.unavailableBody : errorText(board.error)}
          title={unavailable ? c.unavailableTitle : c.loadFailed}
        >
          <Button className="mx-auto" onClick={() => void board.refetch()} size="sm" variant="outline">
            {t.common.retry}
          </Button>
        </ErrorState>
      )}
      {columns && empty && (
        <PanelEmpty
          action={
            <Button onClick={() => setCreating(true)} size="sm">
              {c.newTask}
            </Button>
          }
          description={c.emptyBody}
          icon="project"
          title={c.emptyTitle}
        />
      )}
      {columns && !empty && (
        <div className="flex min-h-0 flex-1 gap-3 overflow-x-auto pb-4">
          {columns.map(column => {
            const accepts = MOVE_TARGETS.includes(column.name)

            return (
              <section
                aria-label={c.columns[column.name]}
                className={cn(
                  'flex min-h-0 w-64 shrink-0 flex-col rounded-xl bg-(--ui-bg-tertiary)/40 p-2',
                  dropTarget === column.name && 'bg-(--ui-control-active-background)'
                )}
                key={column.name}
                onDragLeave={() => setDropTarget(null)}
                onDragOver={event => {
                  if (accepts) {
                    event.preventDefault()
                    setDropTarget(column.name)
                  }
                }}
                onDrop={event => {
                  event.preventDefault()
                  setDropTarget(null)
                  const id = event.dataTransfer.getData(CARD_MIME)

                  if (id && !column.tasks.some(task => task.id === id)) {
                    void move(id, column.name)
                  }
                }}
              >
                <h2 className="flex items-center gap-2 px-1.5 pt-0.5 pb-2 text-xs font-medium text-(--ui-text-secondary)">
                  {c.columns[column.name]}
                  <span className="tabular-nums text-(--ui-text-tertiary)">{column.tasks.length}</span>
                </h2>
                <div className="grid min-h-0 flex-1 content-start gap-2 overflow-y-auto">
                  {column.tasks.map(task => (
                    <Card key={task.id} onOpen={() => setOpenId(task.id)} task={task} />
                  ))}
                </div>
              </section>
            )
          })}
        </div>
      )}
      {creating && <NewTaskDialog onClose={() => setCreating(false)} onCreated={() => void refresh()} />}
      {openId && (
        <TaskDialog id={openId} onChanged={() => void refresh()} onClose={() => setOpenId(null)} onMove={move} />
      )}
    </Panel>
  )
}

const CARD_MIME = 'application/x-jettstui-board-card'

export function moveCard(board: BoardResponse, id: string, status: BoardStatus): BoardResponse {
  const task = board.columns.flatMap(column => column.tasks).find(item => item.id === id)

  if (!task) {
    return board
  }

  return {
    ...board,
    columns: board.columns.map(column => {
      const rest = column.tasks.filter(item => item.id !== id)

      return { ...column, tasks: column.name === status ? [{ ...task, status }, ...rest] : rest }
    })
  }
}

function Card({ onOpen, task }: { onOpen: () => void; task: BoardTask }) {
  const { t } = useI18n()
  const note = task.status === 'blocked' ? task.last_failure_error || task.latest_summary : task.latest_summary

  return (
    <RowButton
      className="grid w-full gap-1.5 rounded-lg border border-(--ui-stroke-tertiary) bg-(--ui-bg-elevated) p-3 text-left hover:border-(--ui-stroke-secondary)"
      draggable={task.status !== 'running'}
      onClick={onOpen}
      onDragStart={event => event.dataTransfer.setData(CARD_MIME, task.id)}
    >
      <span className="line-clamp-3 text-[0.8125rem] leading-5 text-(--ui-text-primary)">{task.title}</span>
      {note && <span className="line-clamp-2 text-xs leading-4 text-(--ui-text-tertiary)">{note}</span>}
      <span className="flex justify-between gap-2 text-xs text-(--ui-text-tertiary)">
        <span className="truncate">{task.assignee || t.board.unassigned}</span>
        <span className="shrink-0">{relativeTime(task.created_at * 1000)}</span>
      </span>
    </RowButton>
  )
}

function AssigneeSelect({ onChange, value }: { onChange: (value: string) => void; value: string }) {
  const { t } = useI18n()
  const profiles = useStore($profiles).map(profile => profile.name)
  const names = value && !profiles.includes(value) ? [value, ...profiles] : profiles

  return (
    <Select onValueChange={next => onChange(next === UNASSIGNED ? '' : next)} value={value || UNASSIGNED}>
      <SelectTrigger aria-label={t.board.assignee} className="w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={UNASSIGNED}>{t.board.unassigned}</SelectItem>
        {names.map(name => (
          <SelectItem key={name} value={name}>
            {name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

function NewTaskDialog({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const { t } = useI18n()
  const c = t.board
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [assignee, setAssignee] = useState('')
  const [saving, setSaving] = useState(false)

  const create = async () => {
    setSaving(true)

    try {
      const result = await createBoardTask({
        assignee: assignee || undefined,
        body: body.trim() || undefined,
        title: title.trim()
      })

      if (result.warning) {
        notify({ kind: 'warning', message: result.warning })
      }

      onCreated()
      onClose()
    } catch (err) {
      notifyError(err, c.saveFailed)
      setSaving(false)
    }
  }

  return (
    <Dialog onOpenChange={open => !open && !saving && onClose()} open>
      <DialogContent className="max-w-lg">
        <form
          className="grid gap-4"
          onSubmit={event => {
            event.preventDefault()

            if (title.trim() && !saving) {
              void create()
            }
          }}
        >
          <DialogHeader>
            <DialogTitle>{c.newTask}</DialogTitle>
            <DialogDescription>{c.newTaskHint}</DialogDescription>
          </DialogHeader>
          <Field htmlFor="board-title" label={c.title}>
            <Input autoFocus id="board-title" onChange={event => setTitle(event.target.value)} value={title} />
          </Field>
          <Field htmlFor="board-body" label={c.details} optional optionalLabel={c.optional}>
            <Textarea id="board-body" onChange={event => setBody(event.target.value)} rows={5} value={body} />
          </Field>
          <Field label={c.assignee}>
            <AssigneeSelect onChange={setAssignee} value={assignee} />
          </Field>
          <DialogFooter>
            <Button disabled={saving} onClick={onClose} type="button" variant="ghost">
              {t.common.cancel}
            </Button>
            <Button disabled={saving || !title.trim()} type="submit">
              {c.create}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function TaskDialog({
  id,
  onChanged,
  onClose,
  onMove
}: {
  id: string
  onChanged: () => void
  onClose: () => void
  onMove: (id: string, status: BoardStatus) => Promise<void>
}) {
  const { t } = useI18n()
  const c = t.board
  const queryKey = [...useBoardKey(), id]
  const detail = useQuery({ queryFn: () => getBoardTask(id), queryKey, retry: 1 })
  const [comment, setComment] = useState('')
  const [busy, setBusy] = useState(false)
  const [archiving, setArchiving] = useState(false)
  const task = detail.data?.task

  const change = async (work: () => Promise<unknown>) => {
    setBusy(true)

    try {
      await work()
      await detail.refetch()
      onChanged()

      return true
    } catch (err) {
      notifyError(err, c.saveFailed)

      return false
    } finally {
      setBusy(false)
    }
  }

  const continueInChat = () => {
    if (!task) {
      return
    }

    const context = [task.title, task.body, task.latest_summary || task.result].filter(Boolean).join('\n\n')

    if (runInNewSession(c.continuePrompt(task.id, context))) {
      onClose()
    }
  }

  return (
    <>
      <Dialog onOpenChange={open => !open && onClose()} open>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="pr-6">{task?.title ?? c.loading}</DialogTitle>
            <DialogDescription>{id}</DialogDescription>
          </DialogHeader>
          {detail.error && !task && <ErrorState description={errorText(detail.error)} title={c.loadFailed} />}
          {task && (
            <div className="grid max-h-[60vh] gap-5 overflow-y-auto pr-1">
              <div className="grid grid-cols-2 gap-4">
                <Field label={c.status}>
                  {task.status === 'running' ? (
                    <p className="py-1.5 text-sm">{c.columns.running}</p>
                  ) : (
                    <Select
                      disabled={busy}
                      onValueChange={status => void onMove(id, status as BoardStatus).then(() => detail.refetch())}
                      value={task.status}
                    >
                      <SelectTrigger aria-label={c.status} className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {[...new Set([...MOVE_TARGETS, task.status])].map(status => (
                          <SelectItem key={status} value={status}>
                            {c.columns[status]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </Field>
                <Field label={c.assignee}>
                  <AssigneeSelect
                    onChange={assignee => void change(() => updateBoardTask(id, { assignee }))}
                    value={task.assignee ?? ''}
                  />
                </Field>
              </div>
              {task.last_failure_error && (
                <p className="rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">
                  {task.last_failure_error}
                </p>
              )}
              <TextSection label={c.details} text={task.body} />
              <TextSection label={c.result} text={task.latest_summary || task.result} />
              <section className="grid gap-2">
                <h3 className="text-xs font-medium">{c.comments}</h3>
                {detail.data?.comments.map(item => (
                  <div className="text-sm" key={item.id}>
                    <span className="text-xs text-(--ui-text-tertiary)">
                      {item.author}, {relativeTime(item.created_at * 1000)}
                    </span>
                    <p className="whitespace-pre-wrap">{item.body}</p>
                  </div>
                ))}
                <form
                  className="flex gap-2"
                  onSubmit={event => {
                    event.preventDefault()

                    if (comment.trim() && !busy) {
                      void change(() => commentOnBoardTask(id, comment.trim())).then(ok => ok && setComment(''))
                    }
                  }}
                >
                  <Input
                    aria-label={c.addComment}
                    className="flex-1"
                    onChange={event => setComment(event.target.value)}
                    placeholder={c.addComment}
                    value={comment}
                  />
                  <Button disabled={busy || !comment.trim()} size="sm" type="submit" variant="outline">
                    {c.comment}
                  </Button>
                </form>
              </section>
            </div>
          )}
          <DialogFooter>
            <Button className="mr-auto" disabled={!task} onClick={() => setArchiving(true)} variant="ghost">
              {c.archive}
            </Button>
            <Button disabled={!task} onClick={continueInChat}>
              {c.continueInChat}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        confirmLabel={c.archive}
        description={c.archiveHint}
        dismissOnConfirm
        onClose={() => setArchiving(false)}
        onConfirm={async () => {
          await updateBoardTask(id, { status: 'archived' })
          onChanged()
          onClose()
        }}
        open={archiving}
        title={c.archiveTitle(task?.title ?? id)}
      />
    </>
  )
}

function TextSection({ label, text }: { label: string; text: null | string | undefined }) {
  if (!text) {
    return null
  }

  return (
    <section className="grid gap-1.5">
      <h3 className="text-xs font-medium">{label}</h3>
      <p className="text-sm whitespace-pre-wrap text-(--ui-text-secondary)">{text}</p>
    </section>
  )
}
