import { useStore } from '@nanostores/react'

import { useSessionView } from '@/app/chat/session-view'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Tip } from '@/components/ui/tooltip'
import { useI18n } from '@/i18n'
import { ChevronDown, Zap, ZapFilled } from '@/lib/icons'
import { useStoreSelector } from '@/lib/use-session-slice'
import { cn } from '@/lib/utils'
import { $approvalModes, type ApprovalMode } from '@/store/approval-mode'
import { $gateway } from '@/store/gateway'
import { notify, notifyError } from '@/store/notifications'
import { $activeGatewayProfile } from '@/store/profile'
import { $yoloActive, setYoloActive } from '@/store/session'
import { $sessionStates } from '@/store/session-states'
import { $draftWorkMode, setSessionWorkMode, WORK_MODES, type WorkMode } from '@/store/work-mode'

// What a chat with nothing picked does under each saved approval setting.
const MODE_FOR_SETTING: Record<ApprovalMode, WorkMode> = { manual: 'accept-edits', off: 'bypass', smart: 'auto' }

/** What this chat may do without asking. Follows its own pane's session, or the draft. */
export function ModePill({ compact = false, disabled }: { compact?: boolean; disabled: boolean }) {
  const copy = useI18n().t.shell.workMode
  const gateway = useStore($gateway)
  const sessionId = useStore(useSessionView().$runtimeId)
  const sessionMode = useStoreSelector($sessionStates, states => (sessionId && states[sessionId]?.workMode) || null)
  const draftMode = useStore($draftWorkMode)
  const yolo = useStore($yoloActive)
  const profile = useStore($activeGatewayProfile)
  const setting = useStore($approvalModes)[profile.trim() || 'default'] ?? 'smart'
  const picked = sessionId ? sessionMode : (draftMode ?? (yolo ? 'bypass' : null))
  const mode = picked ?? MODE_FOR_SETTING[setting]
  const label = copy.modes[mode].label
  const title = copy.ariaLabel(label)

  const pick = async (next: WorkMode) => {
    if (!sessionId) {
      $draftWorkMode.set(next)
      setYoloActive(next === 'bypass')

      return
    }

    try {
      if (!gateway) {
        throw new Error(copy.failed)
      }

      const deferred = await setSessionWorkMode(
        (method, params) => gateway.request(method, params),
        sessionId,
        next
      )

      if (deferred) {
        notify({ kind: 'info', message: copy.nextTurn(copy.modes[next].label) })
      }
    } catch (error) {
      notifyError(error, copy.failed)
    }
  }

  return (
    <DropdownMenu>
      <Tip label={title} side="top">
        <DropdownMenuTrigger asChild>
          <Button
            aria-label={title}
            className={cn(
              'h-(--composer-control-size) shrink-0 gap-1 rounded-md text-xs font-normal',
              'text-(--ui-text-tertiary) hover:bg-(--chrome-action-hover) hover:text-foreground',
              compact ? 'w-(--composer-control-size) justify-center p-0' : 'max-w-40 px-2',
              mode === 'bypass' && 'text-destructive hover:text-destructive'
            )}
            disabled={disabled}
            type="button"
            variant="ghost"
          >
            {compact ? (
              mode === 'bypass' ? (
                <ZapFilled className="size-3.5 shrink-0" />
              ) : (
                <Zap className="size-3.5 shrink-0 opacity-70" />
              )
            ) : (
              <>
                <span className="truncate">{label}</span>
                <ChevronDown className="size-2.5 shrink-0 opacity-50" />
              </>
            )}
          </Button>
        </DropdownMenuTrigger>
      </Tip>
      <DropdownMenuContent align="end" className="w-72 p-1" side="top" sideOffset={8}>
        <DropdownMenuLabel>{copy.title}</DropdownMenuLabel>
        <DropdownMenuRadioGroup onValueChange={value => void pick(value as WorkMode)} value={mode}>
          {WORK_MODES.map(value => (
            <DropdownMenuRadioItem className="items-start gap-2" key={value} value={value}>
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="text-xs text-foreground">{copy.modes[value].label}</span>
                <span className="text-[0.6875rem] leading-snug text-(--ui-text-tertiary)">
                  {copy.modes[value].description}
                </span>
              </span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
