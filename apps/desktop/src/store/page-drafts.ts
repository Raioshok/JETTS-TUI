import { atom } from 'nanostores'

/** Text typed on a page but not sent yet. In memory, so switching tabs or a
 *  failed start doesn't lose it. */
export const $orchestratorTaskDraft = atom('')
export const $specFeatureDraft = atom('')
