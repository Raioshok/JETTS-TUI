import { useStore } from '@nanostores/react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { PageLoader } from '@/components/page-loader'
import { Button } from '@/components/ui/button'
import { Codicon } from '@/components/ui/codicon'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { ErrorState } from '@/components/ui/error-state'
import { Field, FieldHint } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useI18n } from '@/i18n'
import { captureToBrain, getBrain, saveBrainNote, setupBrain } from '@/jettstui'
import { errorText } from '@/lib/error-text'
import { $brainNotePath } from '@/store/brain'
import { notify, notifyError } from '@/store/notifications'
import { $activeGatewayProfile } from '@/store/profile'
import { $currentCwd } from '@/store/session'
import type { BrainStatus } from '@/types/jettstui'

import { useRefreshHotkey } from '../hooks/use-refresh-hotkey'
import { Panel, PanelHeader } from '../overlays/panel'

import { BrainAutomation } from './automation'
import { folderLabel, groupNotes } from './note-text'
import { BrainNotes } from './notes'

const INBOX_NOTE = '11-Inbox/Inbox.md'
// Agents and Obsidian write here too.
const REFRESH_MS = 30_000

type BrainTab = 'automation' | 'notes'

export function BrainView() {
  const { t } = useI18n()
  const c = t.brain
  const queryClient = useQueryClient()
  const profile = useStore($activeGatewayProfile)

  const brain = useQuery({
    queryFn: getBrain,
    queryKey: ['brain', profile],
    refetchInterval: REFRESH_MS,
    retry: 1,
    staleTime: 0
  })

  const [tab, setTab] = useState<BrainTab>('notes')
  const [creating, setCreating] = useState(false)

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['brain', profile] })
  useRefreshHotkey(() => void refresh())

  const openNote = (path: string) => {
    $brainNotePath.set(path)
    setTab('notes')
  }

  const status = brain.data
  const ready = status?.initialized

  return (
    <Panel>
      <PanelHeader
        actions={
          ready && (
            <>
              <SegmentedControl
                onChange={setTab}
                options={[
                  { id: 'notes', label: c.tabNotes },
                  { id: 'automation', label: c.tabAutomation }
                ]}
                value={tab}
              />
              <Button onClick={() => setCreating(true)} size="sm">
                {c.newNote}
              </Button>
            </>
          )
        }
        subtitle={c.subtitle}
        title={t.sidebar.nav.brain}
      />
      {brain.isPending && <PageLoader />}
      {brain.error && !status && (
        <ErrorState className="m-auto max-w-md" description={errorText(brain.error)} title={c.loadFailed}>
          <Button className="mx-auto" onClick={() => void brain.refetch()} size="sm" variant="outline">
            {t.common.retry}
          </Button>
        </ErrorState>
      )}
      {status && !ready && <BrainSetup onReady={refresh} status={status} />}
      {status && ready && (
        <>
          <Capture inboxItems={status.inbox_items} onOpenInbox={() => openNote(INBOX_NOTE)} onSaved={refresh} />
          {tab === 'notes' ? (
            <BrainNotes files={status.files} profile={profile} />
          ) : (
            <BrainAutomation onOpenNote={openNote} profile={profile} status={status} />
          )}
        </>
      )}
      {creating && status && (
        <NewNoteDialog
          onClose={() => setCreating(false)}
          onCreated={path => {
            openNote(path)
            void refresh()
          }}
          status={status}
        />
      )}
    </Panel>
  )
}

/** Capture first, sort later: one line that lands in the vault's inbox. */
function Capture({
  inboxItems,
  onOpenInbox,
  onSaved
}: {
  inboxItems: number
  onOpenInbox: () => void
  onSaved: () => Promise<void>
}) {
  const { t } = useI18n()
  const c = t.brain
  const queryClient = useQueryClient()
  const [text, setText] = useState('')
  const [saving, setSaving] = useState(false)

  const save = async () => {
    setSaving(true)

    try {
      await captureToBrain(text)
      setText('')
      notify({ kind: 'success', message: c.captured })
      void queryClient.invalidateQueries({ queryKey: ['brain-note'] })
      void onSaved()
    } catch (err) {
      notifyError(err, c.captureFailed)
    } finally {
      setSaving(false)
    }
  }

  return (
    <form
      className="mb-5 flex shrink-0 items-center gap-2"
      onSubmit={event => {
        event.preventDefault()

        if (text.trim() && !saving) {
          void save()
        }
      }}
    >
      <Input
        aria-label={c.capturePlaceholder}
        className="flex-1"
        onChange={event => setText(event.target.value)}
        placeholder={c.capturePlaceholder}
        value={text}
      />
      <Button disabled={saving || !text.trim()} size="sm" type="submit" variant="outline">
        {c.capture}
      </Button>
      {inboxItems > 0 && (
        <Button onClick={onOpenInbox} size="sm" type="button" variant="ghost">
          <Codicon name="inbox" size="0.875rem" />
          {c.toSort(inboxItems)}
        </Button>
      )}
    </form>
  )
}

