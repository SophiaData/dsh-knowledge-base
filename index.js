import { readFileSync } from 'node:fs'
import { createKnowledge } from './knowledge.js'

const manifest = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'))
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
  const execute = createKnowledge(config?.root || 'E:/agent-memory', manifest.version)
  const service = {
    async query(action, payload) {
      let input
      try { input = JSON.parse(payload) } catch { return { error: '无法读取请求。' } }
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
