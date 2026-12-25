import type { JettsTUIConfigRecord } from '@/types/jettstui'

const isPlain = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function changed(before: Record<string, unknown>, after: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(after).flatMap(([key, value]) => {
      const old = before[key]

      if (isPlain(value) && isPlain(old)) {
        const inner = changed(old, value)

        return Object.keys(inner).length > 0 ? [[key, inner]] : []
      }

      return JSON.stringify(value) === JSON.stringify(old) ? [] : [[key, value]]
    })
  )
}

/** Only what was edited, for `PUT /api/config` (it deep-merges). Sending the
 *  whole record would undo changes the agent, the CLI or another page made to
 *  other settings since this one was loaded. */
export function configChanges(before: JettsTUIConfigRecord, after: JettsTUIConfigRecord): JettsTUIConfigRecord {
  const changes = changed(before, after) as JettsTUIConfigRecord

  // The backend folds these two into one `model` entry, so they travel together.
  if ('model' in changes || 'model_context_length' in changes) {
    for (const key of ['model', 'model_context_length'] as const) {
      if (key in after) {
        ;(changes as Record<string, unknown>)[key] = (after as Record<string, unknown>)[key]
      }
    }
  }

  return changes
}
