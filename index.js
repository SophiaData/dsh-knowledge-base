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

export const inject = ['typert']

export function apply(ctx, config) {
  // The host can reuse the module when reapplying an updated bundle.
  const manifest = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'))
  const execute = createKnowledge(config?.root || 'E:/agent-memory', manifest.version)
  const serverUrl = String(
    config?.kbServerUrl
    || process.env.KB_SERVER_URL
    || `http://127.0.0.1:${process.env.KB_SERVER_PORT || 17890}`,
  ).replace(/\/+$/, '')
  let queue = Promise.resolve(), closing
  ctx.effect(() => () => {
    // Cordis runs effect cleanups on plugin unload. Freeze admission, drain, then close once.
    closing ??= queue.then(() => undefined)
    return closing
  })
  async function memory(input) {
    const { state, operation, uid, revision } = input || {}
    const payload = { state, operation }
    if (uid !== undefined) payload.uid = uid
    if (revision !== undefined) payload.revision = revision
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 10_000)
    try {
      let response
      try {
        response = await fetch(`${serverUrl}/memory`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          signal: controller.signal,
        })
      } catch {
        return { error: '无法访问共享个人存储，请检查本机 kb-server 是否运行。' }
      }
      let data
      try { data = await response.json() } catch { return { error: '共享个人存储返回无法解析的响应。' } }
      if (!response.ok || (data && typeof data.error === 'string')) {
        return { error: (data && typeof data.error === 'string' && data.error) || '无法访问共享个人存储。' }
      }
      if (!data || typeof data !== 'object') return { error: '共享个人存储返回无效响应。' }
      return data
    } finally {
      clearTimeout(timer)
    }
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
