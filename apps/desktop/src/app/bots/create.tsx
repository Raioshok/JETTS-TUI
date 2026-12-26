import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { useI18n } from '@/i18n'
import { BOT_TEMPLATE_ACCOUNTS, type JettsBot } from '@/store/bots'
import { notifyError } from '@/store/notifications'

import { useGatewayRequest } from '../gateway/hooks/use-gateway-request'

import { AccountPicker } from './account-picker'
import { type BotModelChoice, BotModelField } from './model-field'

interface CreateBotDialogProps {
  onClose: () => void
  onCreated: (bot: JettsBot) => void
  profile: string
  /** Key into `botDesk.templates`; '' starts blank. */
  templateId: string
}

export function CreateBotDialog({ onClose, onCreated, profile, templateId }: CreateBotDialogProps) {
  const { t } = useI18n()
  const b = t.bots
  const templates: Record<string, { name: string; role: string }> = t.botDesk.templates
  const { requestGateway } = useGatewayRequest()
  const [name, setName] = useState(templates[templateId]?.name ?? '')
  const [role, setRole] = useState(templates[templateId]?.role ?? '')
  const [accounts, setAccounts] = useState(BOT_TEMPLATE_ACCOUNTS[templateId] ?? [])
  const [model, setModel] = useState<BotModelChoice>({ model: '', provider: '' })

  const create = useMutation({
    mutationFn: () => requestGateway<{ bot: JettsBot }>('bots.create', { profile, name, role, accounts, ...model }),
    onError: error => notifyError(error, b.createFailed),
    onSuccess: ({ bot }) => {
      onCreated(bot)
      onClose()
    }
  })

  return (
    <Dialog onOpenChange={open => !open && onClose()} open>
      <DialogContent className="max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{b.newBot}</DialogTitle>
          <DialogDescription>{b.createHint}</DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={event => {
            event.preventDefault()
            create.mutate()
          }}
        >
          <div className="flex flex-wrap gap-1.5">
            {Object.entries(templates).map(([id, template]) => (
              <Button
                key={id}
                onClick={() => {
                  setName(template.name)
                  setRole(template.role)
                  setAccounts(BOT_TEMPLATE_ACCOUNTS[id] ?? [])
                }}
                size="xs"
                type="button"
                variant="outline"
              >
                {template.name}
              </Button>
            ))}
          </div>
          <Field label={b.nameLabel}>
            <Input
              autoFocus
              onChange={event => setName(event.target.value)}
              placeholder={b.namePlaceholder}
              value={name}
            />
          </Field>
          <Field label={b.roleLabel}>
            <Textarea
              onChange={event => setRole(event.target.value)}
              placeholder={b.rolePlaceholder}
              rows={5}
              value={role}
            />
          </Field>
          <section className="grid gap-2">
            <h3 className="text-sm font-medium">{t.botDesk.accounts.pick}</h3>
            <AccountPicker onChange={setAccounts} value={accounts} />
          </section>
          <BotModelField onChange={setModel} value={model} />
          <DialogFooter>
            <Button disabled={!name.trim() || !role.trim() || create.isPending} type="submit">
              {b.create}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
