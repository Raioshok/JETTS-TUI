import { useStore } from '@nanostores/react'

import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { $confirmRequest } from '@/store/confirm'

/** Mounted once at the shell root: renders whatever `askConfirm()` asks. */
export function ConfirmHost() {
  const request = useStore($confirmRequest)

  return (
    <ConfirmDialog
      confirmLabel={request?.confirmLabel}
      description={request?.description}
      destructive
      dismissOnConfirm
      onClose={() => $confirmRequest.set(null)}
      onConfirm={() => request?.onConfirm()}
      open={request !== null}
      title={request?.title ?? ''}
    />
  )
}
