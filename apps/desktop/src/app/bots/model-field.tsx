import { useQuery } from '@tanstack/react-query'

import { Field, FieldHint } from '@/components/ui/field'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { useI18n } from '@/i18n'
import { requestModelOptions } from '@/lib/model-options'

export interface BotModelChoice {
  model: string
  provider: string
}

const SAME_AS_CHATS = 'default'

/** The model a Bot thinks with. Empty = whatever new chats use. */
export function BotModelField({
  onChange,
  value
}: {
  onChange: (choice: BotModelChoice) => void
  value: BotModelChoice
}) {
  const { t } = useI18n()
  const d = t.botDesk

  const options = useQuery({
    queryKey: ['model-options', 'global'],
    queryFn: () => requestModelOptions({})
  })

  const providers = (options.data?.providers ?? []).filter(
    provider => provider.authenticated !== false && (provider.models ?? []).length > 0
  )

  const current = value.model ? `${value.provider}:${value.model}` : SAME_AS_CHATS

  const known =
    current === SAME_AS_CHATS ||
    providers.some(provider => (provider.models ?? []).some(model => `${provider.slug}:${model}` === current))

  return (
    <Field label={d.model}>
      <Select
        onValueChange={next => {
          // The model half may itself contain ':' (ollama tags).
          const split = next.indexOf(':')
          onChange(split < 0 ? { model: '', provider: '' } : { model: next.slice(split + 1), provider: next.slice(0, split) })
        }}
        value={current}
      >
        <SelectTrigger aria-label={d.model} className="h-9 rounded-md">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={SAME_AS_CHATS}>{d.modelDefault}</SelectItem>
          {!known && <SelectItem value={current}>{value.model}</SelectItem>}
          {providers.map(provider => (
            <SelectGroup key={provider.slug}>
              <SelectLabel>{provider.name}</SelectLabel>
              {(provider.models ?? []).map(model => (
                <SelectItem key={`${provider.slug}:${model}`} value={`${provider.slug}:${model}`}>
                  {model}
                </SelectItem>
              ))}
            </SelectGroup>
          ))}
        </SelectContent>
      </Select>
      <FieldHint>{d.modelHint}</FieldHint>
    </Field>
  )
}
