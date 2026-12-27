const LABELS = {
  'accept-edits': 'accept edits',
  ask: 'ask (before edits, scripts and risky commands)',
  auto: 'auto (a safety check reviews risky commands)',
  bypass: 'bypass (never asks)',
  default: 'default',
  plan: 'plan (read-only)'
}

export type WorkMode = keyof typeof LABELS

export const WORK_MODE_USAGE = 'ask|accept-edits|plan|auto|bypass|default'

export const isWorkMode = (value: string): value is WorkMode => Object.hasOwn(LABELS, value)

export const workModeNotice = (mode: string, deferred = false): string => {
  const label = isWorkMode(mode) ? LABELS[mode] : mode

  return `mode → ${label}${deferred ? ' (applies next turn)' : ''}`
}
