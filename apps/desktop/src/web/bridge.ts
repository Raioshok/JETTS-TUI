// The desktop bridge for a plain browser (and the Android app, which is one).
//
// Electron's preload fills in `window.jettstuiDesktop` before the app loads. In
// a browser nobody does, so this builds the same surface over the backend's
// HTTP and WebSocket API. The connection reports `mode: 'remote'`, which already
// makes files, git and media go through that API everywhere in the app.

import { buildJettsTUIWebSocketUrl } from '@jetts-tui/shared'

import type { DesktopBootProgress, DesktopBootstrapState, JettsTUIApiRequest, JettsTUIConnection } from '@/global'

import { localFileDataUrl, localFileUrl, pickLocalFiles, rememberLocalFile } from './local-files'
import { webTerminal } from './terminal'

type Bridge = Window['jettstuiDesktop']

declare global {
  interface Window {
    __JETTSTUI_AUTH_REQUIRED__?: boolean
    __JETTSTUI_BASE_PATH__?: string
    __JETTSTUI_SESSION_TOKEN__?: string
    /** Set by the Android app: what a page cannot do itself. */
    JettsAndroid?: {
      keepAwake: (on: boolean) => void
      notify: (title: string, body: string, sessionId: string) => void
      hideTerminal?: () => void
      openExternal: (url: string) => void
      /** Puts a file in the phone's Downloads. */
      saveFile?: (name: string, base64: string) => void
      setBars: (background: string, dark: boolean) => void
      /** Edges as a share of the page height. */
      showTerminal?: (top: number, bottom: number) => void
    }
  }
}

const PROFILE_KEY = 'jettstui.web.profile'
const DEFAULT_TIMEOUT_MS = 15_000

const basePath = () => (window.__JETTSTUI_BASE_PATH__ ?? '').replace(/\/+$/, '')
const sessionToken = () => window.__JETTSTUI_SESSION_TOKEN__ ?? ''
const signInRequired = () => Boolean(window.__JETTSTUI_AUTH_REQUIRED__)
const named = (profile?: null | string) => (profile && profile !== 'default' ? profile : undefined)

function withProfile(path: string, profile?: null | string): string {
  const scoped = named(profile)

  if (!scoped || /[?&]profile=/.test(path)) {
    return path
  }

  return `${path}${path.includes('?') ? '&' : '?'}profile=${encodeURIComponent(scoped)}`
}

export async function webApi<T>(request: JettsTUIApiRequest): Promise<T> {
  const headers: Record<string, string> = {}
  let body: BodyInit | undefined

  if (sessionToken()) {
    headers['X-JettsTUI-Session-Token'] = sessionToken()
  }

  if (request.upload) {
    const { bytes, contentType, filename } = request.upload
    const form = new FormData()
    form.append('file', new Blob([bytes], { type: contentType }), filename)
    body = form
  } else if (request.body !== undefined) {
    headers['Content-Type'] = 'application/json'
    body = JSON.stringify(request.body)
  }

  const response = await fetch(`${basePath()}${withProfile(request.path, request.profile)}`, {
    body,
    credentials: 'include',
    headers,
    method: request.method ?? 'GET',
    signal: AbortSignal.timeout(request.timeoutMs ?? DEFAULT_TIMEOUT_MS)
  })

  const text = await response.text()

  if (response.status === 401 && signInRequired()) {
    window.location.assign(`${basePath()}/login`)
  }

  if (!response.ok) {
    throw new Error(`${response.status}: ${text || response.statusText}`)
  }

  return (text ? JSON.parse(text) : null) as T
}

/** A socket address with a credential on it: the page's token, or a fresh one-use ticket. */
export async function webSocketUrl(path: string, params?: Record<string, string>): Promise<string> {
  const authParam = signInRequired()
    ? (['ticket', (await webApi<{ ticket: string }>({ method: 'POST', path: '/api/auth/ws-ticket' })).ticket] as const)
    : (['token', sessionToken()] as const)

  return buildJettsTUIWebSocketUrl({ authParam, basePath: basePath(), params, path })
}

function connection(profile?: null | string): JettsTUIConnection {
  return {
    authMode: signInRequired() ? 'oauth' : 'token',
    baseUrl: `${window.location.origin}${basePath()}`,
    isFullscreen: false,
    logs: [],
    mode: 'remote',
    nativeOverlayWidth: 0,
    profile: named(profile),
    remoteKind: 'url',
    source: 'settings',
    token: sessionToken(),
    windowButtonPosition: null,
    wsUrl: buildJettsTUIWebSocketUrl({
      authParam: ['token', sessionToken()],
      basePath: basePath(),
      path: '/api/ws'
    })
  }
}

