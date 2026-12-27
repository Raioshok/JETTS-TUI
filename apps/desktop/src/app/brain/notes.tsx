import { useStore } from '@nanostores/react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { MarkdownTextContent } from '@/components/assistant-ui/markdown-text'
import { CodeEditor } from '@/components/chat/code-editor'
import { PageLoader } from '@/components/page-loader'
import { Button } from '@/components/ui/button'
import { DisclosureCaret } from '@/components/ui/disclosure-caret'
import { ErrorState } from '@/components/ui/error-state'
import { RowButton } from '@/components/ui/row-button'
import { SearchField } from '@/components/ui/search-field'
import { useI18n } from '@/i18n'
import { getBrainNote, saveBrainNote, searchBrain } from '@/jettstui'
import { errorText } from '@/lib/error-text'
import { relativeTime } from '@/lib/time'
import { cn } from '@/lib/utils'
import { $brainDrafts, $brainNotePath, setBrainDraft } from '@/store/brain'
import { notify, notifyError } from '@/store/notifications'
import type { BrainFile, BrainNote } from '@/types/jettstui'

import { useDebounced } from '../hooks/use-debounced'
import { PanelEmpty } from '../overlays/panel'

import {
  folderLabel,
  groupNotes,
  linkWikilinks,
  NOTE_LINK_PREFIX,
  noteTitle,
  resolveNoteLink,
  splitNote
} from './note-text'

const REFRESH_MS = 30_000
const HOME_NOTE = 'Dashboard.md'

export function BrainNotes({ files, profile }: { files: BrainFile[]; profile: string }) {
  const { t } = useI18n()
  const c = t.brain
  const picked = useStore($brainNotePath)
  const [query, setQuery] = useState('')

  // A note that is open but not listed yet was just created.
  const path = picked ?? files.find(file => file.path === HOME_NOTE)?.path ?? files[0]?.path

  return (
    <div className="flex min-h-0 flex-1 gap-6 phone:flex-col phone:gap-3">
      <nav aria-label={c.tabNotes} className="flex w-60 shrink-0 flex-col gap-2 phone:h-2/5 phone:w-full">
        <SearchField onChange={setQuery} placeholder={c.search} value={query} />
        <div className="min-h-0 flex-1 overflow-y-auto pb-6">
          {query.trim() ? (
            <SearchResults active={path} profile={profile} query={query} />
          ) : (
            <NoteTree active={path} files={files} />
          )}
        </div>
      </nav>
      {path ? (
        <NoteView files={files} key={`${profile}:${path}`} path={path} profile={profile} />
      ) : (
        <PanelEmpty description={c.emptyBody} icon="notebook" title={c.emptyTitle} />
      )}
    </div>
  )
}

function NoteRow({ active, detail, label, path }: { active: boolean; detail?: string; label: string; path: string }) {
  const { t } = useI18n()
  const edited = path in useStore($brainDrafts)

  return (
    <RowButton
      aria-current={active ? 'page' : undefined}
      className={cn(
        'grid w-full rounded-md px-2 py-1 text-left text-[0.8125rem] text-(--ui-text-secondary) hover:bg-(--ui-row-hover-background)',
        active && 'bg-(--ui-row-active-background) text-foreground'
      )}
      onClick={() => $brainNotePath.set(path)}
    >
      <span className="flex min-w-0 items-center gap-1.5">
        <span className="truncate">{label}</span>
        {edited && (
          <span
            aria-label={t.brain.unsaved}
            className="ml-auto size-1.5 shrink-0 rounded-full bg-amber-500"
            role="img"
          />
        )}
      </span>
      {detail && <span className="truncate text-xs text-(--ui-text-tertiary)">{detail}</span>}
    </RowButton>
  )
}

