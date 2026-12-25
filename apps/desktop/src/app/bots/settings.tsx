import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { useI18n } from '@/i18n'
import { getToolsets } from '@/jettstui'
import { errorText } from '@/lib/error-text'
import { type BotAccess, botAccess, type BotLimits, type JettsBot, withBotAccess } from '@/store/bots'
import { notify, notifyError } from '@/store/notifications'

import { useGatewayRequest } from '../gateway/hooks/use-gateway-request'

import { BotModelField } from './model-field'

// A Bot always keeps these (`_ALWAYS_ALLOWED` in agent/bots.py), so offering
// to turn them off would be a switch that does nothing.
const ALWAYS_ON = new Set(['clarify', 'memory', 'todo'])
const ACCESS = ['allow', 'ask', 'off'] as const

interface BotSettingsProps {
  bot: JettsBot
  onChanged: () => void
  onRemove: () => void
  profile: string
}

export function BotSettings({ bot, onChanged, onRemove, profile }: BotSettingsProps) {
  const { t } = useI18n()
  const b = t.bots
  const d = t.botDesk
  const { requestGateway } = useGatewayRequest()
  const [name, setName] = useState(bot.name)
  const [role, setRole] = useState(bot.role)
  const [model, setModel] = useState({ model: bot.model ?? '', provider: bot.provider ?? '' })
  const [limits, setLimits] = useState<BotLimits>({ ask_before: bot.ask_before ?? [], tools: bot.tools ?? null })
  const toolsets = useQuery({ queryKey: ['bot-toolsets', profile], queryFn: getToolsets, staleTime: 0 })
  const every = [...new Set((toolsets.data ?? []).flatMap(set => set.tools))]

  const shown = (toolsets.data ?? []).filter(
    set =>
      set.tools.length > 0 &&
      !set.tools.every(tool => ALWAYS_ON.has(tool)) &&
      (set.enabled || botAccess(limits, set.tools) === 'ask')
  )

  const save = useMutation({
    mutationFn: () =>
      requestGateway('bots.update', { profile, id: bot.id, name, role, ...model, ...limits, tools: limits.tools ?? [] }),
    onError: error => notifyError(error, b.saveFailed),
    onSuccess: () => {
      notify({ kind: 'success', message: d.saved })
      onChanged()
    }
  })

  return (
    <form
      className="grid max-w-2xl gap-5"
      onSubmit={event => {
        event.preventDefault()
        save.mutate()
      }}
    >
      <Field label={b.nameLabel}>
        <Input onChange={event => setName(event.target.value)} value={name} />
      </Field>
      <Field label={b.roleLabel}>
        <Textarea onChange={event => setRole(event.target.value)} rows={4} value={role} />
      </Field>
      <BotModelField onChange={setModel} value={model} />

      <section className="grid gap-2">
        <h3 className="text-sm font-medium">{d.permissions}</h3>
        <p className="text-xs leading-5 text-(--ui-text-tertiary)">{d.permissionsHint}</p>
        {toolsets.error && <p className="text-xs text-destructive">{errorText(toolsets.error)}</p>}
        <ul className="grid divide-y divide-(--ui-stroke-tertiary)">
          {shown.map(set => {
            const access = botAccess(limits, set.tools)

            return (
              <li className="flex items-center justify-between gap-4 py-2" key={set.name}>
                <span className="grid min-w-0">
                  <span className="truncate text-sm">{set.label.replace(/^[^\p{L}\p{N}]+/u, '')}</span>
                  <span className="truncate text-xs text-(--ui-text-tertiary)">{set.description}</span>
                </span>
                <Select
                  onValueChange={value =>
                    value !== 'custom' &&
                    setLimits(withBotAccess(limits, set.tools, value as Exclude<BotAccess, 'custom'>, every))
                  }
                  value={access}
                >
                  <SelectTrigger aria-label={set.label} className="w-36 shrink-0">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ACCESS.map(id => (
                      <SelectItem key={id} value={id}>
                        {d.access[id]}
                      </SelectItem>
                    ))}
                    {access === 'custom' && <SelectItem value="custom">{d.access.custom}</SelectItem>}
                  </SelectContent>
                </Select>
              </li>
            )
          })}
        </ul>
        {limits.tools && <p className="text-xs leading-5 text-(--ui-text-tertiary)">{d.offHint}</p>}
      </section>

      <div className="flex items-center justify-between gap-2">
        <Button disabled={!name.trim() || !role.trim() || save.isPending} size="sm" type="submit">
          {b.save}
        </Button>
        <Button className="text-destructive" onClick={onRemove} size="sm" type="button" variant="ghost">
          {b.remove}
        </Button>
      </div>
    </form>
  )
}
