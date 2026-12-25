import { useState } from 'react'

import { Button } from '@/components/ui/button'
import { Codicon } from '@/components/ui/codicon'
import { Textarea } from '@/components/ui/textarea'
import { Tip } from '@/components/ui/tooltip'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import { notify, notifyError } from '@/store/notifications'

import type { BotDetailData } from './detail'

/** What the Bot has learned. The user can correct it like any teammate's notes. */
export function BotNotes({ data, onSave }: { data: BotDetailData; onSave: (notes: string[]) => Promise<void> }) {
  const { t } = useI18n()
  const d = t.botDesk
  const [notes, setNotes] = useState(data.notes)
  const [saving, setSaving] = useState(false)
  // Three characters join two notes in the file, and they count.
  const used = notes.filter(note => note.trim()).join('\n§\n').length
  const dirty = notes.join('\0') !== data.notes.join('\0')

  const save = async () => {
    setSaving(true)

    try {
      await onSave(notes)
      notify({ kind: 'success', message: d.notesSaved })
    } catch (err) {
      notifyError(err, d.notesFailed)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="grid gap-3">
      <p className="max-w-prose text-sm text-(--ui-text-secondary)">{d.notesHint}</p>
      {notes.length === 0 && <p className="text-sm text-(--ui-text-tertiary)">{d.noNotes}</p>}
      <ul className="grid gap-2">
        {notes.map((note, index) => (
          // The list has no ids; rows are only appended or removed here.
          <li className="flex items-start gap-1.5" key={index}>
            <Textarea
              aria-label={`${d.tabs.notes} ${index + 1}`}
              className="min-h-9 flex-1"
              onChange={event => setNotes(notes.map((item, i) => (i === index ? event.target.value : item)))}
              rows={Math.min(6, note.split('\n').length + Math.floor(note.length / 90))}
              value={note}
            />
            <Tip label={t.common.remove}>
              <Button
                aria-label={t.common.remove}
                onClick={() => setNotes(notes.filter((_, i) => i !== index))}
                size="icon-sm"
                variant="ghost"
              >
                <Codicon name="close" size="0.8rem" />
              </Button>
            </Tip>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={() => setNotes([...notes, ''])} size="sm" variant="outline">
          {d.addNote}
        </Button>
        <Button disabled={!dirty || saving || used > data.limit} onClick={() => void save()} size="sm">
          {t.common.save}
        </Button>
        <span
          className={cn(
            'text-xs tabular-nums',
            used > data.limit ? 'text-destructive' : 'text-(--ui-text-tertiary)'
          )}
        >
          {d.notesUsed(used, data.limit)}
        </span>
      </div>
    </div>
  )
}
