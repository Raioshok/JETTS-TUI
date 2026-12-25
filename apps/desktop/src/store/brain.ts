import { atom } from 'nanostores'

/** Unsaved text of a note, with the version it was started from. Kept here so
 *  switching notes or leaving the page never loses an edit. */
export interface BrainDraft {
  baseHash: string
  content: string
}

export const $brainNotePath = atom<null | string>(null)
export const $brainDrafts = atom<Record<string, BrainDraft>>({})

export function setBrainDraft(path: string, draft: BrainDraft | null): void {
  const { [path]: _old, ...rest } = $brainDrafts.get()
  $brainDrafts.set(draft ? { ...rest, [path]: draft } : rest)
}
