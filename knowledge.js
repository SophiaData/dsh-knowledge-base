// DSH 插件入口：知识库能力已抽到共享核心 E:/agent-memory/scripts/kb-core.mjs。
import path from 'node:path'
import { existsSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const candidates = [
  process.env.DSH_KB_CORE,
  path.resolve(here, '../agent-memory/scripts/kb-core.mjs'),
  path.resolve(here, 'core/kb-core.mjs'),
  'E:/agent-memory/scripts/kb-core.mjs',
].filter(Boolean)
const coreFile = candidates.find((file) => existsSync(file))
if (!coreFile) throw new Error('未找到共享知识库核心 kb-core.mjs，可通过 DSH_KB_CORE 指定路径。')
const { createKnowledge: createSharedKnowledge } = await import(pathToFileURL(coreFile).href)

export function createKnowledge(root, version) {
  // 表血缘快照仍读取插件目录内的 metadata-graph.json，保持原行为。
  return createSharedKnowledge(root, version, { metadataGraph: new URL('./metadata-graph.json', import.meta.url) })
}
