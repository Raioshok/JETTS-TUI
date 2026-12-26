import { PassThrough } from 'stream'

import { renderSync } from '@jetts-tui/ink'
import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { APPROVAL_SETTLE_MS, ApprovalPrompt } from '../components/prompts.js'
import { DEFAULT_THEME } from '../theme.js'
import type { ApprovalReq } from '../types.js'

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
const pause = () => sleep(APPROVAL_SETTLE_MS + 300)
const DOWN = '\u001b[B'

let unmount = () => {}

const open = (command = 'rm -rf build') => {
  const [stdout, stdin, stderr] = [new PassThrough(), new PassThrough(), new PassThrough()]
  const onChoice = vi.fn()

  Object.assign(stdout, { columns: 80, isTTY: false, rows: 24 })
  Object.assign(stdin, { isTTY: true, ref: () => {}, setRawMode: () => {}, unref: () => {} })
  Object.assign(stderr, { isTTY: false })
  stdout.resume()

  const node = (req: ApprovalReq) => <ApprovalPrompt onChoice={onChoice} req={req} t={DEFAULT_THEME} />

  const instance = renderSync(node({ command, description: '' }), {
    patchConsole: false,
    stderr: stderr as unknown as NodeJS.WriteStream,
    stdin: stdin as unknown as NodeJS.ReadStream,
    stdout: stdout as unknown as NodeJS.WriteStream
  })

  unmount = () => {
    instance.unmount()
    instance.cleanup()
  }

  return {
    onChoice,
    press: async (key: string) => {
      stdin.write(key)
      await sleep(40)
    },
    replace: (next: string) => instance.rerender(node({ command: next, description: '' }))
  }
}

afterEach(() => unmount())

describe('approval box opening while the person types', () => {
  it('ignores a digit and Enter until the keyboard pauses, then answers', async () => {
    const box = open()

    await box.press('3')
    await box.press('\r')
    expect(box.onChoice).not.toHaveBeenCalled()

    await pause()
    await box.press('3')
    expect(box.onChoice.mock.calls).toEqual([['always']])
  })

  it('lets Esc say no straight away', async () => {
    const box = open()

    await box.press('\u001b')
    await vi.waitFor(() => expect(box.onChoice.mock.calls).toEqual([['deny']]))
  })

  it('starts over when another command takes its place', async () => {
    const box = open()

    await pause()
    await box.press(DOWN)
    await box.press(DOWN)
    box.replace('git push --force')
    await box.press('\r')
    expect(box.onChoice).not.toHaveBeenCalled()

    await pause()
    await box.press('\r')
    expect(box.onChoice.mock.calls).toEqual([['once']])
  })
})
