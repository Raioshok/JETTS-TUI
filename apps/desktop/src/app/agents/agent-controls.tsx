import { useState } from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useI18n } from '@/i18n'
import { $gateway } from '@/store/gateway'
import { notify, notifyError } from '@/store/notifications'

/** Stop or message one running agent. Stopping also stops the agents it started. */
export function AgentControls({ goal, id }: { goal: string; id: string }) {
  const { t } = useI18n()
  const a = t.agents
  const [writing, setWriting] = useState(false)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  // Stays set after a successful stop: the row goes away when the agent winds down.
  const [stopping, setStopping] = useState(false)

  const call = async (method: string, params: Record<string, string> = {}): Promise<boolean> => {
    try {
      const gateway = $gateway.get()

      if (!gateway) {
        throw new Error(t.prompts.gatewayDisconnected)
      }

      const { found } = await gateway.request<{ found: boolean }>(method, { subagent_id: id, ...params })

      if (!found) {
        notify({ kind: 'info', message: a.notRunning })
      }

      return found
    } catch (err) {
      notifyError(err, a.controlFailed)

      return false
    }
  }

  const stop = async () => {
    setStopping(true)

    if (!(await call('subagent.interrupt'))) {
      setStopping(false)
    }
  }

  const send = async () => {
    setBusy(true)

    if (await call('subagent.steer', { text: text.trim() })) {
      notify({ kind: 'success', message: a.messageSent })
      setText('')
      setWriting(false)
    }

    setBusy(false)
  }

  return (
    <div className="grid gap-2 pl-6">
      <div className="flex gap-1">
        <Button
          aria-expanded={writing}
          aria-label={`${a.message}: ${goal}`}
          disabled={stopping}
          onClick={() => setWriting(open => !open)}
          size="xs"
          variant="ghost"
        >
          {a.message}
        </Button>
        <Button
          aria-label={`${a.stop}: ${goal}`}
          disabled={stopping}
          onClick={() => void stop()}
          size="xs"
          variant="ghost"
        >
          {stopping ? a.stopping : a.stop}
        </Button>
      </div>
      {writing && !stopping && (
        <form
          className="flex gap-2"
          onSubmit={event => {
            event.preventDefault()
            void send()
          }}
        >
          <Input
            aria-label={a.messagePlaceholder}
            autoFocus
            className="flex-1"
            onChange={event => setText(event.target.value)}
            placeholder={a.messagePlaceholder}
            value={text}
          />
          <Button disabled={busy || !text.trim()} size="sm" type="submit">
            {t.common.send}
          </Button>
        </form>
      )}
    </div>
  )
}
