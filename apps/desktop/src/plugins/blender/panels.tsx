import {
  Button,
  cn,
  Codicon,
  Field,
  host,
  Loader,
  relativeTime,
  SegmentedControl,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
  Textarea,
  Tip,
  useQuery
} from '@jetts-tui/plugin-sdk'
import { useState } from 'react'

import { download, type Render, useAsset, useBlender, useStrings, type Version } from './api'

interface VersionsPanelProps {
  busy: boolean
  current: number
  onRestore: (n: number) => void
  project: string
  versions: Version[]
}

export function VersionsPanel({ busy, current, onRestore, project, versions }: VersionsPanelProps) {
  const t = useStrings()

  return (
    <ol className="grid gap-1">
      {[...versions].reverse().map(version => (
        <li key={version.n}>
          <button
            aria-current={version.n === current}
            className={cn(
              'grid w-full grid-cols-[4.5rem_1fr] gap-3 rounded-lg p-1.5 text-left hover:bg-(--ui-row-hover-background) focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60',
              version.n === current && 'bg-(--ui-row-active-background)'
            )}
            disabled={busy}
            onClick={() => version.n !== current && onRestore(version.n)}
            type="button"
          >
            <Thumb file={`${project}~v${version.n}.png`} />
            <span className="grid min-w-0 content-start gap-0.5">
              <span className="line-clamp-2 text-sm">
                {version.kind === 'edit'
                  ? t('edits', version.objects?.join(', ') ?? '')
                  : version.prompt || t(`kinds.${version.kind}`)}
              </span>
              {version.said && <span className="line-clamp-3 text-xs text-(--ui-text-secondary)">{version.said}</span>}
              <span className="text-xs text-(--ui-text-tertiary)">
                {t('version', version.n)}, {relativeTime(version.created * 1000)}
              </span>
            </span>
          </button>
        </li>
      ))}
    </ol>
  )
}

function Thumb({ file }: { file: string }) {
  const url = useAsset(file)

  return (
    <span className="aspect-[4/3] overflow-hidden rounded-md bg-(--ui-bg-tertiary)">
      {url && <img alt="" className="size-full object-cover" loading="lazy" src={url} />}
    </span>
  )
}

const SHAPES = { landscape: [1920, 1080], photo: [1600, 1200], square: [1440, 1440], portrait: [1080, 1920] } as const
const LIGHTS = ['studio', 'soft', 'sunset', 'night'] as const
const TURN_FRAMES = 120

interface RenderPanelProps {
  busy: boolean
  getCamera: () => unknown
  onDelete: (file: string) => void
  onRender: (body: Record<string, unknown>) => void
  renders: Render[]
}

export function RenderPanel({ busy, getCamera, onDelete, onRender, renders }: RenderPanelProps) {
  const t = useStrings()
  const [kind, setKind] = useState<'still' | 'turn'>('still')
  const [quality, setQuality] = useState<'draft' | 'final'>('draft')
  const [shape, setShape] = useState<keyof typeof SHAPES>('photo')
  const [lighting, setLighting] = useState<(typeof LIGHTS)[number]>('studio')
  const [transparent, setTransparent] = useState(false)
  const video = kind === 'turn'

  const render = () => {
    const [width, height] = SHAPES[shape]
    // A turntable is 120 pictures; half size keeps it in minutes.
    const size = video ? 0.5 : 1

    onRender({
      camera: getCamera(),
      final: quality === 'final',
      frames: video ? TURN_FRAMES : 0,
      height: height * size,
      lighting,
      samples: quality === 'draft' ? 32 : video ? 48 : 192,
      transparent: transparent && !video,
      width: width * size
    })
  }

  return (
    <div className="grid gap-5">
      <div className="grid gap-4">
        <SegmentedControl
          onChange={setKind}
          options={[
            { id: 'still', label: t('still') },
            { id: 'turn', label: t('turntable') }
          ]}
          value={kind}
        />
        <div className="grid grid-cols-2 gap-3">
          <Pick label={t('shape')} names="shapes" onChange={setShape} options={Object.keys(SHAPES) as (keyof typeof SHAPES)[]} value={shape} />
          <Pick label={t('light')} names="lights" onChange={setLighting} options={LIGHTS} value={lighting} />
        </div>
        <Field label={t('quality')}>
          <SegmentedControl
            onChange={setQuality}
            options={[
              { id: 'draft', label: t('draft') },
              { id: 'final', label: t('final') }
            ]}
            value={quality}
          />
        </Field>
        {!video && (
          <label className="flex items-center justify-between text-xs">
            {t('transparent')}
            <Switch checked={transparent} onCheckedChange={setTransparent} />
          </label>
        )}
        <p className="text-xs leading-5 text-(--ui-text-tertiary)">{t('cameraHint')}</p>
        <Button disabled={busy} onClick={render} size="sm">
          {t('render')}
        </Button>
      </div>
      {renders.length > 0 && (
        <ul className="grid gap-4 border-t border-(--ui-stroke-tertiary) pt-4">
          {renders.map(item => (
            <RenderItem item={item} key={item.file} onDelete={onDelete} />
          ))}
        </ul>
      )}
    </div>
  )
}

