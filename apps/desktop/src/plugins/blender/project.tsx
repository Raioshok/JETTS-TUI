import {
  Button,
  cn,
  Codicon,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  ErrorState,
  host,
  Loader,
  type ModelGizmo,
  type ModelShading,
  type ModelView,
  ModelViewer,
  type ModelViewerHandle,
  Progress,
  SegmentedControl,
  Tip
} from '@jetts-tui/plugin-sdk'
import { type ReactNode, Suspense, useEffect, useRef, useState } from 'react'

import { download, formatSize, type Job, mergeEdit, type ObjectEdit, openProject, useAsset, useCall, useProject, useStrings } from './api'
import { ObjectsPanel } from './objects-panel'
import { RenderPanel, ScriptPanel, VersionsPanel } from './panels'
import { PromptBox } from './prompt-box'

const TABS = ['objects', 'versions', 'render', 'script'] as const
const EXPORTS = ['glb', 'fbx', 'obj', 'stl', 'ply', 'usdz', 'blend'] as const

const GIZMOS: [ModelGizmo, string][] = [
  ['none', 'inspect'],
  ['translate', 'move'],
  ['rotate', 'sync'],
  ['scale', 'screen-full']
]

const SHADINGS: ModelShading[] = ['textured', 'clay', 'normals', 'wireframe']
const VIEWS: ModelView[] = ['hero', 'front', 'side', 'back', 'top']

const NO_EDITS: ObjectEdit[] = []

