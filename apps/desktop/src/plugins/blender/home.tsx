import {
  Button,
  Codicon,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  ErrorState,
  host,
  Loader,
  PageHeader,
  relativeTime
} from '@jetts-tui/plugin-sdk'
import { useRef, useState } from 'react'

import { openProject, type ProjectSummary, useAsset, useBlender, useCall, useProjects, useStatus, useStrings } from './api'
import { PromptBox } from './prompt-box'

const IDEAS = ['lamp', 'house', 'robot', 'mug'] as const
const IMPORTS = '.blend,.fbx,.glb,.gltf,.obj,.ply,.stl'

export function Home() {
  const { rest, storage } = useBlender()
  const t = useStrings()
  const status = useStatus()
  const projects = useProjects()
  const call = useCall()
  const picker = useRef<HTMLInputElement>(null)
  const [text, setText] = useState(() => storage.get('draft', ''))
  const missing = status.data?.available === false

  const write = (next: string) => {
    setText(next)
    storage.set('draft', next)
  }

  const bringIn = async (file: File) => {
    const path = window.jettstuiDesktop?.getPathForFile(file)

    if (path && host.localFileUrl(path)) {
      call.mutate({ body: { path }, path: '/import' }, { onSuccess: project => openProject(project.id) })

      return
    }

    try {
      const upload = { bytes: await file.arrayBuffer(), filename: file.name }
      openProject((await rest<{ id: string }>('/upload', { method: 'POST', timeoutMs: 300_000, upload })).id)
    } catch (error) {
      host.notifyError(error, t('failed'))
    }
  }

  return (
    <section
      className="h-full overflow-y-auto bg-(--ui-chat-surface-background)"
      onDragOver={event => event.preventDefault()}
      onDrop={event => {
        event.preventDefault()

        if (event.dataTransfer.files[0] && !missing) {
          void bringIn(event.dataTransfer.files[0])
        }
      }}
    >
      <div className="mx-auto grid w-full max-w-[75rem] gap-6 px-[clamp(1rem,3vw,3rem)] pb-10 pt-6">
        <PageHeader
          actions={
            <>
              <input
                accept={IMPORTS}
                hidden
                onChange={event => {
                  const file = event.target.files?.[0]
                  event.target.value = ''

                  if (file) {
                    void bringIn(file)
                  }
                }}
                ref={picker}
                type="file"
              />
              <Button disabled={missing} onClick={() => picker.current?.click()} size="sm" variant="outline">
                {t('import')}
              </Button>
            </>
          }
          subtitle={t('subtitle')}
          title={t('title')}
        />

        {missing ? (
          <div className="grid max-w-xl gap-3 rounded-xl border border-(--ui-stroke-secondary) p-5">
            <h2 className="text-sm font-medium">{t('missing')}</h2>
            <p className="text-sm leading-6 text-(--ui-text-secondary)">{t('missingHint')}</p>
            <div className="flex gap-2">
              <Button
                onClick={() => void window.jettstuiDesktop?.openExternal('https://www.blender.org/download/')}
                size="sm"
              >
                {t('getBlender')}
              </Button>
              <Button disabled={status.isFetching} onClick={() => void status.refetch()} size="sm" variant="outline">
                {t('checkAgain')}
              </Button>
            </div>
          </div>
        ) : (
          <div className="grid max-w-3xl gap-3">
            <PromptBox
              busy={call.isPending}
              label={t('create')}
              onSend={(body, sent) =>
                call.mutate(
                  { body, path: '/projects' },
                  {
                    onSuccess: project => {
                      sent()
                      openProject(project.id)
                    }
                  }
                )
              }
              onText={write}
              placeholder={t('createPlaceholder')}
              rows={3}
              text={text}
            />
            <div className="flex flex-wrap gap-1.5">
              {IDEAS.map(id => (
                <Button key={id} onClick={() => write(t(`ideas.${id}.prompt`))} size="xs" variant="outline">
                  {t(`ideas.${id}.name`)}
                </Button>
              ))}
            </div>
          </div>
        )}

        {projects.isError && !projects.data ? (
          <ErrorState title={t('loadFailed')}>
            <Button className="mx-auto" onClick={() => void projects.refetch()} size="sm" variant="outline">
              {t('retry')}
            </Button>
          </ErrorState>
        ) : !projects.data ? (
          <Loader className="mx-auto size-8" />
        ) : (
          <>
            {projects.data.projects.length > 0 && (
              <section className="grid gap-3">
                <h2 className="text-sm font-medium">{t('projects')}</h2>
                <ul className="grid grid-cols-[repeat(auto-fill,minmax(12rem,1fr))] gap-4">
                  {projects.data.projects.map(project => (
                    <ProjectCard key={project.id} project={project} />
                  ))}
                </ul>
              </section>
            )}
            {projects.data.loose.length > 0 && !missing && (
              <section className="grid gap-2">
                <h2 className="text-sm font-medium">{t('older')}</h2>
                <div className="flex flex-wrap gap-1.5">
                  {projects.data.loose.map(path => (
                    <Button
                      disabled={call.isPending}
                      key={path}
                      onClick={() =>
                        call.mutate({ body: { path }, path: '/import' }, { onSuccess: project => openProject(project.id) })
                      }
                      size="xs"
                      variant="outline"
                    >
                      {path.split(/[\\/]/).pop()}
                    </Button>
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </section>
  )
}

function ProjectCard({ project }: { project: ProjectSummary }) {
  const t = useStrings()
  const call = useCall()
  const thumb = useAsset(project.thumb)

  return (
    <li className="group relative grid gap-2">
      <button
        className="grid gap-2 rounded-xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onClick={() => openProject(project.id)}
        type="button"
      >
        <span className="grid aspect-[4/3] place-items-center overflow-hidden rounded-xl border border-(--ui-stroke-tertiary) bg-(--ui-bg-tertiary) group-hover:border-(--ui-stroke-secondary)">
          {project.busy ? (
            <Loader className="size-6" />
          ) : thumb ? (
            <img alt="" className="size-full object-cover" loading="lazy" src={thumb} />
          ) : (
            <Codicon className="text-(--ui-text-tertiary)" name="package" size="1.5rem" />
          )}
        </span>
        <span className="grid min-w-0 pr-8">
          <span className="truncate text-sm font-medium">{project.name}</span>
          <span className="truncate text-xs text-(--ui-text-tertiary)">
            {project.busy
              ? t('working')
              : `${t('versionCount', project.versions)}, ${relativeTime(project.updated * 1000)}`}
          </span>
        </span>
      </button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button aria-label={t('more')} className="absolute bottom-1 right-0" size="icon-sm" variant="ghost">
            <Codicon name="ellipsis" size="0.875rem" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem
            onSelect={() =>
              host.confirm({
                confirmLabel: t('delete'),
                description: t('deleteHint', project.name),
                onConfirm: async () => void (await call.mutateAsync({ method: 'DELETE', path: `/projects/${project.id}` })),
                title: t('deleteTitle')
              })
            }
            variant="destructive"
          >
            {t('delete')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  )
}
