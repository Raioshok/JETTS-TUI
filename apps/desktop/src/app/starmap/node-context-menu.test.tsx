import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import { I18nProvider } from '@/i18n'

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

it('shows the menu and its confirm dialogs in the app language', async () => {
  const { NodeContextMenu } = await import('./node-context-menu')
  const props = { onClose: vi.fn(), onNodeRemoved: vi.fn() }

  for (const [kind, action, title] of [
    ['memory', 'Excluir memória', 'Excluir Note?'],
    ['skill', 'Arquivar habilidade', 'Arquivar Note?']
  ] as const) {
    render(
      <I18nProvider configClient={null} initialLocale="pt">
        <NodeContextMenu {...props} target={{ id: kind, kind, label: 'Note', x: 0, y: 0 }} />
      </I18nProvider>
    )
    fireEvent.click(screen.getByRole('button', { name: action }))
    expect(await screen.findByText(title)).toBeTruthy()
    cleanup()
  }
})