function BrainSetup({ onReady, status }: { onReady: () => Promise<void>; status: BrainStatus }) {
  const { t } = useI18n()
  const c = t.brain
  const cwd = useStore($currentCwd)
  const [vault, setVault] = useState(status.vault)
  const [working, setWorking] = useState(false)

  const create = async () => {
    setWorking(true)

    try {
      await setupBrain({ project: cwd || undefined, vault: vault.trim() })
      await onReady()
    } catch (err) {
      notifyError(err, c.setupFailed)
    } finally {
      setWorking(false)
    }
  }

  return (
    <form
      className="m-auto grid w-full max-w-lg gap-5"
      onSubmit={event => {
        event.preventDefault()

        if (vault.trim() && !working) {
          void create()
        }
      }}
    >
      <div className="grid gap-2">
        <h2 className="text-base font-medium">{c.setupTitle}</h2>
        <p className="text-sm leading-6 text-(--ui-text-secondary)">{c.setupBody}</p>
      </div>
      <Field htmlFor="brain-vault" label={c.folder}>
        <Input id="brain-vault" onChange={event => setVault(event.target.value)} value={vault} />
        <FieldHint>{c.folderHint}</FieldHint>
      </Field>
      <Button className="justify-self-start" disabled={working || !vault.trim()} type="submit">
        {working ? c.creating : c.setupAction}
      </Button>
    </form>
  )
}

function NewNoteDialog({
  onClose,
  onCreated,
  status
}: {
  onClose: () => void
  onCreated: (path: string) => void
  status: BrainStatus
}) {
  const { t } = useI18n()
  const c = t.brain
  const folders = groupNotes(status.files).flatMap(([folder]) => (folder ? [folder] : []))
  const [name, setName] = useState('')
  const [folder, setFolder] = useState(folders.find(item => item.endsWith('Knowledge')) ?? folders[0] ?? '')
  const [saving, setSaving] = useState(false)

  const create = async () => {
    setSaving(true)
    const title = name.trim().replace(/\.md$/i, '')

    try {
      const note = await saveBrainNote({
        base_hash: null,
        content: `# ${title.split('/').at(-1)}\n\n`,
        path: `${folder ? `${folder}/` : ''}${title}.md`
      })

      onCreated(note.path)
      onClose()
    } catch (err) {
      notifyError(err, c.saveFailed)
      setSaving(false)
    }
  }

  return (
    <Dialog onOpenChange={open => !open && !saving && onClose()} open>
      <DialogContent className="max-w-md">
        <form
          className="grid gap-4"
          onSubmit={event => {
            event.preventDefault()

            if (name.trim() && !saving) {
              void create()
            }
          }}
        >
          <DialogHeader>
            <DialogTitle>{c.newNote}</DialogTitle>
            <DialogDescription>{c.newNoteHint}</DialogDescription>
          </DialogHeader>
          <Field htmlFor="brain-note-name" label={c.noteName}>
            <Input autoFocus id="brain-note-name" onChange={event => setName(event.target.value)} value={name} />
          </Field>
          {folders.length > 0 && (
            <Field label={c.folder}>
              <Select onValueChange={setFolder} value={folder}>
                <SelectTrigger aria-label={c.folder} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {folders.map(item => (
                    <SelectItem key={item} value={item}>
                      {folderLabel(item)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          )}
          <DialogFooter>
            <Button disabled={saving} onClick={onClose} type="button" variant="ghost">
              {t.common.cancel}
            </Button>
            <Button disabled={saving || !name.trim()} type="submit">
              {c.createNote}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
