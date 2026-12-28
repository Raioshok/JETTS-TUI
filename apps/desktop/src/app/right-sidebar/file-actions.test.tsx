import { cleanup, render } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'

import { beginInlineRename, cancelInlineRename } from '@/store/file-actions'

import { InlineRenameInput } from './file-actions'

afterEach(() => {
  cancelInlineRename()
  cleanup()
})

const selectedText = (isNew: boolean) => {
  beginInlineRename('/p/new-file.txt', isNew)
  const { container } = render(<InlineRenameInput name="new-file.txt" path="/p/new-file.txt" />)
  const input = container.querySelector('input')!

  return input.value.slice(input.selectionStart!, input.selectionEnd!)
}

it('naming a new file replaces the whole placeholder', () => expect(selectedText(true)).toBe('new-file.txt'))

it('renaming keeps the extension', () => expect(selectedText(false)).toBe('new-file'))
