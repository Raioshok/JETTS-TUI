import { Button, Codicon, host, Switch, Tip } from '@jetts-tui/plugin-sdk'
import { useRef, useState } from 'react'

import { type PromptBody, useBlender, useStrings } from './api'

const MAX_IMAGE_BYTES = 8 * 1024 * 1024

interface PromptBoxProps {
  busy?: boolean
  disabled?: boolean
  label: string
  onSend: (body: PromptBody, sent: () => void) => void
  onText: (text: string) => void
  placeholder: string
  rows?: number
  text: string
}

/** Say what to make or change, optionally with a reference picture. */
export function PromptBox({ busy, disabled, label, onSend, onText, placeholder, rows = 2, text }: PromptBoxProps) {
  const { storage } = useBlender()
  const t = useStrings()
  const picker = useRef<HTMLInputElement>(null)
  const [image, setImage] = useState('')
  const [improve, setImprove] = useState(() => storage.get('improve', true))
  const blocked = Boolean(busy || disabled || !text.trim())

  const attach = (file?: File) => {
    if (!file) {
      return
    }

    if (file.size > MAX_IMAGE_BYTES) {
      host.notify({ kind: 'warning', message: t('imageTooLarge') })

      return
    }

    const reader = new FileReader()
    reader.onload = () => setImage(String(reader.result))
    reader.readAsDataURL(file)
  }

  const send = () => {
    if (!blocked) {
      onSend({ image: image || undefined, improve, text: text.trim() }, () => {
        onText('')
        setImage('')
      })
    }
  }

  return (
    <form
      className="grid gap-2 rounded-xl border border-(--ui-stroke-secondary) bg-(--ui-bg-elevated) p-3 focus-within:border-(--ui-stroke-primary)"
      onSubmit={event => {
        event.preventDefault()
        send()
      }}
    >
      {/* Plain on purpose: the box around it carries the border and focus. */}
      <textarea
        aria-label={label}
        className="field-sizing-content max-h-40 resize-none bg-transparent text-sm leading-5 outline-none placeholder:text-(--ui-text-tertiary)"
        onChange={event => onText(event.target.value)}
        onKeyDown={event => {
          if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault()
            send()
          }
        }}
        onPaste={event => {
          const file = [...event.clipboardData.files].find(item => item.type.startsWith('image/'))

          if (file) {
            event.preventDefault()
            attach(file)
          }
        }}
        placeholder={placeholder}
        rows={rows}
        style={{ minHeight: `${rows * 1.25}rem` }}
        value={text}
      />
      <div className="flex flex-wrap items-center gap-2">
        <input
          accept="image/png,image/jpeg,image/webp,image/gif"
          hidden
          onChange={event => {
            attach(event.target.files?.[0])
            event.target.value = ''
          }}
          ref={picker}
          type="file"
        />
        {image ? (
          <span className="flex items-center gap-1">
            <img alt={t('reference')} className="size-8 rounded-md object-cover" src={image} />
            <Button aria-label={t('removeReference')} onClick={() => setImage('')} size="icon-sm" type="button" variant="ghost">
              <Codicon name="close" size="0.8rem" />
            </Button>
          </span>
        ) : (
          <Button onClick={() => picker.current?.click()} size="sm" type="button" variant="ghost">
            <Codicon name="file-media" size="0.875rem" />
            {t('reference')}
          </Button>
        )}
        <Tip label={t('improveHint')}>
          <label className="flex cursor-pointer items-center gap-2 text-xs text-(--ui-text-secondary)">
            <Switch
              checked={improve}
              onCheckedChange={next => {
                setImprove(next)
                storage.set('improve', next)
              }}
            />
            {t('improve')}
          </label>
        </Tip>
        <Button className="ml-auto" disabled={blocked} size="sm" type="submit">
          {label}
        </Button>
      </div>
    </form>
  )
}
