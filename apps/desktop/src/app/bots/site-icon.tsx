import { resolveBrandIcon } from '@/lib/brand-icon'

/** A site's own mark, or its initial when the brand has none we may use. */
export function SiteIcon({ name, url }: { name: string; url: string }) {
  const Brand = resolveBrandIcon(new URL(url).hostname)

  return Brand ? (
    <Brand aria-hidden="true" className="size-4 shrink-0 text-(--ui-text-secondary)" title="" />
  ) : (
    <span
      aria-hidden="true"
      className="grid size-4 shrink-0 place-items-center rounded-[4px] bg-(--ui-bg-tertiary) text-[0.625rem] font-semibold uppercase leading-none text-(--ui-text-secondary)"
    >
      {name.charAt(0)}
    </span>
  )
}