interface PickProps<T extends string> {
  label: string
  names: string
  onChange: (value: T) => void
  options: readonly T[]
  value: T
}

function Pick<T extends string>({ label, names, onChange, options, value }: PickProps<T>) {
  const t = useStrings()

  return (
    <Field label={label}>
      <Select onValueChange={next => onChange(next as T)} value={value}>
        <SelectTrigger aria-label={label}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map(id => (
            <SelectItem key={id} value={id}>
              {t(`${names}.${id}`)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  )
}

function RenderItem({ item, onDelete }: { item: Render; onDelete: (file: string) => void }) {
  const t = useStrings()
  const url = useAsset(item.file)

  return (
    <li className="grid gap-1.5">
      <div
        className="overflow-hidden rounded-lg border border-(--ui-stroke-tertiary) bg-(--ui-bg-tertiary)"
        style={{ aspectRatio: item.width / item.height }}
      >
        {url &&
          (item.video ? (
            <video className="size-full" controls loop muted preload="metadata" src={url} />
          ) : (
            <img alt={t('version', item.version)} className="size-full object-contain" loading="lazy" src={url} />
          ))}
      </div>
      <div className="flex items-center gap-1 text-xs text-(--ui-text-tertiary)">
        <span className="min-w-0 flex-1 truncate">
          {t('version', item.version)}, {relativeTime(item.created * 1000)}
        </span>
        <Tip label={t('save')}>
          <Button
            aria-label={t('save')}
            disabled={!url}
            onClick={() => download(url!, item.file.replace('~', '-')).catch(error => host.notifyError(error, t('failed')))}
            size="icon-sm"
            variant="ghost"
          >
            <Codicon name="cloud-download" size="0.875rem" />
          </Button>
        </Tip>
        <Tip label={t('delete')}>
          <Button
            aria-label={t('delete')}
            onClick={() =>
              host.confirm({
                confirmLabel: t('delete'),
                description: t('deletePictureHint'),
                onConfirm: async () => onDelete(item.file),
                title: t('deletePicture')
              })
            }
            size="icon-sm"
            variant="ghost"
          >
            <Codicon name="trash" size="0.875rem" />
          </Button>
        </Tip>
      </div>
    </li>
  )
}

interface ScriptPanelProps {
  busy: boolean
  onRun: (script: string) => void
  project: string
  version: number
}

export function ScriptPanel({ busy, onRun, project, version }: ScriptPanelProps) {
  const { rest } = useBlender()
  const t = useStrings()
  const [draft, setDraft] = useState<null | string>(null)

  const script = useQuery({
    queryFn: () => rest<{ script: string }>(`/projects/${project}/script/${version}`),
    queryKey: ['blender', 'script', project, version],
    staleTime: Infinity
  })

  if (!script.data) {
    return script.isError ? <p className="text-xs text-destructive">{t('loadFailed')}</p> : <Loader className="size-5" />
  }

  const source = draft ?? script.data.script

  return (
    <div className="grid gap-3">
      <p className="text-xs leading-5 text-(--ui-text-tertiary)">{t(script.data.script ? 'scriptHint' : 'noScript')}</p>
      <Textarea
        aria-label={t('tabs.script')}
        className="h-[26rem] resize-y whitespace-pre font-mono text-xs leading-5"
        onChange={event => setDraft(event.target.value)}
        spellCheck={false}
        value={source}
        wrap="off"
      />
      <div className="flex gap-2">
        <Button disabled={busy || !source.trim() || draft === null} onClick={() => onRun(source)} size="sm">
          {t('runScript')}
        </Button>
        {draft !== null && (
          <Button onClick={() => setDraft(null)} size="sm" variant="ghost">
            {t('discard')}
          </Button>
        )}
      </div>
    </div>
  )
}
