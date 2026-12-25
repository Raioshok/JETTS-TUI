import { translateNow } from '@/i18n'
import { askConfirm } from '@/store/confirm'
import { $previewTabs, closeRightRailTab } from '@/store/preview'
import { $dirtyPreviewUrls } from '@/store/preview-edit'

/** Close these preview tabs, asking first when one has unsaved edits. */
export function requestClosePreviewTabs(ids: readonly string[]): void {
  const dirtyUrls = $dirtyPreviewUrls.get()
  const dirty = $previewTabs.get().filter(tab => ids.includes(tab.id) && dirtyUrls[tab.target.url])
  const close = () => ids.forEach(id => closeRightRailTab(id as Parameters<typeof closeRightRailTab>[0]))

  if (dirty.length === 0) {
    close()

    return
  }

  askConfirm({
    confirmLabel: translateNow('confirmations.discard'),
    description: translateNow('confirmations.discardBody'),
    onConfirm: close,
    title: translateNow('confirmations.discardTitle', dirty.map(tab => tab.target.label).join(', '))
  })
}

export const requestClosePreviewTab = (id: string): void => requestClosePreviewTabs([id])
