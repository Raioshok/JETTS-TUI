import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

const loadStarmapGraph = vi.fn()
const notifyError = vi.fn()

vi.mock('@/jettstui', async original => ({
  ...(await original<object>()),
  getLearningNode: vi.fn(async () => {
    throw new Error('changed')
  })
}))
vi.mock('@/store/starmap', () => ({ evictStarmapNode: vi.fn(), loadStarmapGraph, resetStarmapGraph: vi.fn() }))
vi.mock('@/store/notifications', async original => ({ ...(await original<object>()), notifyError }))

afterEach(cleanup)

it('says why a node would not open and refreshes the graph', async () => {
  const { NodeContextMenu } = await import('./node-context-menu')
  const onClose = vi.fn()

  render(
    <NodeContextMenu
      onClose={onClose}
      onNodeRemoved={vi.fn()}
      target={{ id: 'memory:memory:0:x', kind: 'memory', label: 'Note', x: 0, y: 0 }}
    />
  )
  fireEvent.click(screen.getByRole('button', { name: /Edit memory/ }))

  await waitFor(() => expect(notifyError).toHaveBeenCalledWith(expect.any(Error), 'Note'))
  expect(onClose).toHaveBeenCalled()
  expect(loadStarmapGraph).toHaveBeenCalledWith(true)
})
