export interface DiffRow {
  kind: 'add' | 'context' | 'del' | 'meta'
  /** Line number in the new file (the old one for a removed line). */
  line?: number
  text: string
}

const HUNK_RE = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/

/**
 * Unified diff lines with their line numbers. The hunk header's counts decide
 * what is inside a hunk, so a removed `-- comment` is not mistaken for a file
 * header. Without a numbered header the signs alone colour the lines.
 */
export function diffRows(lines: readonly string[]): DiffRow[] {
  let oldLine = 0
  let newLine = 0
  let oldLeft = 0
  let newLeft = 0
  const numbered = lines.some(line => HUNK_RE.test(line))

  let hunks = 0

  return lines.flatMap((text): DiffRow[] => {
    const hunk = oldLeft + newLeft > 0 ? null : text.match(HUNK_RE)

    if (hunk) {
      oldLine = Number(hunk[1])
      oldLeft = Number(hunk[2] ?? 1)
      newLine = Number(hunk[3])
      newLeft = Number(hunk[4] ?? 1)

      // The line numbers already say where; only mark the jump between hunks.
      return hunks++ ? [{ kind: 'meta', text: '…' }] : []
    }

    if (numbered && oldLeft + newLeft <= 0) {
      return [{ kind: 'meta', text }]
    }

    if (text.startsWith('+')) {
      newLeft--

      return [{ kind: 'add', text, ...(numbered && { line: newLine++ }) }]
    }

    if (text.startsWith('-')) {
      oldLeft--

      return [{ kind: 'del', text, ...(numbered && { line: oldLine++ }) }]
    }

    // A context line starts with a space, or is blank when a model trimmed it.
    // Anything else is a note, such as `… omitted 40 diff line(s)`.
    if (text && !text.startsWith(' ')) {
      return [{ kind: 'meta', text }]
    }

    oldLeft--
    newLeft--
    oldLine++

    return [{ kind: 'context', text, ...(numbered && { line: newLine++ }) }]
  })
}