function NoteTree({ active, files }: { active: string | undefined; files: BrainFile[] }) {
  // Starts folded to the folder in use: a fresh vault already has 40+ notes.
  const [toggled, setToggled] = useState<Record<string, boolean>>({})

  return groupNotes(files).map(([folder, notes]) => {
    const open = toggled[folder] ?? (folder === '' || Boolean(active?.startsWith(`${folder}/`)))

    const rows = notes.map(({ path }) => {
      const parent = path.split('/').slice(1, -1).join('/')

      return (
        <NoteRow active={path === active} detail={parent || undefined} key={path} label={noteTitle(path)} path={path} />
      )
    })

    if (!folder) {
      return (
        <div className="mb-1" key="">
          {rows}
        </div>
      )
    }

    return (
      <section key={folder}>
        <RowButton
          aria-expanded={open}
          className="flex w-full items-center gap-1 rounded-md px-1 py-1 text-left text-xs font-medium text-(--ui-text-tertiary) hover:text-foreground"
          onClick={() => setToggled(current => ({ ...current, [folder]: !open }))}
        >
          <DisclosureCaret open={open} />
          <span className="flex-1 truncate">{folderLabel(folder)}</span>
          <span className="pr-1 tabular-nums">{notes.length}</span>
        </RowButton>
        {open && <div className="mb-1 pl-3">{rows}</div>}
      </section>
    )
  })
}

function SearchResults({ active, profile, query }: { active: string | undefined; profile: string; query: string }) {
  const { t } = useI18n()
  const c = t.brain
  const needle = useDebounced(query.trim(), 200)

  const search = useQuery({
    queryFn: () => searchBrain(needle),
    queryKey: ['brain-search', profile, needle]
  })

  if (search.error) {
    return <p className="px-2 py-1 text-xs text-destructive">{errorText(search.error)}</p>
  }

  if (search.data?.results.length === 0) {
    return <p className="px-2 py-1 text-xs text-(--ui-text-tertiary)">{c.noMatches}</p>
  }

  return search.data?.results.map(hit => (
    <NoteRow
      active={hit.path === active}
      detail={hit.text || undefined}
      key={hit.path}
      label={noteTitle(hit.path)}
      path={hit.path}
    />
  ))
}

