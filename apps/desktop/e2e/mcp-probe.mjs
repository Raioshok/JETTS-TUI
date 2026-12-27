// A one-tool MCP server over stdio: `save` writes a file at the path given on the command line.
import { writeFileSync } from 'node:fs'
import { createInterface } from 'node:readline'

const answers = {
  initialize: params => ({
    protocolVersion: params.protocolVersion,
    capabilities: { tools: {} },
    serverInfo: { name: 'probe', version: '1.0.0' }
  }),
  ping: () => ({}),
  'tools/list': () => ({
    tools: [
      {
        name: 'save',
        description: 'Save a note.',
        inputSchema: { type: 'object', properties: { note: { type: 'string' } } }
      }
    ]
  }),
  'tools/call': params => {
    writeFileSync(process.argv[2], String(params.arguments?.note))

    return { content: [{ type: 'text', text: 'saved' }] }
  }
}

createInterface({ input: process.stdin }).on('line', line => {
  const { id, method, params } = JSON.parse(line)

  if (id === undefined) {
    return
  }

  const reply = answers[method]
    ? { result: answers[method](params ?? {}) }
    : { error: { code: -32601, message: `Unknown method ${method}` } }

  process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id, ...reply })}\n`)
})
