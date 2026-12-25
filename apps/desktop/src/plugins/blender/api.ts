import {
  host,
  type ModelObjectChange,
  type PluginContext,
  type PluginTranslate,
  useMutation,
  usePluginI18n,
  useQuery,
  useQueryClient,
  useValue,
  type Vec3
} from '@jetts-tui/plugin-sdk'
import { createContext, useContext } from 'react'

export interface SceneMaterial {
  alpha: number
  color: Vec3
  emission: number
  metallic: number
  name: string
  roughness: number
  textured: boolean
}

export interface SceneObject {
  location: Vec3
  material: null | SceneMaterial
  name: string
  rotation: Vec3
  scale: Vec3
  size: Vec3
  triangles: number
}

export interface Version {
  created: number
  kind: 'edit' | 'import' | 'prompt' | 'script'
  n: number
  objects?: string[]
  prompt?: string
  said?: string
  scene: { objects: SceneObject[]; size: Vec3; triangles: number; vertices: number; watertight: boolean }
}

export interface Render {
  created: number
  file: string
  height: number
  version: number
  video: boolean
  width: number
}

export interface Job {
  error: string
  id: string
  kind: string
  output: string
  progress: null | number
  started: number
  state: 'cancelled' | 'done' | 'error' | 'running'
  step: string
}

export interface Project {
  changed_in_blender: boolean
  current: number
  id: string
  job: Job | null
  name: string
  renders: Render[]
  versions: Version[]
}

export interface ProjectSummary {
  busy: boolean
  current: number
  id: string
  name: string
  thumb: null | string
  updated: number
  versions: number
}

export interface BlenderStatus {
  available: boolean
  folder: string
  version: string
}

export interface PromptBody {
  image?: string
  improve: boolean
  text: string
}

/** One edit from the object panel or the viewport, or a one-press action. */
export type ObjectEdit = ModelObjectChange & { action?: string; name?: string }

export const BlenderContext = createContext<PluginContext>(null as never)
export const useBlender = () => useContext(BlenderContext)
export const useStrings = (): PluginTranslate => usePluginI18n('blender')

export const openProject = (id?: string) => host.navigate(id ? `/blender?project=${id}` : '/blender')

const BUSY_REFRESH_MS = 800

function useKeys() {
  const profile = useValue(host.state.profile)

  return {
    list: ['blender', profile, 'projects'],
    project: (id: string) => ['blender', profile, 'project', id],
    root: ['blender', profile]
  }
}

export function useStatus() {
  const { rest } = useBlender()
  const { root } = useKeys()

  return useQuery({ queryFn: () => rest<BlenderStatus>('/status'), queryKey: [...root, 'status'] })
}

export function useProjects() {
  const { rest } = useBlender()

  return useQuery({
    queryFn: () => rest<{ loose: string[]; projects: ProjectSummary[] }>('/projects'),
    queryKey: useKeys().list,
    refetchInterval: query => (query.state.data?.projects.some(project => project.busy) ? 2500 : false),
    staleTime: 0
  })
}

export function useProject(id: string) {
  const { rest } = useBlender()

  return useQuery({
    queryFn: () => rest<Project>(`/projects/${id}`),
    queryKey: useKeys().project(id),
    // Also notices a save made in Blender itself when the window is refocused.
    refetchInterval: query => (query.state.data?.job?.state === 'running' ? BUSY_REFRESH_MS : false),
    refetchOnWindowFocus: 'always',
    staleTime: 0
  })
}

interface Call {
  body?: unknown
  method?: 'DELETE' | 'PATCH' | 'POST'
  path: string
}

/** Every write. The answer is the project as it now stands. */
export function useCall() {
  const { rest } = useBlender()
  const t = useStrings()
  const keys = useKeys()
  const client = useQueryClient()

  return useMutation({
    mutationFn: ({ body, method = 'POST', path }: Call) => rest<Project>(path, { body, method, timeoutMs: 60_000 }),
    onError: error => host.notifyError(error, t('failed')),
    onSuccess: project => {
      if (project.id) {
        client.setQueryData(keys.project(project.id), project)
      }

      void client.invalidateQueries({ queryKey: keys.list })
    }
  })
}

/** A URL the page can show for one of a project's files. */
export function useAsset(file: null | string | undefined): string | undefined {
  const { rest } = useBlender()
  const { root } = useKeys()
  const folder = useStatus().data?.folder
  const local = file && folder ? host.localFileUrl(`${folder}/${file.split('~')[0]}/${file}`) : null

  const sent = useQuery({
    enabled: Boolean(file && folder && !local),
    queryFn: () => rest<{ url: string }>(`/data/${encodeURIComponent(file!)}`),
    queryKey: [...root, 'data', file],
    staleTime: Infinity
  })

  return local ?? sent.data?.url
}

/** Through a blob: the browser ignores `download` on another origin. */
export async function download(url: string, name: string): Promise<void> {
  const blob = URL.createObjectURL(await (await fetch(url)).blob())
  const link = document.createElement('a')
  link.href = blob
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(blob), 60_000)
}

/** Where `#/blender?...` points. Chat cards link by file path. */
export function readLink(hash: string): { file?: string; path?: string; project?: string } {
  const [route, query = ''] = hash.split('?')

  if (route !== '#/blender') {
    return {}
  }

  const params = new URLSearchParams(query)
  const path = params.get('path') ?? ''
  const file = path.split(/[\\/]/).pop() ?? ''

  if (file.includes('~')) {
    return { file, project: file.split('~')[0] }
  }

  return params.get('project') ? { project: params.get('project')! } : path ? { path } : {}
}

/** Later edits to an object win field by field, so one Apply sends them all. */
export function mergeEdit(edits: readonly ObjectEdit[], next: ObjectEdit): ObjectEdit[] {
  const before = edits.find(edit => edit.object === next.object)

  if (!before) {
    return [...edits, next]
  }

  const merged = { ...before, ...next, material: { ...before.material, ...next.material } }

  return edits.map(edit => (edit === before ? merged : edit))
}

const channel = (value: number, encode: boolean) =>
  encode
    ? value <= 0.0031308
      ? value * 12.92
      : 1.055 * value ** (1 / 2.4) - 0.055
    : value <= 0.04045
      ? value / 12.92
      : ((value + 0.055) / 1.055) ** 2.4

/** Blender keeps linear light; colour pickers speak sRGB. */
export const toHex = (color: Vec3): string =>
  `#${color
    .map(value =>
      Math.round(Math.min(1, Math.max(0, channel(value, true))) * 255)
        .toString(16)
        .padStart(2, '0')
    )
    .join('')}`

export const fromHex = (hex: string): Vec3 =>
  [1, 3, 5].map(at => channel(parseInt(hex.slice(at, at + 2), 16) / 255, false)) as Vec3

/** 0.4715 → "47.2 cm": the unit people would use for that size. */
export function formatSize(metres: Vec3): string {
  const largest = Math.max(...metres)
  const [factor, unit] = largest < 0.01 ? [1000, 'mm'] : largest < 1 ? [100, 'cm'] : [1, 'm']

  return `${metres.map(value => Number((value * factor).toFixed(factor === 1 ? 2 : 1))).join(' × ')} ${unit}`
}
