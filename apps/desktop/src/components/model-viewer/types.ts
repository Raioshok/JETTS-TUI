/** Values are Blender's: metres, z up, degrees, linear colour. */
export interface ObjectChange {
  location?: Vec3
  material?: { alpha?: number; color?: Vec3; emission?: number; metallic?: number; roughness?: number }
  object: string
  rotation?: Vec3
  scale?: Vec3
}

export type Vec3 = [number, number, number]
export type ModelShading = 'clay' | 'normals' | 'textured' | 'wireframe'
export type ModelView = 'back' | 'front' | 'hero' | 'side' | 'top'
export type ModelGizmo = 'none' | 'rotate' | 'scale' | 'translate'

export interface ModelCamera {
  fov: number
  position: Vec3
  target: Vec3
}

export interface ModelViewerHandle {
  camera: () => ModelCamera
  frame: (view: ModelView) => void
  snapshot: () => string
}

export interface ModelViewerProps {
  /** Unsaved edits, drawn over the loaded model. */
  changes?: readonly ObjectChange[]
  format?: string
  gizmo?: ModelGizmo
  grid?: boolean
  /** Wheel zoom only while the user is working in the picture (chat cards
   *  must not swallow the transcript's scroll). */
  guardWheel?: boolean
  onChange?: (change: ObjectChange) => void
  onError?: (message: string) => void
  onReady?: (triangles: number) => void
  onSelect?: (object: null | string) => void
  selected?: null | string
  shading?: ModelShading
  spin?: boolean
  url: string
}
