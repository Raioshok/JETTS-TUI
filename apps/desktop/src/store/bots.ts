import { atom } from 'nanostores'

/** A Jetts Bot as `bots.list` returns it (agent/bots.py owns the truth). */
export interface JettsBot {
  id: string
  model?: null | string
  name: string
  provider?: null | string
  role: string
  /** The bot's ongoing conversation; absent until its first chat. */
  session_id?: null | string
  /** Live state of the bot's thread: waiting on an approval, mid-task, or free. */
  status?: JettsBotStatus
  /** A teach-by-showing lesson is recording (or waiting for Stop & learn). */
  watching?: boolean
  /** Only these tools (enforced at dispatch); absent = every tool. */
  tools?: null | string[]
  /** Tools that always need the user's OK in this Bot's chats. */
  ask_before?: null | string[]
  /** Spend of the Bot's thread (USD) — all time and over the last 7 days. */
  usage?: { cost_usd: number; cost_usd_week: number; tokens: number }
  /** Site ids and website hosts it works in (`SITES` in agent/bot_accounts.py). */
  accounts?: null | string[]
}

export interface BotSite {
  id: string
  name: string
  url: string
}

/** The host of a typed address, or '' while it isn't one yet. */
export function websiteHost(address: string): string {
  try {
    const host = new URL(address.includes('//') ? address.trim() : `https://${address.trim()}`).hostname

    return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host) && /[a-z]{2,}$/.test(host) ? host.replace(/^www\./, '') : ''
  } catch {
    return ''
  }
}

const SOCIAL_SITES = new Set([
  'bluesky',
  'devto',
  'facebook',
  'instagram',
  'linkedin',
  'mastodon',
  'pinterest',
  'reddit',
  'threads',
  'tiktok',
  'twitch',
  'x'
])

const VIDEO_JOBS = ['videoComments', 'videoReview', 'videoFeed'] as const
const SOCIAL_JOBS = ['mentions', 'weekPosts'] as const
const WEB_JOBS = ['paidPlans', 'missed'] as const

/** The ready-made tasks that make sense for these accounts. */
export function botJobIds(accounts: readonly string[]) {
  return [
    ...(accounts.includes('youtube') ? VIDEO_JOBS : []),
    ...(accounts.some(id => SOCIAL_SITES.has(id)) ? SOCIAL_JOBS : []),
    ...(accounts.some(id => id !== 'youtube' && !SOCIAL_SITES.has(id)) ? WEB_JOBS : [])
  ]
}

/** Accounts a template starts with; the rest start with none. */
export const BOT_TEMPLATE_ACCOUNTS: Record<string, string[]> = {
  social: ['instagram', 'x', 'bluesky'],
  subscriptions: ['youtube', 'patreon', 'spotify', 'netflix'],
  youtube: ['youtube']
}

/** "$1.20", or "<$0.01" for spend too small to round to a cent. */
export function formatBotCost(usd: number): string {
  return usd > 0 && usd < 0.005 ? '<$0.01' : `$${usd.toFixed(2)}`
}

export const JETTS_BOT_STATUSES = ['idle', 'working', 'needs_you'] as const

export type JettsBotStatus = (typeof JETTS_BOT_STATUSES)[number]

/** Bots whose status just moved to a state the user should hear about. */
export function botsNeedingNotice(
  previous: ReadonlyMap<string, JettsBotStatus>,
  bots: readonly JettsBot[]
): { bot: JettsBot; status: 'idle' | 'needs_you' }[] {
  return bots.flatMap<{ bot: JettsBot; status: 'idle' | 'needs_you' }>(bot => {
    const was = previous.get(bot.id)
    const now = bot.status ?? 'idle'

    if (now === 'needs_you' && was !== 'needs_you') {
      return [{ bot, status: 'needs_you' }]
    }

    return now === 'idle' && (was === 'working' || was === 'needs_you') ? [{ bot, status: 'idle' }] : []
  })
}

/** One-shot: the next new chat is created as this bot's thread (see session.create `bot`). */
export const $newChatBot = atom<null | Pick<JettsBot, 'id' | 'name'>>(null)

/** The Jetts Bot the foreground chat is with ('' for an ordinary chat), from session.info. */
export const $currentBotName = atom('')

/** What a Bot may do with one capability. `custom` is a hand-made mix of its
 *  tools, shown as is and left alone until the user picks something else. */
export type BotAccess = 'allow' | 'ask' | 'custom' | 'off'

export interface BotLimits {
  ask_before: string[]
  /** null = every tool. */
  tools: null | string[]
}

export function botAccess({ ask_before, tools }: BotLimits, toolset: readonly string[]): BotAccess {
  const allowed = toolset.filter(tool => !tools || tools.includes(tool)).length
  const asked = toolset.filter(tool => ask_before.includes(tool)).length

  if (allowed === 0) {
    return 'off'
  }

  if (allowed < toolset.length || (asked > 0 && asked < toolset.length)) {
    return 'custom'
  }

  return asked > 0 ? 'ask' : 'allow'
}

export function withBotAccess(
  limits: BotLimits,
  toolset: readonly string[],
  access: Exclude<BotAccess, 'custom'>,
  everyTool: readonly string[]
): BotLimits {
  const others = (list: readonly string[]) => list.filter(tool => !toolset.includes(tool))
  const kept = others(limits.tools ?? everyTool)
  const tools = access === 'off' ? kept : [...kept, ...toolset]
  const unlimited = everyTool.every(tool => tools.includes(tool))

  return {
    ask_before: access === 'ask' ? [...others(limits.ask_before), ...toolset] : others(limits.ask_before),
    // An empty list means "every tool" to the backend, so "nothing" is spelled
    // with the one tool a Bot always keeps.
    tools: access !== 'off' && (!limits.tools || unlimited) ? null : tools.length > 0 ? tools : ['memory']
  }
}
