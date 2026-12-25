import { Codecs, persistentAtom } from '@/lib/persisted'

/** Sidebar nav groups the user folded away. System starts folded: the account menu at the
 *  foot of the sidebar opens the same pages. */
export const $collapsedNavGroups = persistentAtom<string[]>(
  'jettstui.desktop.navGroupsCollapsed',
  ['system'],
  Codecs.stringArray
)

export function toggleNavGroup(id: string): void {
  const collapsed = $collapsedNavGroups.get()
  $collapsedNavGroups.set(collapsed.includes(id) ? collapsed.filter(other => other !== id) : [...collapsed, id])
}
