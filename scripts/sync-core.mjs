// 把 agent-memory 的共享知识库核心同步到本包 core/，供发布包内使用。
// 用法：node scripts/sync-core.mjs [--check]
// 源目录优先取 AGENT_MEMORY_CORE_DIR，其次同级 ../agent-memory/scripts。
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const repo = path.resolve(here, '..')
const targetDir = path.join(repo, 'core')
const files = ['kb-core.mjs', 'kb-retrieval.mjs', 'kb-graph.mjs']
const candidates = [
  process.env.AGENT_MEMORY_CORE_DIR,
  path.resolve(repo, '../agent-memory/scripts'),
  'E:/agent-memory/scripts',
].filter(Boolean)
const srcDir = candidates.find((dir) => existsSync(path.join(dir, 'kb-core.mjs')))
if (!srcDir) throw new Error('未找到 agent-memory/scripts/kb-core.mjs，请设置 AGENT_MEMORY_CORE_DIR。')
const check = process.argv.includes('--check')
mkdirSync(targetDir, { recursive: true })
for (const name of files) {
  const source = path.join(srcDir, name)
  if (!existsSync(source)) throw new Error(`缺少共享核心文件：${source}`)
  const target = path.join(targetDir, name)
  if (check) {
    if (!existsSync(target) || !readFileSync(target).equals(readFileSync(source))) {
      throw new Error(`core/${name} 与共享核心不一致，请运行 node scripts/sync-core.mjs`)
    }
  } else {
    copyFileSync(source, target)
  }
}
console.log(JSON.stringify({ status: 'ok', mode: check ? 'check' : 'sync', source: srcDir, files }))
