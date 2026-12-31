import { createHash } from 'node:crypto'
import path from 'node:path'
import { readFileSync } from 'node:fs'
import { createKnowledge } from './knowledge.js'

const stringCodec = {
  mode: 'strict', typeSymbol: 'string',
  create: () => ({ parse(value) {
    if (typeof value !== 'string' || value.length > 4096) throw new TypeError('Expected a bounded string')
    return value
  } }),
}
const descriptor = {
  id: 'knowledgeBase/query', service: 'knowledgeBase', namespace: 'knowledgeBase', method: 'query',
  invocation: { kind: 'direct' },
  parameters: ['action', 'payload'].map(name => ({ name, wire: name, source: 'json', codec: stringCodec })),
  result: { mode: 'strict', typeSymbol: 'object', create: () => ({ parse: value => value }) },
}

export const inject = ['typert','storage']

export function apply(ctx, config) {
  // The host can reuse the module when reapplying an updated bundle.
  const manifest = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'))
  const execute = createKnowledge(config?.root || 'E:/agent-memory', manifest.version)
  const unitKey = 'knowledge_' + createHash('sha256').update(path.resolve(config?.root || 'E:/agent-memory')).digest('hex').slice(0,20)
  let unit, queue = Promise.resolve(), closing
  ctx.effect(() => () => {
    // Cordis runs effect cleanups on plugin unload. Freeze admission, drain, then close once.
    closing ??= queue.then(() => unit?.close())
    return closing
  })
  async function openUnit() {
    const backend = ctx.storage.backend.get('json')
    const descriptor = { name:unitKey, version:1, tables:[], hasGlobal:true, layout:'single' }
    try { return await backend.kv.open(descriptor) }
    catch (error) {
      // Older releases used a non-firing dispose listener. While that instance is still in this backend, reuse its sole handle.
      const legacy = /already open/.test(String(error?.message)) ? backend.open?.get?.(unitKey) : undefined
      if (!legacy) throw error
      return legacy
    }
  }
  async function memory(input) {
    const { state, operation, uid, revision } = input || {}
    if (!['formal','pending','archived'].includes(state)) return { error: '无效状态' }
    unit ??= await openUnit()
    const data = (await unit.loadAll()).global ?? {}
    const section = data[state] ?? { favorites:[], recent:[] }
    if (operation === 'load') return section
    if (!['open','save','unsave'].includes(operation) || ![uid,revision].every(s => typeof s==='string' && /^[0-9a-f]{64}$/.test(s))) return { error:'无效引用' }
    const field = operation === 'open' ? 'recent' : 'favorites'
    const rows = section[field].filter(row => row.uid !== uid)
    if (operation !== 'unsave') rows.unshift({uid,revision})
    if (field === 'recent') rows.splice(50)
    if (rows.length > 500) return {error:'收藏已达上限（500）'}
    const next = {...section,[field]:rows}
    await unit.setGlobal({...data,[state]:next})
    return next
  }
  const service = {
    async query(action, payload) {
      let input
      try { input = JSON.parse(payload) } catch { return { error: '无法读取请求。' } }
      if (action === 'memory') {
        if (closing) return {error:'个人存储正在关闭。'}
        queue = queue.then(() => memory(input)).catch(() => ({error:'无法访问当前配置的个人存储。'}))
        return queue
      }
      return execute(action, input)
    },
  }
  Object.defineProperty(service, 'typertRemote', {
    value: { service, serviceKey: 'knowledgeBase', namespace: 'knowledgeBase' },
  })
  ctx.provide('knowledgeBase', service)
  ctx.typert.register({
    package: manifest.name, face: 'host', schemas: [],
    model: { services: [], events: [], objects: [] }, invocations: [descriptor],
  })
}
