import type { BrainFile } from '@/types/jettstui'

export interface NoteText {
  body: string
  /** Simple `key: value` front matter; empty ones are dropped. */
  properties: [string, string][]
}

const FRONT_MATTER = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/
const WIKILINK = /!?\[\[([^\]|#\n]+)(#[^\]|\n]+)?(?:\|([^\]\n]+))?\]\]/g
const CODE = /(```[\s\S]*?(?:```|$)|`[^`\n]*`)/

export const NOTE_LINK_PREFIX = '#note:'

export function splitNote(source: string): NoteText {
  // The Markdown renderer only recognises fences that end in a bare newline.
  const content = source.replaceAll('\r\n', '\n')
  const match = FRONT_MATTER.exec(content)

  if (!match) {
    return { body: content, properties: [] }
  }

  const properties = match[1].split(/\r?\n/).flatMap((line): [string, string][] => {
    const [, key, raw] = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(line) ?? []
    const value = raw?.trim().replace(/^(["'])(.*)\1$/, '$2')

    return key && value && value !== '[]' ? [[key, value]] : []
  })

  return { body: content.slice(match[0].length), properties }
}

/** `[[target|label]]` → a Markdown link the page can follow. Code is left alone. */
export function linkWikilinks(body: string): string {
  return body
    .split(CODE)
    .map((part, index) =>
      index % 2 === 1
        ? part
        : part.replace(WIKILINK, (_match, target: string, _heading, label?: string) => {
            const text = (label ?? target.split('/').at(-1) ?? target).trim().replace(/([\\[\]])/g, '\\$1')

            return `[${text}](${NOTE_LINK_PREFIX}${encodeURIComponent(target.trim())})`
          })
    )
    .join('')
}

/** The note a wikilink points at: by full path, else by file name. */
export function resolveNoteLink(target: string, files: readonly BrainFile[]): string | undefined {
  const wanted = target.replaceAll('\\', '/').replace(/\.md$/i, '').toLowerCase()
  const bare = (path: string) => path.replace(/\.md$/i, '').toLowerCase()

  return (
    files.find(file => bare(file.path) === wanted) ??
    files.find(file => bare(file.path).split('/').at(-1) === wanted.split('/').at(-1))
  )?.path
}

export const noteTitle = (path: string) => (path.split('/').at(-1) ?? path).replace(/\.md$/i, '')

/** `01-Projects` → `Projects`. The number only fixes the order on disk. */
export const folderLabel = (folder: string) => folder.replace(/^\d+-/, '')

/** Top-level folder → its notes, in on-disk order. Loose notes come first (''). */
export function groupNotes(files: readonly BrainFile[]): [string, BrainFile[]][] {
  const groups = new Map<string, BrainFile[]>()

  for (const file of files) {
    const folder = file.path.includes('/') ? file.path.split('/')[0] : ''
    groups.set(folder, [...(groups.get(folder) ?? []), file])
  }

  return [...groups].sort(([a], [b]) => a.localeCompare(b))
}
