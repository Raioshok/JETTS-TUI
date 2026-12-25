import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js'

import { round, swapUp, toBlender, toViewer } from './space'
import type {
  ModelCamera,
  ModelGizmo,
  ModelShading,
  ModelView,
  ModelViewerHandle,
  ObjectChange,
  Vec3
} from './types'

const FOV = 40

const VIEWS: Record<ModelView, Vec3> = {
  back: [0, 0.12, -1],
  front: [0, 0.12, 1],
  hero: [1, 0.72, 1.25],
  side: [1, 0.12, 0],
  top: [0, 1, 0.001]
}

interface EngineEvents {
  onChange: (change: ObjectChange) => void
  onSelect: (object: null | string) => void
}

export interface ModelEngine extends ModelViewerHandle {
  dispose: () => void
  load: (url: string, format: string) => Promise<number>
  setChanges: (changes: readonly ObjectChange[]) => void
  setGizmo: (gizmo: ModelGizmo) => void
  setGrid: (on: boolean) => void
  setSelected: (object: null | string) => void
  setShading: (shading: ModelShading) => void
  setSpin: (on: boolean) => void
}

/** three frees nothing on its own: geometry, materials and textures each hold
 *  GPU memory until told otherwise. */
function release(root: any): void {
  root.traverse((node: any) => {
    node.geometry?.dispose()

    for (const material of [node.material, node.userData.original, node.userData.loaded].flat()) {
      if (material) {
        for (const value of Object.values(material) as any[]) {
          if (value?.isTexture) {
            value.dispose()
          }
        }

        material.dispose()
      }
    }
  })
}

