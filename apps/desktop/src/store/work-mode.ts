import { atom } from 'nanostores'

import { sessionTileDelegate } from './session-states'

/** What a chat may do without asking. Menu order. */
export const WORK_MODES = ['ask', 'accept-edits', 'plan', 'auto', 'bypass'] as const

export type WorkMode = (typeof WORK_MODES)[number]

/** Picked before the chat exists; applied when its first message creates it. */
export const $draftWorkMode = atom<null | WorkMode>(null)

export const asWorkMode = (value: unknown): null | WorkMode => WORK_MODES.find(mode => mode === value) ?? null

/** Switch one chat's mode. Returns true when a running turn keeps its old mode until it ends. */
export async function setSessionWorkMode(
  requestGateway: (method: string, params?: Record<string, unknown>) => Promise<unknown>,
  sessionId: string,
  mode: WorkMode
): Promise<boolean> {
  const result = (await requestGateway('config.set', { key: 'work_mode', session_id: sessionId, value: mode })) as {
    deferred?: boolean
    value?: string
  }

  const workMode = asWorkMode(result?.value)
  sessionTileDelegate()?.updateSession(sessionId, state => ({ ...state, workMode }))

  return result?.deferred === true
}
