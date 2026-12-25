import type { Vec3 } from './types'

// glTF is y-up, Blender is z-up: (x, y, z) in Blender is (x, z, -y) here.
export const toViewer = ([x, y, z]: Vec3): Vec3 => [x, z, -y]
export const toBlender = ([x, y, z]: Vec3): Vec3 => [x, -z, y]
/** Sizes have no sign to flip. */
export const swapUp = ([x, y, z]: Vec3): Vec3 => [x, z, y]

export const round = (values: Vec3): Vec3 => values.map(value => Math.round(value * 1e4) / 1e4) as Vec3
