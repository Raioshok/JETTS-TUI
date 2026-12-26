import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useI18n } from '@/i18n'
import { type BotSite, websiteHost } from '@/store/bots'

import { useGatewayRequest } from '../gateway/hooks/use-gateway-request'

import { SiteIcon } from './site-icon'

interface AccountPickerProps {
  disabled?: boolean
  /** Site ids and website hosts already picked. */
  onChange: (accounts: string[]) => void
  value: readonly string[]
}

/** Toggle the well-known sites, or add any other website by address. */
export function AccountPicker({ disabled, onChange, value }: AccountPickerProps) {
  const { t } = useI18n()
  const a = t.botDesk.accounts
  const { requestGateway } = useGatewayRequest()
  const [address, setAddress] = useState('')
  const host = websiteHost(address)

  const sites = useQuery({
    queryKey: ['bot-sites'],
    queryFn: () => requestGateway<{ sites: BotSite[] }>('bots.sites', {}),
    staleTime: Infinity
  })

  const known = sites.data?.sites ?? []
  const others = value.filter(id => sites.data && !known.some(site => site.id === id))
  const all: BotSite[] = [...known, ...others.map(id => ({ id, name: id, url: `https://${id}` }))]

  const addAddress = () => {
    if (host && !disabled) {
      onChange([...new Set([...value, host])])
      setAddress('')
    }
  }

  return (
    <div className="grid gap-2">
      <div aria-label={a.pick} className="flex flex-wrap gap-1.5" role="group">
        {all.map(site => {
          const picked = value.includes(site.id)

          return (
            <Button
              aria-pressed={picked}
              disabled={disabled}
              key={site.id}
              onClick={() => onChange(picked ? value.filter(id => id !== site.id) : [...value, site.id])}
              size="sm"
              type="button"
              variant={picked ? 'secondary' : 'outline'}
            >
              <SiteIcon name={site.name} url={site.url} />
              {site.name}
            </Button>
          )
        })}
      </div>
      <div className="flex max-w-sm items-center gap-2">
        <Input
          aria-label={a.website}
          disabled={disabled}
          onChange={event => setAddress(event.target.value)}
          onKeyDown={event => {
            // Inside the create form, Enter would submit the Bot instead.
            if (event.key === 'Enter') {
              event.preventDefault()
              addAddress()
            }
          }}
          placeholder={a.websitePlaceholder}
          value={address}
        />
        <Button disabled={!host || disabled} onClick={addAddress} size="sm" type="button" variant="outline">
          {a.addSite}
        </Button>
      </div>
    </div>
  )
}