function bootProgress(): DesktopBootProgress {
  return {
    error: null,
    fakeMode: false,
    message: '',
    phase: 'web',
    progress: 10,
    running: true,
    timestamp: Date.now()
  }
}

const NOTHING_TO_INSTALL: DesktopBootstrapState = {
  active: false,
  completedAt: null,
  error: null,
  log: [],
  manifest: null,
  setupChoice: null,
  stages: {},
  startedAt: null,
  unsupportedPlatform: null
}

const listener = () => () => undefined

/** An Android WebView ignores `<a download>`, which every export here uses. */
function saveDownloadsThroughAndroid(save: (name: string, base64: string) => void) {
  const click = HTMLAnchorElement.prototype.click

  HTMLAnchorElement.prototype.click = function () {
    if (!this.hasAttribute('download')) {
      click.call(this)

      return
    }

    const name = this.download || 'download'

    // Fetched at once: callers drop their blob address right after the click.
    void fetch(this.href)
      .then(response => response.blob())
      .then(blob => {
        const reader = new FileReader()
        reader.onload = () => save(name, String(reader.result).split(',')[1] ?? '')
        reader.readAsDataURL(blob)
      })
  }
}

function readProfile(): null | string {
  const fromUrl = new URLSearchParams(window.location.search).get('profile')

  try {
    if (fromUrl) {
      localStorage.setItem(PROFILE_KEY, fromUrl)
    }

    return fromUrl || localStorage.getItem(PROFILE_KEY)
  } catch {
    return fromUrl
  }
}