export function ProjectView({ id }: { id: string }) {
  const t = useStrings()
  const project = useProject(id)
  const call = useCall()
  const viewer = useRef<ModelViewerHandle>(null)
  const [tab, setTab] = useState<(typeof TABS)[number]>('objects')
  const [text, setText] = useState('')
  const [selected, setSelected] = useState<null | string>(null)
  const [edits, setEdits] = useState(NO_EDITS)
  const [gizmo, setGizmo] = useState<ModelGizmo>('none')
  const [shading, setShading] = useState<ModelShading>('textured')
  const [grid, setGrid] = useState(true)
  const [spin, setSpin] = useState(false)
  const [viewError, setViewError] = useState('')
  const data = project.data
  const version = data?.versions.find(item => item.n === data.current)
  const model = useAsset(version && `${id}~v${version.n}.glb`)
  const busy = data?.job?.state === 'running'
  const path = `/projects/${id}`

  // Edits belong to the version they were made on.
  const current = data?.current
  const [editing, setEditing] = useState(current)

  if (editing !== current) {
    setEditing(current)
    setEdits(NO_EDITS)
    setViewError('')
  }

  useExportDownload(data?.job)

  if (project.isError && !data) {
    return (
      <ErrorState className="m-auto" title={t('projectMissing')}>
        <Button className="mx-auto" onClick={() => openProject()} size="sm" variant="outline">
          {t('allProjects')}
        </Button>
      </ErrorState>
    )
  }

  if (!data) {
    return <Loader className="m-auto size-8" />
  }

  const change = (edit: ObjectEdit) => setEdits(current => mergeEdit(current, edit))

  const apply = (changes: ObjectEdit[]) =>
    call.mutate({ body: { changes }, path: `${path}/edit` }, { onSuccess: () => setEdits(NO_EDITS) })

  return (
    <section className="flex h-full min-w-0 flex-col bg-(--ui-chat-surface-background)">
      <header className="flex shrink-0 flex-wrap items-center gap-2 px-4 pb-3 pt-4">
        <Tip label={t('allProjects')}>
          <Button aria-label={t('allProjects')} onClick={() => openProject()} size="icon-sm" variant="ghost">
            <Codicon name="arrow-left" size="0.875rem" />
          </Button>
        </Tip>
        <NameField
          key={data.name}
          name={data.name}
          onSave={name => call.mutate({ body: { name }, method: 'PATCH', path })}
        />
        <div className="ml-auto flex items-center gap-2">
          <Button
            disabled={!version || busy}
            onClick={() =>
              call.mutate(
                { path: `${path}/open` },
                { onSuccess: () => host.notify({ kind: 'info', message: t('openedInBlender') }) }
              )
            }
            size="sm"
            variant="outline"
          >
            {t('openInBlender')}
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button disabled={!version || busy} size="sm" variant="outline">
                {t('export')}
                <Codicon name="chevron-down" size="0.75rem" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {EXPORTS.map(format => (
                <DropdownMenuItem key={format} onSelect={() => call.mutate({ path: `${path}/export/${format}` })}>
                  <span className="w-14 font-medium">.{format}</span>
                  <span className="text-(--ui-text-tertiary)">{t(`exports.${format}`)}</span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pb-4 min-[60rem]:flex-row min-[60rem]:overflow-hidden">
        <div className="flex min-h-[26rem] min-w-0 flex-1 flex-col gap-3">
          <div className="relative min-h-0 flex-1 overflow-hidden rounded-xl border border-(--ui-stroke-tertiary) bg-(--ui-bg-tertiary)">
            {model && !viewError && (
              <Suspense fallback={<Loader className="absolute inset-0 m-auto size-6" />}>
                <ModelViewer
                  changes={edits}
                  gizmo={gizmo}
                  grid={grid}
                  onChange={change}
                  onError={setViewError}
                  onSelect={setSelected}
                  ref={viewer}
                  selected={selected}
                  shading={shading}
                  spin={spin}
                  url={model}
                />
              </Suspense>
            )}
            {viewError && <ErrorState className="absolute inset-0 m-auto h-fit" description={viewError} title={t('viewFailed')} />}
            {model && !viewError && (
              <>
                <Toolbar className="left-2 top-2">
                  {GIZMOS.map(([mode, icon]) => (
                    <ToolButton
                      active={gizmo === mode}
                      icon={icon}
                      key={mode}
                      label={t(`gizmo.${mode}`)}
                      onClick={() => setGizmo(mode)}
                    />
                  ))}
                </Toolbar>
                <Toolbar className="right-2 top-2">
                  <ToolMenu label={t(`shading.${shading}`)}>
                    {SHADINGS.map(mode => (
                      <DropdownMenuItem key={mode} onSelect={() => setShading(mode)}>
                        {t(`shading.${mode}`)}
                      </DropdownMenuItem>
                    ))}
                  </ToolMenu>
                  <ToolMenu label={t('view')}>
                    {VIEWS.map(view => (
                      <DropdownMenuItem key={view} onSelect={() => viewer.current?.frame(view)}>
                        {t(`views.${view}`)}
                      </DropdownMenuItem>
                    ))}
                  </ToolMenu>
                  <ToolButton active={grid} icon="table" label={t('grid')} onClick={() => setGrid(!grid)} />
                  <ToolButton active={spin} icon="refresh" label={t('spin')} onClick={() => setSpin(!spin)} />
                  <ToolButton
                    icon="device-camera"
                    label={t('snapshot')}
                    onClick={() => void download(viewer.current!.snapshot(), `${data.name}.png`)}
                  />
                </Toolbar>
              </>
            )}
            {version && !viewError && (
              <p className="pointer-events-none absolute bottom-2 left-3 text-xs tabular-nums text-(--ui-text-tertiary)">
                {formatSize(version.scene.size)}, {t('triangles', version.scene.triangles.toLocaleString())}
              </p>
            )}
            {edits.length > 0 && !busy && (
              <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-lg border border-(--ui-stroke-secondary) bg-(--ui-bg-elevated) p-1.5 pl-3 text-xs">
                {t('unsaved', edits.length)}
                <Button onClick={() => setEdits(NO_EDITS)} size="xs" variant="ghost">
                  {t('discard')}
                </Button>
                <Button disabled={call.isPending} onClick={() => apply(edits)} size="xs">
                  {t('apply')}
                </Button>
              </div>
            )}
          </div>

          {data.job && <JobBar job={data.job} key={data.job.id} onStop={() => call.mutate({ path: `${path}/cancel` })} />}
          {data.changed_in_blender && !busy && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-(--ui-stroke-secondary) px-3 py-2 text-sm">
              {t('changedInBlender')}
              <Button onClick={() => call.mutate({ path: `${path}/bring-back` })} size="xs">
                {t('bringBack')}
              </Button>
            </div>
          )}
          <PromptBox
            busy={call.isPending || busy}
            label={version ? t('change') : t('create')}
            onSend={(body, sent) => call.mutate({ body, path: `${path}/prompt` }, { onSuccess: sent })}
            onText={setText}
            placeholder={
              version ? t('changePlaceholder', selected ?? version.scene.objects[0]?.name ?? '') : t('createPlaceholder')
            }
            text={text}
          />
        </div>

        <aside className="flex shrink-0 flex-col gap-4 min-[60rem]:min-h-0 min-[60rem]:w-80">
          <SegmentedControl
            className="w-full"
            onChange={setTab}
            options={TABS.map(tabId => ({ id: tabId, label: t(`tabs.${tabId}`) }))}
            value={tab}
          />
          <div className="min-h-0 flex-1 min-[60rem]:overflow-y-auto min-[60rem]:pr-1">
            {!version ? (
              <p className="text-sm text-(--ui-text-tertiary)">{t('nothingYet')}</p>
            ) : tab === 'objects' ? (
              <ObjectsPanel
                busy={busy || call.isPending}
                edits={edits}
                objects={version.scene.objects}
                onAction={edit => apply(mergeEdit(edits, edit))}
                onChange={change}
                onSelect={setSelected}
                selected={selected}
              />
            ) : tab === 'versions' ? (
              <VersionsPanel
                busy={busy}
                current={data.current}
                onRestore={n => call.mutate({ path: `${path}/restore/${n}` })}
                project={id}
                versions={data.versions}
              />
            ) : tab === 'render' ? (
              <RenderPanel
                busy={busy || call.isPending}
                getCamera={() => viewer.current?.camera()}
                onDelete={file => call.mutate({ method: 'DELETE', path: `${path}/renders/${file}` })}
                onRender={body => call.mutate({ body, path: `${path}/render` })}
                renders={data.renders}
              />
            ) : (
              <ScriptPanel
                busy={busy || call.isPending}
                key={version.n}
                onRun={script => call.mutate({ body: { script, version: version.n }, path: `${path}/script` })}
                project={id}
                version={version.n}
              />
            )}
          </div>
        </aside>
      </div>
    </section>
  )
}

/** Hand the file over when an export this page watched finishes. */
function useExportDownload(job: Job | null | undefined) {
  const t = useStrings()
  const watched = useRef('')
  const finished = job?.kind === 'export' && job.state === 'done' ? job : null
  const url = useAsset(finished?.output)

  // eslint-disable-next-line no-restricted-syntax -- remembers which export to hand over, an event and not a mirrored value
  useEffect(() => {
    if (job?.kind === 'export' && job.state === 'running') {
      watched.current = job.id
    } else if (finished && url && watched.current === finished.id) {
      watched.current = ''
      download(url, finished.output.replace('~', '-')).catch(error => host.notifyError(error, t('failed')))
    }
  }, [finished, job, t, url])
}

function NameField({ name, onSave }: { name: string; onSave: (name: string) => void }) {
  const t = useStrings()
  const [value, setValue] = useState(name)

  return (
    <input
      aria-label={t('name')}
      className="min-w-0 max-w-96 flex-1 truncate rounded-md bg-transparent px-1.5 py-1 text-lg font-medium outline-none hover:bg-(--ui-control-hover-background) focus-visible:ring-2 focus-visible:ring-ring"
      maxLength={60}
      onBlur={() => (value.trim() && value.trim() !== name ? onSave(value.trim()) : setValue(name))}
      onChange={event => setValue(event.target.value)}
      onKeyDown={event => event.key === 'Enter' && event.currentTarget.blur()}
      value={value}
    />
  )
}

function JobBar({ job, onStop }: { job: Job; onStop: () => void }) {
  const t = useStrings()
  const [now, setNow] = useState(() => Date.now())
  const [closed, setClosed] = useState(false)
  const running = job.state === 'running'

  useEffect(() => {
    if (running) {
      const timer = setInterval(() => setNow(Date.now()), 1000)

      return () => clearInterval(timer)
    }
  }, [running])

  if (running) {
    return (
      <div aria-live="polite" className="grid gap-2 rounded-xl border border-(--ui-stroke-secondary) px-3 py-2">
        <div className="flex items-center justify-between gap-3 text-sm">
          <span>{t(`steps.${job.step}`)}</span>
          <span className="flex items-center gap-2 text-xs tabular-nums text-(--ui-text-tertiary)">
            {t('seconds', Math.max(0, Math.round(now / 1000 - job.started)))}
            <Button onClick={onStop} size="xs" variant="outline">
              {t('stop')}
            </Button>
          </span>
        </div>
        <Progress animated indeterminate={job.progress === null} size="sm" value={job.progress ?? 0} />
      </div>
    )
  }

  if (job.state !== 'error' || closed) {
    return null
  }

  return (
    <div className="flex items-start justify-between gap-3 rounded-xl border border-destructive/40 px-3 py-2" role="alert">
      <div className="grid min-w-0 gap-1">
        <span className="text-sm">{t('jobFailed')}</span>
        <pre className="max-h-32 overflow-auto whitespace-pre-wrap font-mono text-xs text-(--ui-text-secondary)">{job.error}</pre>
      </div>
      <Button aria-label={t('close')} onClick={() => setClosed(true)} size="icon-sm" variant="ghost">
        <Codicon name="close" size="0.8rem" />
      </Button>
    </div>
  )
}

function Toolbar({ children, className }: { children: ReactNode; className: string }) {
  return (
    <div
      className={cn(
        'absolute flex items-center gap-0.5 rounded-lg border border-(--ui-stroke-tertiary) bg-(--ui-bg-elevated) p-0.5',
        className
      )}
    >
      {children}
    </div>
  )
}

function ToolButton({ active, icon, label, onClick }: { active?: boolean; icon: string; label: string; onClick: () => void }) {
  return (
    <Tip label={label}>
      <Button
        aria-label={label}
        aria-pressed={active}
        className={cn(active && 'bg-(--ui-control-active-background) text-(--ui-text-primary)')}
        onClick={onClick}
        size="icon-sm"
        variant="ghost"
      >
        <Codicon name={icon} size="0.875rem" />
      </Button>
    </Tip>
  )
}

function ToolMenu({ children, label }: { children: ReactNode; label: string }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="xs" variant="ghost">
          {label}
          <Codicon name="chevron-down" size="0.7rem" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">{children}</DropdownMenuContent>
    </DropdownMenu>
  )
}
