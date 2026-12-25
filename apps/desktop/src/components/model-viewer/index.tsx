import { type Ref, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react'

import { Loader } from '@/components/ui/loader'
import { errorText } from '@/lib/error-text'

import { createModelEngine, type ModelEngine } from './engine'
import type { ModelViewerHandle, ModelViewerProps } from './types'

const NO_CHANGES: NonNullable<ModelViewerProps['changes']> = []

/** The one 3D viewer: the studio and the chat cards. Load it lazily, it pulls
 *  in three.js. */
export default function ModelViewer({
  changes = NO_CHANGES,
  format = 'glb',
  gizmo = 'none',
  grid = true,
  guardWheel = false,
  onChange,
  onError,
  onReady,
  onSelect,
  ref,
  selected = null,
  shading = 'textured',
  spin = false,
  url
}: ModelViewerProps & { ref?: Ref<ModelViewerHandle> }) {
  const host = useRef<HTMLDivElement>(null)
  const [engine, setEngine] = useState<ModelEngine | null>(null)
  const [loaded, setLoaded] = useState('')
  const [active, setActive] = useState(false)
  const events = useRef({ onChange, onError, onReady, onSelect })

  useLayoutEffect(() => {
    events.current = { onChange, onError, onReady, onSelect }
  })

  useEffect(() => {
    let next: ModelEngine

    try {
      next = createModelEngine(host.current!, {
        onChange: change => events.current.onChange?.(change),
        onSelect: object => events.current.onSelect?.(object)
      })
    } catch (error) {
      // No WebGL (remote desktop, blocked GPU).
      events.current.onError?.(errorText(error))

      return
    }

    setEngine(next)

    return () => {
      setEngine(null)
      next.dispose()
    }
  }, [])

  useEffect(() => {
    let current = true
    engine?.load(url, format).then(
      triangles => {
        if (current) {
          setLoaded(url)
          events.current.onReady?.(triangles)
        }
      },
      (error: unknown) => {
        if (current) {
          setLoaded(url)
          events.current.onError?.(errorText(error))
        }
      }
    )

    return () => {
      current = false
    }
  }, [engine, format, url])

  // `loaded` is a dependency: a fresh model starts without any of these.
  useEffect(() => engine?.setChanges(changes), [changes, engine, loaded])
  useEffect(() => engine?.setSelected(selected), [engine, loaded, selected])
  useEffect(() => engine?.setGizmo(gizmo), [engine, gizmo])
  useEffect(() => engine?.setGrid(grid), [engine, grid])
  useEffect(() => engine?.setShading(shading), [engine, shading])
  useEffect(() => engine?.setSpin(spin && !active), [active, engine, spin])

  useImperativeHandle(ref, () => engine as ModelViewerHandle, [engine])

  return (
    <div
      className="relative size-full select-none overflow-hidden"
      onPointerDown={() => setActive(true)}
      onPointerLeave={() => setActive(false)}
      onWheelCapture={event => {
        if (guardWheel && !active && !event.ctrlKey && !event.metaKey) {
          event.stopPropagation()
        }
      }}
    >
      <div className="absolute inset-0" ref={host} />
      {loaded !== url && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <Loader className="size-6" />
        </div>
      )}
    </div>
  )
}
