// Files the person picks, drops or pastes. A browser never tells the page where
// they live, so each gets a made-up path that only this page can read back.

import type { JettsTUISelectPathsOptions } from '@/global'

const PREFIX = '/.picked/'
const files = new Map<string, File>()
let nextId = 0

function find(path: string): File | undefined {
  const at = path.indexOf(PREFIX)

  return at < 0 ? undefined : files.get(path.slice(at + PREFIX.length).split('/')[0])
}

export function rememberLocalFile(file: File): string {
  const id = String(++nextId)
  files.set(id, file)

  return `${PREFIX}${id}/${file.name.replace(/[\\/]/g, '_')}`
}

export function localFileUrl(path: string): null | string {
  const file = find(path)

  return file ? URL.createObjectURL(file) : null
}

export async function localFileDataUrl(path: string): Promise<null | string> {
  const file = find(path)

  if (!file) {
    return null
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}

export function pickLocalFiles(options?: JettsTUISelectPathsOptions): Promise<string[]> {
  const input = document.createElement('input')
  input.type = 'file'
  input.multiple = options?.multiple !== false
  input.accept = (options?.filters ?? [])
    .flatMap(filter => filter.extensions)
    .filter(extension => extension !== '*')
    .map(extension => `.${extension}`)
    .join(',')

  return new Promise(resolve => {
    input.onchange = () => resolve([...(input.files ?? [])].map(rememberLocalFile))
    input.oncancel = () => resolve([])
    input.click()
  })
}
