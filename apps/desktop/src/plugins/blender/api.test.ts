import { describe, expect, it } from 'vitest'

import { formatSize, fromHex, mergeEdit, readLink, toHex } from './api'

describe('Blender studio helpers', () => {
  it('opens the project behind a chat model, and imports files that have none', () => {
    const link = (path: string) => readLink(`#/blender?${new URLSearchParams({ path })}`)

    expect(link('C:\\models\\projects\\lamp-1a\\lamp-1a~v3.glb')).toEqual({ file: 'lamp-1a~v3.glb', project: 'lamp-1a' })
    expect(link('C:/old/chair.glb')).toEqual({ path: 'C:/old/chair.glb' })
    expect(readLink('#/blender?project=lamp-1a')).toEqual({ project: 'lamp-1a' })
    expect(readLink('#/bots?project=lamp-1a')).toEqual({})
  })

  it('merges edits per object without losing earlier material changes', () => {
    const first = mergeEdit([], { material: { roughness: 0.2 }, object: 'Seat' })
    const second = mergeEdit(first, { material: { metallic: 1 }, object: 'Seat', scale: [2, 1, 1] })

    expect(second).toEqual([{ material: { metallic: 1, roughness: 0.2 }, object: 'Seat', scale: [2, 1, 1] }])
  })

  it('round-trips colours between the picker and Blender', () => {
    for (const hex of ['#000000', '#d97757', '#ffffff']) {
      expect(toHex(fromHex(hex))).toBe(hex)
    }
  })

  it('shows sizes in a sensible unit', () => {
    expect(formatSize([0.4715, 0.1854, 0.4172])).toBe('47.1 × 18.5 × 41.7 cm')
    expect(formatSize([2, 1.5, 0.9])).toBe('2 × 1.5 × 0.9 m')
  })
})
