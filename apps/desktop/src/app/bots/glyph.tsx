import { profileColor, profileColorSoft } from '@/lib/profile-color'
import type { JettsBot } from '@/store/bots'

/** A Bot's face: its initial on its own colour. */
export function BotGlyph({ bot }: { bot: Pick<JettsBot, 'id' | 'name'> }) {
  const color = profileColor(bot.id) ?? 'var(--ui-text-tertiary)'

  return (
    <span
      aria-hidden="true"
      className="grid size-4.5 shrink-0 place-items-center rounded-[5px] text-[0.625rem] font-semibold uppercase leading-none"
      style={{ backgroundColor: profileColorSoft(color, 18), color }}
    >
      {bot.name.trim().charAt(0)}
    </span>
  )
}