export function createWebBridge(): Bridge {
  // Taken now: the app later routes navigator.clipboard through this bridge.
  const copy = navigator.clipboard?.writeText.bind(navigator.clipboard)
  const focusListeners = new Set<(sessionId: string) => void>()
  const foundListeners = new Set<(result: { activeMatchOrdinal: number; count: number }) => void>()

  // Android calls this when a notification is tapped.
  window.addEventListener('jettstui:focus-session', event => {
    const { detail } = event as CustomEvent<string>
    focusListeners.forEach(callback => callback(detail))
  })

  const bridge: Partial<Bridge> = {
    api: webApi,
    cancelBootstrap: async () => ({ cancelled: false, ok: true }),
    claimAmbientCue: async () => true,
    continueBootstrapLocal: async () => ({ ok: true }),
    fetchLinkTitle: async () => '',
    findInPage: async (query, options) => {
      const find = (window as unknown as { find?: (...args: unknown[]) => boolean }).find
      const found = Boolean(query && find?.call(window, query, false, options?.forward === false, true))
      foundListeners.forEach(callback => callback({ activeMatchOrdinal: found ? 1 : 0, count: found ? 1 : 0 }))

      return { count: found ? 1 : 0 }
    },
    getBootProgress: async () => bootProgress(),
    getBootstrapState: async () => NOTHING_TO_INSTALL,
    getConnection: async profile => connection(profile),
    getGatewayWsUrl: async () => webSocketUrl('/api/ws'),
    getPathForFile: rememberLocalFile,
    getRecentLogs: async () => ({ lines: [], path: '' }),
    getVersion: async () => {
      const status = await webApi<{ version?: string }>({ path: '/api/status' })

      return {
        appVersion: status.version ?? '',
        electronVersion: '',
        jettstuiRoot: '',
        nodeVersion: '',
        platform: window.JettsAndroid ? 'android' : 'web'
      }
    },
    normalizePreviewTarget: async () => null,
    notify: async payload => {
      const title = payload.title ?? 'JettsTUI'
      const body = payload.body ?? ''

      if (window.JettsAndroid) {
        window.JettsAndroid.notify(title, body, payload.sessionId ?? '')

        return true
      }

      if (typeof Notification === 'undefined' || (await Notification.requestPermission()) !== 'granted') {
        return false
      }

      const notification = new Notification(title, { body, silent: payload.silent })

      notification.onclick = () => {
        window.focus()

        if (payload.sessionId) {
          focusListeners.forEach(callback => callback(payload.sessionId!))
        }
      }

      return true
    },
    onBackendExit: listener,
    onBootProgress: listener,
    onBootstrapEvent: listener,
    onFocusSession: callback => {
      focusListeners.add(callback)

      return () => focusListeners.delete(callback)
    },
    onFoundInPage: callback => {
      foundListeners.add(callback)

      return () => foundListeners.delete(callback)
    },
    onPreviewFileChanged: listener,
    openExternal: async url => {
      const target = localFileUrl(url) ?? url

      if (window.JettsAndroid && /^(https?|mailto):/i.test(target)) {
        window.JettsAndroid.openExternal(target)
      } else {
        window.open(target, '_blank', 'noopener')
      }
    },
    openSessionWindow: async sessionId => {
      window.open(`${window.location.pathname}#/${encodeURIComponent(sessionId)}`, '_blank')

      return { ok: true }
    },
    openWindow: async () => {
      window.open(window.location.pathname, '_blank')

      return { ok: true }
    },
    petOverlay: {
      close: async () => ({ ok: true }),
      control: () => undefined,
      onControl: listener,
      onState: listener,
      open: async () => ({ ok: false }),
      pushState: () => undefined,
      setBounds: () => undefined,
      setFocusable: () => undefined,
      setIgnoreMouse: () => undefined
    },
    profile: {
      get: async () => ({ profile: readProfile() }),
      set: async name => {
        if (name) {
          localStorage.setItem(PROFILE_KEY, name)
        } else {
          localStorage.removeItem(PROFILE_KEY)
        }

        // Without the old ?profile=, which would win over the new choice.
        window.location.replace(window.location.pathname)

        return { profile: name }
      }
    },
    readFileDataUrl: async path =>
      (await localFileDataUrl(path)) ??
      (await webApi<{ dataUrl: string }>({ path: `/api/fs/read-data-url?path=${encodeURIComponent(path)}` })).dataUrl,
    readFileText: path => webApi({ path: `/api/fs/read-text?path=${encodeURIComponent(path)}` }),
    repairBootstrap: async () => ({ ok: true }),
    requestMicrophoneAccess: async () => {
      const stream = await navigator.mediaDevices?.getUserMedia({ audio: true }).catch(() => null)
      stream?.getTracks().forEach(track => track.stop())

      return Boolean(stream)
    },
    resetBootstrap: async () => ({ ok: true }),
    revalidateConnection: async () => ({ ok: true, rebuilt: false }),
    revealLogs: async () => ({ ok: false, path: '' }),
    sanitizeWorkspaceCwd: async cwd => ({ cwd: cwd ?? '', sanitized: false }),
    saveClipboardImage: async () => {
      const items = (await navigator.clipboard?.read?.().catch(() => [])) ?? []

      for (const item of items) {
        const type = item.types.find(value => value.startsWith('image/'))

        if (type) {
          const blob = await item.getType(type)

          return rememberLocalFile(new File([blob], `pasted.${type.slice(6)}`, { type }))
        }
      }

      return ''
    },
    saveImageBuffer: async (data, ext) =>
      rememberLocalFile(
        new File([data as BlobPart], `file${ext.startsWith('.') ? ext : `.${ext}`}`, {
          type: ext.replace('.', '') === 'html' ? 'text/html' : `image/${ext.replace('.', '')}`
        })
      ),
    saveImageFromUrl: async url => {
      const blob = await (await fetch(url)).blob()
      const link = document.createElement('a')
      link.href = URL.createObjectURL(blob)
      link.download = url.startsWith('data:') ? 'image.png' : url.split(/[?#]/)[0].split('/').pop() || 'image.png'
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 60_000)

      return true
    },
    selectPaths: pickLocalFiles,
    setKeepAwake: on => window.JettsAndroid?.keepAwake(on),
    setTitleBarTheme: theme => {
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme.background)
      window.JettsAndroid?.setBars(theme.background, document.documentElement.classList.contains('dark'))
    },
    stopFindInPage: async () => window.getSelection()?.removeAllRanges(),
    stopPreviewFileWatch: async () => true,
    terminal: webTerminal,
    touchBackend: async () => ({ ok: true }),
    updates: {
      apply: async () => ({ ok: false }),
      check: async () => ({ supported: false }),
      getBranch: async () => ({ branch: '' }),
      onProgress: listener,
      setBranch: async branch => ({ branch })
    },
    watchPreviewFile: async url => ({ id: url, path: url }),
    writeClipboard: async text => {
      if (copy && window.isSecureContext) {
        await copy(text)

        return true
      }

      // Plain http from another machine: browsers hide the clipboard API there.
      const area = document.createElement('textarea')
      area.value = text
      area.style.cssText = 'position:fixed;opacity:0'
      document.body.append(area)
      area.select()
      const copied = document.execCommand('copy')
      area.remove()

      return copied
    }
  }

  // The rest (SSH setup, quick entry, uninstall, theme shop) only makes sense
  // in the desktop app; its screens already cope with those being absent.
  return bridge as Bridge
}

if (typeof window !== 'undefined' && !window.jettstuiDesktop && window.__JETTSTUI_BASE_PATH__ !== undefined) {
  window.jettstuiDesktop = createWebBridge()
  document.documentElement.dataset.shell = window.JettsAndroid ? 'android' : 'web'

  if (window.JettsAndroid?.saveFile) {
    // Called as a method: Android rejects a detached one.
    saveDownloadsThroughAndroid((name, base64) => window.JettsAndroid?.saveFile?.(name, base64))
  }
}
