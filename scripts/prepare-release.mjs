import { existsSync, readFileSync, writeFileSync } from 'node:fs'

const oldName = '@local/dsh-knowledge-base'
const releaseName = '@sophiadata-ai/dsh-knowledge-base'
const manifest = JSON.parse(readFileSync('package.json', 'utf8'))
if (manifest.name !== oldName) throw new Error('Unexpected source package name')
if (process.env.GITHUB_REF_TYPE === 'tag' && process.env.GITHUB_REF_NAME !== `v${manifest.version}`) {
  throw new Error('Release tag does not match package version')
}
for (const file of ['core/kb-core.mjs', 'core/kb-retrieval.mjs', 'core/kb-graph.mjs']) {
  if (!existsSync(file)) throw new Error(`Missing bundled shared core file: ${file}`)
}
manifest.name = releaseName
delete manifest.private
manifest.publishConfig = { access: 'public', registry: 'https://registry.npmjs.org/' }
manifest.repository = { type: 'git', url: 'git+https://github.com/SophiaData/dsh-knowledge-base.git' }
writeFileSync('package.json', `${JSON.stringify(manifest, null, 2)}\n`)
for (const file of ['client.js', 'cordis.patch.yml']) {
  const content = readFileSync(file, 'utf8')
  if (!content.includes(oldName)) throw new Error(`Source package name missing from ${file}`)
  writeFileSync(file, content.replaceAll(oldName, releaseName), 'utf8')
}