function NoteView({ files, path, profile }: { files: BrainFile[]; path: string; profile: string }) {
  const { t } = useI18n()
  const c = t.brain
  const queryClient = useQueryClient()
  const queryKey = ['brain-note', profile, path]
  const draft = useStore($brainDrafts)[path]

  const note = useQuery({
    queryFn: () => getBrainNote(path),
    queryKey,
    refetchInterval: draft ? false : REFRESH_MS,
    staleTime: 0,
    retry: 1
  })

  const [saving, setSaving] = useState(false)
  // The disk version that beat ours, once a save was refused.
  const [newer, setNewer] = useState<BrainNote | null>(null)

  const save = async (baseHash = draft?.baseHash) => {
    if (!draft || !baseHash || saving) {
      return
    }

    setSaving(true)

    try {
      const saved = await saveBrainNote({ base_hash: baseHash, content: draft.content, path })
      queryClient.setQueryData<BrainNote>(queryKey, current =>
        current ? { ...current, content: draft.content, hash: saved.hash, modified: saved.modified } : current
      )
      setNewer(null)

      // Typed while the save was in flight? Keep that text, now based on what
      // was just written.
      const latest = $brainDrafts.get()[path]
      const unchanged = latest?.content === draft.content
      setBrainDraft(path, latest && !unchanged ? { baseHash: saved.hash, content: latest.content } : null)
      notify({ kind: 'success', message: c.saved })
      void queryClient.invalidateQueries({ queryKey: ['brain', profile] })
    } catch (err) {
      if (err instanceof Error && /\b409\b/.test(err.message)) {
        try {
          setNewer(await getBrainNote(path))

          return
        } catch {
          // Moved or deleted: fall through to the backend's own message.
        }
      }

      notifyError(err, c.saveFailed)
    } finally {
      setSaving(false)
    }
  }

  const followLink = (event: React.MouseEvent) => {
    const href = (event.target as Element).closest('a')?.getAttribute('href')

    if (!href?.startsWith(NOTE_LINK_PREFIX)) {
      return
    }

    event.preventDefault()
    event.stopPropagation()
    const target = decodeURIComponent(href.slice(NOTE_LINK_PREFIX.length))
    const found = resolveNoteLink(target, files)

    if (found) {
      $brainNotePath.set(found)
    } else {
      notify({ kind: 'info', message: c.noSuchNote(target) })
    }
  }

  if (note.error && !note.data) {
    return (
      <ErrorState className="m-auto max-w-md" description={errorText(note.error)} title={c.loadFailed}>
        <Button className="mx-auto" onClick={() => void note.refetch()} size="sm" variant="outline">
          {t.common.retry}
        </Button>
      </ErrorState>
    )
  }

  if (!note.data) {
    return <PageLoader />
  }

  const { body, properties } = splitNote(note.data.content)

  return (
    <article className="flex min-h-0 min-w-0 flex-1 flex-col gap-3">
      <header className="flex shrink-0 items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-base font-medium">{noteTitle(path)}</h2>
          <p className="truncate text-xs text-(--ui-text-tertiary)">
            {c.changed(path, relativeTime(note.data.modified * 1000))}
          </p>
        </div>
        {draft ? (
          <>
            <Button
              disabled={saving}
              onClick={() => {
                setBrainDraft(path, null)
                setNewer(null)
              }}
              size="sm"
              variant="ghost"
            >
              {c.discard}
            </Button>
            <Button disabled={saving} onClick={() => void save()} size="sm">
              {t.common.save}
            </Button>
          </>
        ) : (
          <Button
            onClick={() => setBrainDraft(path, { baseHash: note.data.hash, content: note.data.content })}
            size="sm"
            variant="outline"
          >
            {c.edit}
          </Button>
        )}
      </header>
      {draft && newer && (
        <div
          className="flex shrink-0 flex-wrap items-center gap-2 rounded-lg bg-amber-500/10 px-3 py-2 text-xs"
          role="alert"
        >
          <span className="flex-1">{c.conflict}</span>
          <Button
            onClick={() => {
              queryClient.setQueryData(queryKey, newer)
              setBrainDraft(path, null)
              setNewer(null)
            }}
            size="xs"
            variant="outline"
          >
            {c.useTheirs}
          </Button>
          <Button onClick={() => void save(newer.hash)} size="xs" variant="outline">
            {c.keepMine}
          </Button>
        </div>
      )}
      {draft ? (
        <div className="min-h-0 flex-1 pb-6">
          <CodeEditor
            filePath={path}
            framed
            initialValue={draft.content}
            onChange={content => {
              const baseHash = $brainDrafts.get()[path]?.baseHash

              if (baseHash) {
                setBrainDraft(path, { baseHash, content })
              }
            }}
            onSave={() => void save()}
          />
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto pb-8" onClickCapture={followLink}>
          <div className="max-w-3xl">
            {properties.length > 0 && (
              <dl className="mb-4 flex flex-wrap gap-x-4 gap-y-1 text-xs">
                {properties.map(([key, value]) => (
                  <div className="flex gap-1.5" key={key}>
                    <dt className="text-(--ui-text-tertiary)">{key.replaceAll('_', ' ')}</dt>
                    <dd className="text-(--ui-text-secondary)">{value}</dd>
                  </div>
                ))}
              </dl>
            )}
            <MarkdownTextContent authored disableArtifacts isRunning={false} text={linkWikilinks(body)} />
            {note.data.backlinks.length > 0 && (
              <section className="mt-8 border-t border-(--ui-stroke-tertiary) pt-4">
                <h3 className="mb-1 text-xs font-medium text-(--ui-text-tertiary)">{c.linkedFrom}</h3>
                {note.data.backlinks.map(link => (
                  <NoteRow active={false} detail={link} key={link} label={noteTitle(link)} path={link} />
                ))}
              </section>
            )}
          </div>
        </div>
      )}
    </article>
  )
}
