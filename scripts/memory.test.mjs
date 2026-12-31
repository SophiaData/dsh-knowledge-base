import {test} from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import {apply} from '../index.js'
import {createKnowledge} from '../knowledge.js'

function createMemoryStub({ onRequest } = {}) {
  const states = {}
  const events = []
  const server = http.createServer(async (req, res) => {
    const reply = (status, payload) => {
      res.writeHead(status, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(payload))
    }
    try {
      if (req.method !== 'POST' || req.url !== '/memory') return reply(404, { error: '未找到接口。' })
      let body = ''
      for await (const chunk of req) body += chunk
      const input = JSON.parse(body || '{}')
      events.push(input.operation)
      if (onRequest) await onRequest(input, events)
      const { state, operation, uid, revision } = input
      if (!['formal', 'pending', 'archived'].includes(state)) return reply(400, { error: '无效状态' })
      const section = states[state] ?? { favorites: [], recent: [] }
      if (operation === 'load') return reply(200, structuredClone(section))
      const hex = /^[0-9a-f]{64}$/
      if (!['open', 'save', 'unsave'].includes(operation) || !hex.test(uid ?? '') || !hex.test(revision ?? '')) {
        return reply(400, { error: '无效引用' })
      }
      const field = operation === 'open' ? 'recent' : 'favorites'
      const rows = section[field].filter((row) => row.uid !== uid)
      if (operation !== 'unsave') rows.unshift({ uid, revision })
      if (field === 'recent') rows.splice(50)
      if (field === 'favorites' && rows.length > 500) return reply(400, { error: '收藏已达上限（500）' })
      const next = { ...section, [field]: rows }
      states[state] = next
      reply(200, structuredClone(next))
    } catch {
      reply(500, { error: 'stub error' })
    }
  })
  return { server, events, states }
}
async function listen(server) {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  return server.address().port
}
async function closeServer(server) {
  await new Promise((resolve) => {
    server.close(resolve)
    server.closeAllConnections?.()
  })
}
function makePlugin(port) {
  let service, dispose
  apply({
    effect: (cb) => { dispose = cb() },
    provide: (_name, s) => { service = s },
    typert: { register() {} },
  }, { root: '.', kbServerUrl: `http://127.0.0.1:${port}` })
  return {
    query: (input) => service.query('memory', JSON.stringify(input)),
    dispose: () => dispose(),
  }
}

test('memory proxies shared kb-server /memory: serialize, scope, deduplicate, forget and limits', async () => {
  const stub = createMemoryStub()
  const port = await listen(stub.server)
  try {
    const { query, dispose } = makePlugin(port)
    const run = (operation, state = 'formal', uid = 'a'.repeat(64)) => query({ operation, state, uid, revision: 'b'.repeat(64) })
    await Promise.all([run('save'), run('save'), run('open')])
    assert.deepEqual(stub.events, ['save', 'save', 'open'])
    assert.equal((await run('load')).favorites.length, 1)
    assert.equal((await run('load', 'pending')).favorites.length, 0)
    assert.equal((await run('unsave')).favorites.length, 0)
    assert.ok((await run('save', 'formal', 'invalid')).error)
    for (let i = 0; i < 52; i++) await run('open', 'formal', String(i).padStart(64, '0'))
    const recent = (await run('load')).recent
    assert.equal(recent.length, 50)
    assert.deepEqual(Object.keys(recent[0]), ['uid', 'revision'])
    await dispose()
  } finally {
    await closeServer(stub.server)
  }
})

test('invalid graph filters and reference IDs are rejected', async () => {
  const api = createKnowledge('.', 'test')
  for (const input of [{ state: 'pending' }, { domain: 'constructor' }, { offset: -1 }]) assert.ok((await api('graph', input)).error)
  assert.ok((await api('resolve', { state: 'formal', refs: ['invalid'] })).error)
})

test('every order and marketing evidence line resolves in the configured library', { skip: !process.env.KB_TEST_ROOT }, async () => {
  const api = createKnowledge(process.env.KB_TEST_ROOT, 'test')
  for (const domain of ['ord', 'mkt']) {
    let offset = 0, count = 0, total, group
    const ids = new Set(), tables = new Set()
    do {
      const page = await api('graph', { domain, offset }); assert.ok(page.results)
      total = page.total; group = page.overview.find((x) => x.code === domain)
      for (const row of page.results) {
        const doc = await api('read', row); assert.ok(doc.text)
        const line = doc.text.split('\n')[row.line - doc.startLine].toLowerCase()
        assert.ok(line.includes(row.name.split('.').at(-1)))
        ids.add(row.uid); if (row.relation === 'table') tables.add(row.name); count++
      }
      offset = page.nextOffset
    } while (offset != null)
    assert.ok(count > 0); assert.equal(count, total); assert.equal(ids.size, group.sections); assert.equal(tables.size, group.tables)
    const refs = [...ids].slice(0, 20)
    assert.deepEqual((await api('resolve', { state: 'formal', refs })).results.map((r) => r.uid), refs)
    console.log(domain, { count, sections: ids.size, tables: tables.size })
  }
})

test('dispose drains accepted requests once and rejects late arrivals', async () => {
  let release, entered
  const started = new Promise((resolve) => { entered = resolve })
  const hold = new Promise((resolve) => { release = resolve })
  const stub = createMemoryStub({
    onRequest: async (input) => {
      if (input.operation === 'save') {
        entered()
        await hold
      }
    },
  })
  const port = await listen(stub.server)
  try {
    const { query, dispose } = makePlugin(port)
    const save = () => query({ state: 'formal', operation: 'save', uid: '1'.repeat(64), revision: '2'.repeat(64) })
    const first = save()
    await started
    const queued = save()
    const drain = dispose()
    const late = save()
    release()
    await drain
    await dispose()
    assert.ok((await late).error)
    assert.ok((await save()).error)
    assert.equal((await first).favorites.length, 1)
    assert.equal((await queued).favorites.length, 1)
    assert.deepEqual(stub.events, ['save', 'save'])
  } finally {
    await closeServer(stub.server)
  }
})

test('memory reports unavailable kb-server instead of falling back to local storage', async () => {
  const stub = createMemoryStub()
  const port = await listen(stub.server)
  await closeServer(stub.server)
  const { query, dispose } = makePlugin(port)
  try {
    const result = await query({ state: 'formal', operation: 'load' })
    assert.match(result.error, /kb-server/)
  } finally {
    await dispose()
  }
})
