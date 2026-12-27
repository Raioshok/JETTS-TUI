import { PassThrough } from 'stream'

import { renderSync } from '@jetts-tui/ink'
import React from 'react'
import { describe, expect, it, vi } from 'vitest'

import { StartHeader } from '../components/branding.js'
import { footerItems, StatusFooter, type StatusFooterProps } from '../components/statusFooter.js'
import { indicatorFrame, workingLabel } from '../components/workingLine.js'
import { DEFAULT_THEME } from '../theme.js'
import type { McpServerStatus } from '../types.js'

const t = DEFAULT_THEME

const props = (over: Partial<StatusFooterProps> = {}): StatusFooterProps => ({
  bgCount: 0,
  busy: false,
  cols: 100,
  liveSessionCount: 1,
  status: 'ready',
  t,
  usage: { calls: 0, input: 0, output: 0, total: 0 },
  ...over
})

const context = { calls: 1, context_max: 1000, context_percent: 34, input: 1, output: 1, total: 2 }

const draw = async (node: React.ReactElement, columns = 100): Promise<string> => {
  const [stdout, stdin, stderr] = [new PassThrough(), new PassThrough(), new PassThrough()]
  let out = ''

  Object.assign(stdout, { columns, isTTY: false, rows: 20 })
  Object.assign(stdin, { isTTY: false })
  Object.assign(stderr, { isTTY: false })
  stdout.on('data', chunk => (out += chunk.toString()))

  const instance = renderSync(node, {
    patchConsole: false,
    stderr: stderr as unknown as NodeJS.WriteStream,
    stdin: stdin as unknown as NodeJS.ReadStream,
    stdout: stdout as unknown as NodeJS.WriteStream
  })

  await new Promise(resolve => setTimeout(resolve, 20))
  instance.unmount()
  instance.cleanup()

  // eslint-disable-next-line no-control-regex
  return out.replace(/\u001b\[[0-9;?]*[a-zA-Z]/g, '')
}

describe('status footer', () => {
  it('stays quiet when there is nothing to say', () => {
    expect(footerItems(props())).toEqual([])
  })

  it('warns by colour as the context fills', () => {
    const color = (pct: number) => footerItems(props({ usage: { ...context, context_percent: pct } }))[0]!.color

    expect([color(34), color(81), color(95)]).toEqual([t.color.muted, t.color.statusWarn, t.color.statusCritical])
  })

  it('counts sessions only when there is another one to switch to', () => {
    const onSessionCountClick = vi.fn()
    const [item] = footerItems(props({ liveSessionCount: 2, onSessionCountClick }))

    item!.onClick!()
    expect(item!.text).toBe('2 sessions')
    expect(onSessionCountClick).toHaveBeenCalledOnce()
  })

  it('drops the least important facts first and never wraps', async () => {
    const busy = props({ bgCount: 2, liveSessionCount: 3, usage: context })
    const wide = await draw(<StatusFooter {...busy} />)
    const narrow = await draw(<StatusFooter {...busy} cols={40} />, 40)

    expect(wide).toMatch(/2 background tasks\s+3 sessions\s+34% context/)
    expect(narrow).toContain('34% context')
    expect(narrow).not.toContain('background')
    expect(narrow.trim().split('\n')).toHaveLength(1)
  })

  it('shows a notice between turns, the work mode, and unfinished agents', async () => {
    const notice = { level: 'warn', text: 'credits are low' } as StatusFooterProps['notice']
    const agents = { ...context, active_subagents: 1 }

    expect(await draw(<StatusFooter {...props({ notice })} />)).toContain('credits are low')
    expect(await draw(<StatusFooter {...props({ busy: true, notice })} />)).not.toContain('credits are low')
    expect(await draw(<StatusFooter {...props({ workMode: 'plan' })} />)).toContain('plan mode')
    expect(await draw(<StatusFooter {...props({ workMode: 'bypass' })} />)).toContain('never asks')
    expect(await draw(<StatusFooter {...props({ usage: agents })} />)).toContain('resumes when the agents finish')
  })
})

describe('working line', () => {
  it('names the step in progress, else one verb for the whole turn', () => {
    expect(workingLabel('running…', 'run the tests', 5000)).toBe('Run the tests…')
    expect(workingLabel('running…', undefined, 5000)).toBe(workingLabel('running…', undefined, 5999))
    expect(workingLabel('interrupting…', 'run the tests', 5000)).toBe('Stopping…')
  })

  it('holds the first frame at time zero (reduced motion)', () => {
    expect(indicatorFrame('spark', 0)).toBe('·')
    expect(indicatorFrame('spark', 120)).not.toBe('·')
  })
})

describe('start header', () => {
  const mcp = (name: string, over: Partial<McpServerStatus>): McpServerStatus => ({
    connected: false,
    name,
    tools: 0,
    transport: 'http',
    ...over
  })

  const header = (mcp_servers: McpServerStatus[]) =>
    draw(<StartHeader cwd="~/code" info={{ mcp_servers, model: 'test-model', skills: {}, tools: {} }} t={t} />)

  it('names only MCP servers that failed, not disabled or starting ones', async () => {
    const out = await header([
      mcp('good', { connected: true, status: 'connected' }),
      mcp('off', { disabled: true, status: 'disabled' }),
      mcp('soon', { status: 'connecting' }),
      mcp('broken', { status: 'failed' })
    ])

    expect(out).toContain('MCP not connected: broken.')
    expect(await header([mcp('off', { disabled: true })])).not.toContain('MCP')
  })
})
