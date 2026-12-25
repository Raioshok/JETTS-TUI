import { Button, cn, Input, SearchField, type Vec3 } from '@jetts-tui/plugin-sdk'
import { useEffect, useId, useRef, useState } from 'react'

import { fromHex, type ObjectEdit, type SceneObject, toHex, useStrings } from './api'

const ACTIONS = ['duplicate', 'ground', 'smooth', 'flat', 'bevel', 'subdivide', 'simplify', 'delete'] as const

const SLIDERS = [
  ['roughness', 1],
  ['metallic', 1],
  ['alpha', 1],
  ['emission', 20]
] as const

const SEARCH_FROM = 12

interface ObjectsPanelProps {
  busy: boolean
  edits: ObjectEdit[]
  objects: SceneObject[]
  onAction: (edit: ObjectEdit) => void
  onChange: (edit: ObjectEdit) => void
  onSelect: (object: null | string) => void
  selected: null | string
}

export function ObjectsPanel({ busy, edits, objects, onAction, onChange, onSelect, selected }: ObjectsPanelProps) {
  const t = useStrings()
  const [search, setSearch] = useState('')
  const row = useRef<HTMLButtonElement>(null)
  const object = objects.find(item => item.name === selected)
  const shown = objects.filter(item => item.name.toLowerCase().includes(search.toLowerCase()))

  // Picked in the viewport: bring its row into view.
  useEffect(() => row.current?.scrollIntoView({ block: 'nearest' }), [selected])

  return (
    <div className="grid gap-5">
      <div className="grid gap-2">
        {objects.length >= SEARCH_FROM && (
          <SearchField aria-label={t('searchObjects')} onChange={setSearch} placeholder={t('searchObjects')} value={search} />
        )}
        <ul className="max-h-64 overflow-y-auto">
          {shown.map(item => (
            <li key={item.name}>
              <button
                aria-pressed={item.name === selected}
                className={cn(
                  'flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-sm hover:bg-(--ui-row-hover-background) focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  item.name === selected && 'bg-(--ui-row-active-background)'
                )}
                onClick={() => onSelect(item.name === selected ? null : item.name)}
                ref={item.name === selected ? row : undefined}
                type="button"
              >
                <span
                  aria-hidden="true"
                  className="size-3 shrink-0 rounded-full border border-(--ui-stroke-secondary)"
                  style={{ backgroundColor: item.material ? toHex(item.material.color) : undefined }}
                />
                <span className="min-w-0 flex-1 truncate">{item.name}</span>
                {edits.some(edit => edit.object === item.name) && (
                  <span className="text-xs text-(--ui-text-tertiary)">{t('edited')}</span>
                )}
              </button>
            </li>
          ))}
        </ul>
      </div>
      {object ? (
        <Inspector
          busy={busy}
          edit={edits.find(item => item.object === object.name)}
          key={object.name}
          object={object}
          onAction={onAction}
          onChange={onChange}
        />
      ) : (
        <p className="text-sm text-(--ui-text-tertiary)">{t('pickObject')}</p>
      )}
    </div>
  )
}

interface InspectorProps {
  busy: boolean
  edit?: ObjectEdit
  object: SceneObject
  onAction: (edit: ObjectEdit) => void
  onChange: (edit: ObjectEdit) => void
}

function Inspector({ busy, edit, object, onAction, onChange }: InspectorProps) {
  const t = useStrings()
  const id = useId()
  const loaded = object.material ?? { alpha: 1, color: [0.8, 0.8, 0.8] as Vec3, emission: 0, metallic: 0, roughness: 0.5 }
  const material = { ...loaded, ...edit?.material }

  return (
    <div className="grid gap-5 border-t border-(--ui-stroke-tertiary) pt-4">
      <fieldset className="grid gap-2.5" disabled={busy}>
        <legend className="mb-2 text-sm font-medium">{t('material')}</legend>
        <div className="flex items-center justify-between text-xs">
          <label htmlFor={`${id}-color`}>{t('color')}</label>
          <input
            className="h-6 w-10 cursor-pointer rounded border border-(--ui-stroke-secondary) bg-transparent p-0"
            id={`${id}-color`}
            onChange={event => onChange({ material: { color: fromHex(event.target.value) }, object: object.name })}
            type="color"
            value={toHex(material.color)}
          />
        </div>
        {SLIDERS.map(([key, max]) => (
          <div className="grid grid-cols-[5.5rem_1fr_2.25rem] items-center gap-2 text-xs" key={key}>
            <label htmlFor={`${id}-${key}`}>{t(key)}</label>
            <input
              className="w-full accent-primary"
              id={`${id}-${key}`}
              max={max}
              min={0}
              onChange={event => onChange({ material: { [key]: Number(event.target.value) }, object: object.name })}
              step={max / 100}
              type="range"
              value={material[key]}
            />
            <span className="text-right tabular-nums text-(--ui-text-tertiary)">{material[key].toFixed(2)}</span>
          </div>
        ))}
      </fieldset>
      <fieldset className="grid gap-2" disabled={busy}>
        <legend className="mb-2 text-sm font-medium">{t('placement')}</legend>
        {(['location', 'rotation', 'scale'] as const).map(key => (
          <VectorField
            key={key}
            label={t(key)}
            onChange={value => onChange({ [key]: value, object: object.name })}
            value={edit?.[key] ?? object[key]}
          />
        ))}
      </fieldset>
      <div className="grid gap-2">
        <h3 className="text-sm font-medium">{t('actions')}</h3>
        <div className="flex flex-wrap gap-1.5">
          {ACTIONS.map(action => (
            <Button
              className={cn(action === 'delete' && 'text-destructive')}
              disabled={busy}
              key={action}
              onClick={() => onAction({ action, object: object.name })}
              size="xs"
              variant="outline"
            >
              {t(`action.${action}`)}
            </Button>
          ))}
        </div>
      </div>
    </div>
  )
}

function VectorField({ label, onChange, value }: { label: string; onChange: (value: Vec3) => void; value: Vec3 }) {
  return (
    <div className="grid grid-cols-[4rem_repeat(3,1fr)] items-center gap-1.5 text-xs">
      <span>{label}</span>
      {(['X', 'Y', 'Z'] as const).map((axis, index) => (
        <NumberInput
          key={axis}
          label={`${label} ${axis}`}
          onChange={next => onChange(value.map((old, i) => (i === index ? next : old)) as Vec3)}
          value={value[index]}
        />
      ))}
    </div>
  )
}

/** Commits on Enter or blur: "-" and "0." are not numbers yet while typing. */
function NumberInput({ label, onChange, value }: { label: string; onChange: (value: number) => void; value: number }) {
  const [text, setText] = useState<null | string>(null)

  return (
    <Input
      aria-label={label}
      className="h-7 px-1.5 text-xs tabular-nums"
      inputMode="decimal"
      onBlur={() => {
        const next = Number((text ?? '').replace(',', '.'))

        if (text?.trim() && Number.isFinite(next) && next !== value) {
          onChange(next)
        }

        setText(null)
      }}
      onChange={event => setText(event.target.value)}
      onKeyDown={event => event.key === 'Enter' && event.currentTarget.blur()}
      value={text ?? String(Number(value.toFixed(3)))}
    />
  )
}
