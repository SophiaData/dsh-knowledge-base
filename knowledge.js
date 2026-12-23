import { createHash } from 'node:crypto'
import { lstat, readFile, readdir, realpath } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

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

export function createKnowledge(root, version) {
  const base = path.resolve(root)
  const hits = new Map()
  let repository
  let activeSearches = 0

  function expose(hit) {
    const key = JSON.stringify([hit.path, hit.line])
    hits.delete(key)
    hits.set(key, hit)
    if (hits.size > 2000) hits.delete(hits.keys().next().value)
    return { path: hit.path, line: hit.line, endLine: hit.end_line, title: hit.title, snippet: hit.snippet, type: typeOf(hit), ...(hit.status ? {status:hit.status} : {}) }
  }

  async function list(state, query, offset, type = 'all') {
    if (!['all', 'rule', 'table', 'incident', 'guide'].includes(type)) return { error: '无效的知识分类。' }
    if (!['formal','pending','archived'].includes(state) || typeof query !== 'string' || query.length > 300 || /[\p{Cc}\p{Cf}]/u.test(query) || privateLine.test(query) || !Number.isInteger(offset) || offset < 0) return {error:'无效的列表查询。'}
    if (activeSearches >= 4) return {error:'查询较多，请稍后重试。'}
    activeSearches++
    try {
      const all = []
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
          all.push({path:relative,line:end+2,end_line:end+2,title,snippet:body.trim().slice(0,800),sha256,status,whole:true})
          continue
        }
        const sections = headings(lines)
        for(let i=0;i<sections.length;i++) {
          const section=sections[i], end=sections[i+1]?.start ?? lines.length
          const content=lines.slice(section.start,end).join('\n')
          if (!terms.every(x=>content.normalize('NFKC').toLowerCase().includes(x))) continue
          const anchor=terms.length ? lines.findIndex((s,j)=>j>=section.start&&j<end&&terms.some(x=>s.normalize('NFKC').toLowerCase().includes(x))) : section.start
          const start=Math.max(section.start,anchor)
          const snippet=lines.slice(start,Math.min(end,start+8)).join('\n').slice(0,800)
          all.push({path:relative,line:start+1,end_line:start+1,title:section.title,snippet,sha256,kind:section.kind,score:terms.filter(x=>section.title.toLowerCase().includes(x)).length})
        }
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

  return async (action, input) => {
    if (action === 'status') return { version, source: base }
    if (action === 'list') return list(input?.state, input?.query, input?.offset, input?.type)
    if (action === 'search') return search(input?.query)
    if (action === 'read') return read(input?.path, input?.line)
    return { error: '不支持的知识库操作。' }
  }
}
