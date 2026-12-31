// 数仓知识库共享核心：DSH 插件、kb.mjs / kb-mcp.mjs 与 kb-server.mjs 共用。
import { createHash } from 'node:crypto'
import { gzip } from 'node:zlib'
import { promisify } from 'node:util'
import { existsSync } from 'node:fs'
import { lstat, readFile, readdir, realpath } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { searchKnowledge } from './kb-retrieval.mjs'
import { boostWithGraph } from './kb-graph.mjs'

export { searchKnowledge }
export { KnowledgeDriftError } from './kb-retrieval.mjs'

const compress = promisify(gzip)
const maxBytes = 2 * 1024 * 1024
const pageSize = 20
const excluded = /(?:^|[-_. ])(?:archives?|archived|backups?|examples?|candidates?|reviews?|logs?|task-log|pitfalls-harness)(?:$|[-_. ])/i
const privateLine = /(?:authorization\s*:\s*\S|\b(?:bearer|basic)\s+[A-Za-z0-9+/_.=\-]{8,}|\b(?:cookie|set-cookie)\s*[:=]\s*\S|(?:api[_ -]?key|access[_ -]?key(?:[_ -]?(?:id|secret))?|secret|password|passwd|token|口令|密码|密钥)\s*["'`]*\s*[:=：]\s*\S|\b(?:AKIA|LTAI)[A-Za-z0-9]{12,}|\bsk-[A-Za-z0-9_-]{16,}|https?:\/\/[^\s/@]+:[^\s/@]+@)/i

function sectionAt(lines, index) {
  let fence = ''
  let start = 0
  for (let i = 0; i < lines.length; i++) {
    const marker = lines[i].match(/^ {0,3}(`{3,}|~{3,})(.*)$/)
    if (marker) {
      if (!fence) fence = marker[1]
      else if (marker[1][0] === fence[0] && marker[1].length >= fence.length && !marker[2].trim()) fence = ''
      continue
    }
    if (fence || !/^ {0,3}(?:#{1,6}\s+|§ \[(?:table|preference|env|pitfall)\])/.test(lines[i])) continue
    if (i > index) return [start, i]
    start = i
  }
  return [start, lines.length]
}

function redactLines(lines) {
  let privateKey = false
  return lines.map((line) => {
    if (/-----BEGIN .*PRIVATE KEY-----/.test(line)) privateKey = true
    const hidden = privateKey || privateLine.test(line)
    if (/-----END .*PRIVATE KEY-----/.test(line)) privateKey = false
    return hidden ? '[敏感内容已隐藏]' : line
  })
}

function typeOf(hit) {
  if (hit.kind === 'table') return 'table'
  if (hit.kind === 'pitfall' || /\bPIT-\d/i.test(hit.title)) return 'incident'
  if (hit.path.startsWith('knowledge/standards/')) return 'rule'
  return 'guide'
}

async function safeFile(base, relative) {
  let target = base
  for (const part of relative.split('/')) {
    if (!part || part === '.' || part === '..' || /[:\\]/.test(part)) return null
    target = path.join(target, part)
    const stat = await lstat(target)
    if (stat.isSymbolicLink() || (stat.isFile() && (stat.nlink !== 1 || stat.size > maxBytes))) return null
  }
  const actual = await realpath(target)
  const rel = path.relative(base, actual)
  if (rel.startsWith('..') || path.isAbsolute(rel)) return null
  return target
}

async function listFiles(base, state) {
  const result = []
  async function walk(relative, recursive, archive = false) {
    let dir
    try { dir = await safeFile(base, relative) } catch (e) { if (e.code === 'ENOENT') return; throw e }
    if (!dir) return
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      if (entry.isSymbolicLink()) continue
      if (!archive && (excluded.test(entry.name) || /归档|备份|候选|审核|日志/.test(entry.name) || entry.name === 'pitfalls-archive.md')) continue
      const file = `${relative}/${entry.name}`
      if (entry.isDirectory() && recursive) await walk(file, true, archive)
      else if (entry.isFile() && entry.name.endsWith('.md')) result.push(file)
    }
  }
  if (state === 'formal') {
    result.push('knowledge/boot.md', 'knowledge/index.md', 'knowledge/README.md')
    await walk('knowledge/agents', false)
    await walk('knowledge/skills', false)
    await walk('knowledge/standards', true)
  } else {
    await walk('inbox', false, true)
  }
  return result.sort((a,b) => a.localeCompare(b, 'en'))
}

function headings(lines) {
  let fence = ''
  const found = []
  for (let i = 0; i < lines.length; i++) {
    const marker = lines[i].match(/^ {0,3}(`{3,}|~{3,})(.*)$/)
    if (marker) {
      if (!fence) fence = marker[1]
      else if (marker[1][0] === fence[0] && marker[1].length >= fence.length && !marker[2].trim()) fence = ''
      continue
    }
    if (fence) continue
    const card = lines[i].match(/^§ \[(table|preference|env|pitfall)\]\s*(.*)$/)
    const heading = lines[i].match(/^ {0,3}#{1,6}\s+(.+?)\s*#*\s*$/)
    if (card) found.push({ start: i, title: (card[2].split(/[。！？；;]/,1)[0]).slice(0,200), kind: card[1] })
    else if (heading) found.push({ start: i, title: heading[1] })
  }
  if (!found.length) found.push({ start: 0, title: '文件说明' })
  return found
}

const domains = { ord: '订单域', mkt: '营销域', fin: '账务域', gds: '物品域', svc: '服务域', evt: '事件域', scm: '供应链', pty: '参与人', pub: '公共域' }
const digest = value => createHash('sha256').update(value).digest('hex')
// Qualified references and catalog rows are evidence, not a claim of production lineage.
function collectFacts(index, hit, lines, start, end) {
  for (let i = start; i < end; i++) {
    const line = lines[i]
    const cell = line.match(/^\s*\|\s*`?([a-z][\w]+)`?\s*\|\s*MaxCompute\s*\|\s*([a-z][\w]*)\s*\|/i)
    const facts = new Map()
    for (const m of line.matchAll(/\b(?:([a-z][\w]*)\.)?((?:tb_)?(?:ods|dwd|dim|dws|dmr|ads|dwt|dwm|dwsum)_([a-z]{3})_[a-z0-9_]+)\b/gi)) {
      const code = m[3].toLowerCase()
      if (!Object.hasOwn(domains, code)) continue
      const project = m[1] || (cell?.[1] === m[2] ? cell[2] : '')
      const table = (project ? project + '.' : '') + m[2]
      facts.set(table.toLowerCase(), code)
    }
    for (const [code, word] of Object.entries(domains)) if (line.includes(word)) facts.set(word, code)
    for (const [name, code] of facts) {
      const group = index.get(code)
      if (!group.has(name)) group.set(name, new Map())
      const evidence = group.get(name)
      if (!evidence.has(hit.uid)) evidence.set(hit.uid, { ...hit, line: i+1, end_line: i+1, snippet: name })
    }
  }
}

function projectGraph(index, domain, query, offset, expose) {
  const overview = [...index].map(([code, group]) => ({ code, label: domains[code],
    tables: group.size - Number(group.has(domains[code])),
    sections: new Set([...group.values()].flatMap(rows => [...rows.keys()])).size }))
  const rows = []
  for (const [name, matches] of index.get(domain)) {
    for (const hit of matches.values()) {
      if (!query.every(q => [name,hit.path,hit.title].join(' ').normalize('NFKC').toLowerCase().includes(q))) continue
      rows.push({ name, hit })
    }
  }
  const results = rows.slice(offset,offset+12).map(({ name, hit }) => ({ ...expose(hit), name, domain,
    relation: name === domains[domain] ? 'mention' : 'table' }))
  return { overview, results, total: rows.length, offset, nextOffset: offset+12 < rows.length ? offset+12 : null }
}

/** 递归放宽搜索与图谱邻接加权（供 kb.mjs / kb-mcp.mjs / kb-server.mjs 共用）。 */
export async function recallKnowledge(root, query, { limit = 5, buildIfMissing = true } = {}) {
  const searched = await searchKnowledge(root, query, { limit })
  // attach temporary scores via re-search internals: use order as base, then graph boost
  const ranked = searched.results.map((r, i) => ({ ...r, _rank: searched.results.length - i }))
  const { hits, graph } = boostWithGraph(root, ranked, { neighborBonus: 8, limitNeighbors: Math.max(3, limit), buildIfMissing })
  hits.sort((a, b) => (b.graph_bonus - a.graph_bonus) || (b._rank - a._rank) || a.path.localeCompare(b.path, 'en'))
  return {
    query: searched.query,
    mode: 'recall',
    results: hits.slice(0, limit).map(({ _rank, graph_bonus, ...rest }) => ({ ...rest, graph_bonus })),
    graph_neighbors: graph,
    excluded_scope: searched.excluded_scope,
  }
}

export function resolveMetadataGraphFile(root, options = {}) {
  const base = path.resolve(root)
  const configured = options?.metadataGraph
  if (configured) return configured instanceof URL ? configured : path.resolve(String(configured))
  const scriptDir = path.dirname(fileURLToPath(import.meta.url))
  const candidates = [
    process.env.KB_METADATA_GRAPH ? path.resolve(process.env.KB_METADATA_GRAPH) : null,
    path.join(base, 'metadata-graph.json'),
    path.join(scriptDir, 'metadata-graph.json'),
    path.resolve(base, '..', 'dsh-knowledge-base', 'metadata-graph.json'),
  ].filter(Boolean)
  return candidates.find((candidate) => existsSync(candidate)) ?? path.join(scriptDir, 'metadata-graph.json')
}

export function createKnowledge(root, version, options = {}) {
  const base = path.resolve(root)
  const graphFile = resolveMetadataGraphFile(base, options)
  const hits = new Map()
  let repository
  let activeSearches = 0

  function expose(hit) {
    const key = JSON.stringify([hit.path, hit.line])
    hits.delete(key)
    hits.set(key, hit)
    if (hits.size > 2000) hits.delete(hits.keys().next().value)
    return { uid: hit.uid, revision: hit.revision, path: hit.path, line: hit.line, endLine: hit.end_line, title: hit.title, snippet: hit.snippet, type: typeOf(hit), ...(hit.status ? {status:hit.status} : {}) }
  }

  async function list(state, query, offset, type = 'all', domain, refs) {
    if (!['all', 'rule', 'table', 'incident', 'guide'].includes(type)) return { error: '无效的知识分类。' }
    if (!['formal','pending','archived'].includes(state) || typeof query !== 'string' || query.length > 300 || /[\p{Cc}\p{Cf}]/u.test(query) || privateLine.test(query) || !Number.isInteger(offset) || offset < 0) return {error:'无效的列表查询。'}
    if (domain !== undefined && (state !== 'formal' || typeof domain !== 'string' || !Object.hasOwn(domains, domain))) return {error:'无效的主题域。'}
    if (refs !== undefined && (!Array.isArray(refs) || refs.length > 55 || refs.some(id => typeof id !== 'string' || !/^[a-f0-9]{64}$/.test(id)))) return {error:'无效的记忆引用。'}
    if (activeSearches >= 4) return {error:'查询较多，请稍后重试。'}
    activeSearches++
    try {
      const all = []
      const index = domain ? new Map(Object.keys(domains).map(code => [code,new Map()])) : null
      const rootStat = await lstat(base)
      if (!rootStat.isDirectory() || rootStat.isSymbolicLink() || path.relative(base, await realpath(base))) throw new Error('invalid root')
      const terms = query.trim().normalize('NFKC').toLowerCase().split(/\s+/).filter(Boolean)
      for (const relative of await listFiles(base, state)) {
        let target
        try { target = await safeFile(base, relative) } catch (e) { if(e.code==='ENOENT') continue; throw e }
        if (!target) continue
        const bytes = await readFile(target)
        if (bytes.length > maxBytes) continue
        const sha256 = createHash('sha256').update(bytes).digest('hex')
        const lines = redactLines(bytes.toString('utf8').replace(/^\uFEFF/, '').split(/\r?\n/))
        if (state !== 'formal') {
          if (lines[0] !== '---') continue
          const end = lines.indexOf('---',1)
          if (end < 0 || end > 50) continue
          const front = lines.slice(1,end)
          const status = front.find(x=>/^status:\s*/.test(x))?.replace(/^status:\s*/,'').trim()
          if (state === 'pending' ? status !== 'new' : !['merged','rejected'].includes(status)) continue
          let title = front.find(x=>/^title:\s*/.test(x))?.replace(/^title:\s*/,'') || path.basename(relative)
          try { title = JSON.parse(title) } catch { /* legacy plain title */ }
          if (typeof title !== 'string') title = path.basename(relative)
          const body = lines.slice(end+1).join('\n')
          if (!terms.every(x=>`${title}\n${body}`.normalize('NFKC').toLowerCase().includes(x))) continue
          all.push({uid:digest(relative),revision:sha256,path:relative,line:end+2,end_line:end+2,title,snippet:body.trim().slice(0,800),sha256,status,whole:true})
          continue
        }
        const sections = headings(lines)
        const occurrences = new Map()
        for(let i=0;i<sections.length;i++) {
          const section=sections[i], end=sections[i+1]?.start ?? lines.length
          const content=lines.slice(section.start,end).join('\n')
          const ordinal = occurrences.get(section.title) || 0
          occurrences.set(section.title, ordinal+1)
          const uid = digest(JSON.stringify([relative, section.title, ordinal]))
          if (index) {
            collectFacts(index, { path:relative, uid, sha256, revision:digest(content), title:section.title, kind:section.kind }, lines, section.start, end)
            continue
          }
          if (!terms.every(x=>content.normalize('NFKC').toLowerCase().includes(x))) continue
          const anchor=terms.length ? lines.findIndex((s,j)=>j>=section.start&&j<end&&terms.some(x=>s.normalize('NFKC').toLowerCase().includes(x))) : section.start
          const start=Math.max(section.start,anchor)
          const snippet=lines.slice(start,Math.min(end,start+8)).join('\n').slice(0,800)
          all.push({uid,revision:digest(content),path:relative,line:start+1,end_line:start+1,title:section.title,snippet,sha256,kind:section.kind,score:terms.filter(x=>section.title.toLowerCase().includes(x)).length})
        }
      }
      if (index) return projectGraph(index, domain, terms, offset, expose)
      if (refs) {
        const byId = new Map(all.map(hit => [hit.uid,hit]))
        const results = refs.map(uid => byId.get(uid)).filter(Boolean).map(expose)
        return {results, total:results.length, nextOffset:null, state}
      }
      if (state==='formal'&&terms.length) all.sort((a,b)=>b.score-a.score||a.path.localeCompare(b.path,'en')||a.line-b.line)
      if (state!=='formal') all.sort((a,b)=>b.path.localeCompare(a.path,'en'))
      const counts = { rule: 0, table: 0, incident: 0, guide: 0 }
      const matching = all.filter(hit => {
        const category = typeOf(hit)
        counts[category]++
        return type === 'all' || type === category
      })
      return { results: matching.slice(offset, offset + pageSize).map(expose), total: matching.length,
        nextOffset: offset + pageSize < matching.length ? offset + pageSize : null, state, counts }
    } catch { return {error:'无法读取知识条目，请检查本地知识库。'} }
    finally { activeSearches-- }
  }

  async function search(query) {
    if (typeof query !== 'string' || !query.trim() || query.length > 300) return { error: '请输入 1–300 字的关键词。' }
    if (activeSearches >= 4) return { error: '查询较多，请稍后重试。' }
    activeSearches++
    try {
      repository ??= await import(pathToFileURL(path.join(base, 'scripts', 'kb-retrieval.mjs')).href)
      const result = await repository.searchKnowledge(base, query, { limit: 20 })
      const results = result.results.map(expose)
      return { results }
    } catch (error) {
      return { error: error instanceof TypeError ? '请输入有效的知识关键词，请勿输入凭据。' : '无法检索知识库，请检查本地知识库是否可访问。' }
    } finally {
      activeSearches--
    }
  }

  async function read(relative, line) {
    if (typeof relative !== 'string' || !Number.isInteger(line) || line < 1) return { error: '无效的原文出处。' }
    const hit = hits.get(JSON.stringify([relative, line]))
    if (!hit) return { error: '检索结果已过期，请重新搜索。' }
    try {
      if ((await lstat(base)).isSymbolicLink() || path.relative(base, await realpath(base))) return {error:'知识库位置已变化，请重新搜索。'}
      const target = await safeFile(base, hit.path)
      if (!target) return {error:'此出处无法安全读取。'}
      const bytes = await readFile(target)
      if (bytes.length > maxBytes || createHash('sha256').update(bytes).digest('hex') !== hit.sha256) return { error: '原文已更新，请重新搜索。' }
      const lines = redactLines(bytes.toString('utf8').replace(/^\uFEFF/, '').split(/\r?\n/))
      let [start, end] = hit.whole ? [line-1,lines.length] : sectionAt(lines, line - 1)
      while (end > start + 1 && !lines[end - 1].trim()) end--
      return { path: hit.path, line, startLine: start + 1, endLine: end, text: lines.slice(start, end).join('\n') }
    } catch {
      return { error: '无法读取原文，请重新搜索。' }
    }
  }

  let packed
  async function metagraph(input) {
    try {
      const file=graphFile
      if (input?.encoding!=='gzip') return JSON.parse(await readFile(file, 'utf8'))
      const offset=input.offset ?? 0
      if (offset===0) {
        const raw=await readFile(file)
        const revision=digest(raw)
        if (packed?.revision!==revision) packed={revision,bytes:await compress(raw,{level:4})}
      }
      if (!packed || (offset && input.revision!==packed.revision) || !Number.isSafeInteger(offset) || offset<0 || offset>=packed.bytes.length)
        return {error:'表血缘快照已变化，请重新加载。'}
      const payload=packed.bytes.subarray(offset,offset+384*1024).toString('base64')
      return {revision:packed.revision,offset,payload,size:packed.bytes.length}
    } catch { return { error: '无法读取表血缘快照。' } }
  }

  return async (action, input) => {
    if (action === 'status') return { version, source: base }
    if (action === 'metagraph') return metagraph(input)
    if (action === 'graph') return list(input?.state ?? 'formal', input?.query ?? '', input?.offset ?? 0, 'all', input?.domain ?? 'ord')
    if (action === 'resolve' && Array.isArray(input?.refs)) return list(input.state, input.query ?? '', 0, 'all', undefined, input.refs)
    if (action === 'list') return list(input?.state, input?.query, input?.offset, input?.type)
    if (action === 'search') return search(input?.query)
    if (action === 'read') return read(input?.path, input?.line)
    return { error: '不支持的知识库操作。' }
  }
}