/** Draws only when something changed: a still model costs no frames. */
export function createModelEngine(host: HTMLElement, events: EngineEvents): ModelEngine {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.domElement.style.display = 'block'
  host.append(renderer.domElement)

  const scene = new THREE.Scene()
  const pmrem = new THREE.PMREMGenerator(renderer)
  const room = new RoomEnvironment()
  // Metals are black without surroundings to reflect.
  const environment = pmrem.fromScene(room, 0.04)
  scene.environment = environment.texture
  scene.environmentIntensity = 0.75
  release(room)
  pmrem.dispose()

  const key = new THREE.DirectionalLight(0xfff3e2, 1.6)
  key.position.set(1.4, 1.8, 1.6)
  scene.add(key)

  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.01, 100)
  const controls = new OrbitControls(camera, renderer.domElement)
  controls.enableDamping = true
  controls.dampingFactor = 0.08

  const gizmo = new TransformControls(camera, renderer.domElement)
  gizmo.setSpace('local')
  gizmo.setSize(0.8)
  const gizmoHelper = gizmo.getHelper()
  scene.add(gizmoHelper)

  const shared: Partial<Record<ModelShading, any>> = {}
  const outline = new THREE.BoxHelper(new THREE.Object3D(), 0xd97757)
  outline.visible = false
  scene.add(outline)

  let model: any = null
  let grid: any = null
  let gridOn = true
  let shading: ModelShading = 'textured'
  let selected: any = null
  let gizmoMode: ModelGizmo = 'none'
  let radius = 1
  let center = new THREE.Vector3()
  let frame = 0
  let visible = true
  let disposed = false
  let loads = 0

  const draw = () => {
    frame = 0

    if (disposed || !visible || document.hidden) {
      return
    }

    // `update` fires 'change' while damping or spinning, which asks for the
    // next frame; when the view rests, the loop ends by itself.
    controls.update()
    renderer.render(scene, camera)

    if (controls.autoRotate) {
      invalidate()
    }
  }

  function invalidate() {
    if (!frame && !disposed) {
      frame = requestAnimationFrame(draw)
    }
  }

  const named = (name: null | string) => {
    let found: any = null

    if (name && model) {
      model.traverse((node: any) => {
        if (!found && node.userData.name === name) {
          found = node
        }
      })
    }

    return found
  }

  const showSelection = () => {
    outline.visible = Boolean(selected)

    if (selected) {
      outline.setFromObject(selected)
    }

    if (selected && gizmoMode !== 'none') {
      gizmo.attach(selected)
      gizmo.setMode(gizmoMode)
    } else {
      gizmo.detach()
    }

    invalidate()
  }

  const read = (node: any): ObjectChange => {
    // Blender's XYZ order applies X first, which three calls ZYX.
    const { w, x, y, z } = node.quaternion
    const turned = new THREE.Euler().setFromQuaternion(new THREE.Quaternion(x, -z, y, w), 'ZYX')

    return {
      location: round(toBlender(node.position.toArray())),
      object: node.userData.name,
      rotation: round([turned.x, turned.y, turned.z].map(THREE.MathUtils.radToDeg) as Vec3),
      scale: round(swapUp(node.scale.toArray()))
    }
  }

  const paint = () => {
    model?.traverse((node: any) => {
      if (!node.isMesh) {
        return
      }

      if (shading === 'textured') {
        node.material = node.userData.original
      } else {
        shared[shading] ??=
          shading === 'wireframe'
            ? new THREE.MeshBasicMaterial({ color: 0x8a8a8a, wireframe: true })
            : shading === 'normals'
              ? new THREE.MeshNormalMaterial()
              : new THREE.MeshStandardMaterial({ color: 0xc9c5bd, roughness: 0.75, side: THREE.DoubleSide })
        node.material = shared[shading]
      }
    })
    invalidate()
  }

  const look = (view: ModelView) => {
    const half = THREE.MathUtils.degToRad(FOV / 2)
    const narrow = Math.min(half, Math.atan(Math.tan(half) * camera.aspect))
    const direction = new THREE.Vector3(...VIEWS[view]).normalize()
    controls.target.copy(center)
    camera.position.copy(center).addScaledVector(direction, (radius / Math.sin(narrow)) * 1.04)
    controls.update()
    invalidate()
  }

  const layGrid = () => {
    if (grid) {
      scene.remove(grid)
      grid.geometry.dispose()
      grid.material.dispose()
      grid = null
    }

    if (gridOn && model) {
      // Squares of 1, 10 cm, 1 m … whichever suits the model's size.
      const step = 10 ** Math.floor(Math.log10(radius))
      const count = Math.ceil((radius * 6) / step / 2) * 2
      grid = new THREE.GridHelper(count * step, count, 0x888888, 0x888888)
      grid.material.transparent = true
      grid.material.opacity = 0.22
      grid.material.depthWrite = false
      scene.add(grid)
    }

    invalidate()
  }

  const drop = () => {
    gizmo.detach()
    selected = null
    outline.visible = false

    if (model) {
      paintBack()
      scene.remove(model)
      release(model)
      model = null
    }
  }

  // Originals must be on the meshes before releasing, or they leak.
  const paintBack = () =>
    model.traverse((node: any) => {
      if (node.userData.original) {
        node.material = node.userData.original
      }
    })

  // A click selects; a drag turns the camera.
  let pressed: null | { x: number; y: number } = null

  const onDown = (event: PointerEvent) => {
    pressed = gizmo.axis ? null : { x: event.clientX, y: event.clientY }
  }

  const onUp = (event: PointerEvent) => {
    if (!pressed || !model || Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) > 4) {
      return
    }

    const box = renderer.domElement.getBoundingClientRect()
    const ray = new THREE.Raycaster()
    ray.setFromCamera(
      new THREE.Vector2(
        ((event.clientX - box.left) / box.width) * 2 - 1,
        1 - ((event.clientY - box.top) / box.height) * 2
      ),
      camera
    )
    let node = ray.intersectObject(model, true)[0]?.object ?? null

    while (node && !node.userData.name) {
      node = node.parent
    }

    events.onSelect(node?.userData.name ?? null)
  }

  const resize = () => {
    const { clientHeight, clientWidth } = host

    if (clientWidth && clientHeight) {
      camera.aspect = clientWidth / clientHeight
      camera.updateProjectionMatrix()
      renderer.setSize(clientWidth, clientHeight)
      // Same task as the resize, or the cleared canvas flashes.
      cancelAnimationFrame(frame)
      draw()
    }
  }

  const sizes = new ResizeObserver(resize)
  sizes.observe(host)

  const sight = new IntersectionObserver(entries => {
    visible = entries.some(entry => entry.isIntersecting)
    invalidate()
  })

  sight.observe(host)
  document.addEventListener('visibilitychange', invalidate)
  renderer.domElement.addEventListener('pointerdown', onDown)
  renderer.domElement.addEventListener('pointerup', onUp)
  controls.addEventListener('change', invalidate)
  gizmo.addEventListener('change', invalidate)
  gizmo.addEventListener('objectChange', () => outline.setFromObject(selected))
  gizmo.addEventListener('dragging-changed', (event: any) => {
    controls.enabled = !event.value

    if (!event.value && selected) {
      events.onChange(read(selected))
    }
  })

  return {
    camera: (): ModelCamera => ({
      fov: FOV,
      position: toBlender(camera.position.toArray()),
      target: toBlender(controls.target.toArray())
    }),
    dispose: () => {
      disposed = true
      loads++
      cancelAnimationFrame(frame)
      sizes.disconnect()
      sight.disconnect()
      document.removeEventListener('visibilitychange', invalidate)
      drop()
      gridOn = false
      layGrid()
      Object.values(shared).forEach(material => material.dispose())
      outline.dispose()
      gizmo.dispose()
      controls.dispose()
      environment.dispose()
      renderer.dispose()
      // Chromium keeps about 16 contexts per page and kills the oldest.
      renderer.forceContextLoss()
      renderer.domElement.remove()
    },
    frame: look,
    load: async (url, format) => {
      const mine = ++loads
      const loader = format === 'obj' ? new OBJLoader() : new GLTFLoader()
      const loaded: any = await loader.loadAsync(url)
      const next = loaded.scene ?? loaded

      if (mine !== loads) {
        release(next)

        return 0
      }

      const first = !model
      drop()
      model = next
      let triangles = 0

      model.traverse((node: any) => {
        node.userData.start = {
          position: node.position.clone(),
          quaternion: node.quaternion.clone(),
          scale: node.scale.clone()
        }

        if (node.isMesh) {
          triangles += (node.geometry.index?.count ?? node.geometry.attributes.position?.count ?? 0) / 3
          node.userData.original = node.material
        }
      })
      scene.add(model)

      const box = new THREE.Box3().setFromObject(model)
      const old = radius
      radius = Math.max(box.getSize(new THREE.Vector3()).length() / 2, 1e-3)
      center = box.getCenter(new THREE.Vector3())
      camera.near = radius / 100
      camera.far = radius * 200
      camera.updateProjectionMatrix()
      controls.minDistance = radius / 20
      controls.maxDistance = radius * 30
      paint()
      layGrid()

      // A new version of the same thing keeps the user's angle.
      if (first || radius > old * 1.6 || radius < old / 1.6) {
        look('hero')
      }

      return Math.round(triangles)
    },
    setChanges: changes => {
      if (!model) {
        return
      }

      const byName = new Map(changes.map(change => [change.object, change]))

      model.traverse((node: any) => {
        const { start } = node.userData

        if (!start || (node === gizmo.object && gizmo.dragging)) {
          return
        }

        const change = byName.get(node.userData.name)
        node.position.copy(start.position)
        node.quaternion.copy(start.quaternion)
        node.scale.copy(start.scale)

        if (change?.location) {
          node.position.set(...toViewer(change.location))
        }

        if (change?.rotation) {
          const [x, y, z] = change.rotation.map(THREE.MathUtils.degToRad)
          const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'ZYX'))
          node.quaternion.set(turn.x, turn.z, -turn.y, turn.w)
        }

        if (change?.scale) {
          node.scale.set(...swapUp(change.scale))
        }

        recolor(node, change?.material)
      })
      paint()
      showSelection()
    },
    setGizmo: next => {
      gizmoMode = next
      showSelection()
    },
    setGrid: on => {
      gridOn = on
      layGrid()
    },
    setSelected: name => {
      selected = named(name)
      showSelection()
    },
    setShading: next => {
      shading = next
      paint()
    },
    setSpin: on => {
      controls.autoRotate = on
      invalidate()
    },
    snapshot: () => {
      // The buffer is only readable in the task that drew it.
      gizmoHelper.visible = false
      const outlined = outline.visible
      outline.visible = false
      renderer.render(scene, camera)
      const image = renderer.domElement.toDataURL('image/png')
      gizmoHelper.visible = true
      outline.visible = outlined
      invalidate()

      return image
    }
  }
}

/** Repaint a node with a private copy of its material, or give the loaded one
 *  back. Copies share the loaded textures, so only the copy is disposed. */
function recolor(node: any, change: ObjectChange['material']): void {
  const meshes = node.isMesh ? [node] : node.children.filter((child: any) => child.isMesh && !child.userData.name)

  for (const mesh of meshes) {
    const data = mesh.userData

    if (data.loaded) {
      data.original.dispose()
      data.original = data.loaded
      data.loaded = null
    }

    if (!change || Array.isArray(data.original)) {
      continue
    }

    const copy = data.original.clone()
    data.loaded = data.original
    data.original = copy

    if (change.color) {
      copy.color.setRGB(...change.color)
      copy.map = null
    }

    if (change.roughness !== undefined) {
      copy.roughness = change.roughness
    }

    if (change.metallic !== undefined) {
      copy.metalness = change.metallic
    }

    if (change.alpha !== undefined) {
      copy.opacity = change.alpha
      copy.transparent = change.alpha < 1
    }

    if (change.emission !== undefined) {
      copy.emissive.copy(copy.color)
      copy.emissiveIntensity = change.emission
    }
  }
}
