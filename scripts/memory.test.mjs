import {test} from 'node:test'
import assert from 'node:assert/strict'
import {apply} from '../index.js'
import {createKnowledge} from '../knowledge.js'

test('profile references: serialize updates, scope states, deduplicate and forget', async () => {
  let data=null, service, close
  const unit={loadAll:async()=>({global:data}),setGlobal:async value=>{data=structuredClone(value)},close:async()=>{}}
  const ctx={storage:{backend:{get:()=>({kv:{open:async desc=>{assert.match(desc.name,/^[a-z][a-z0-9_]*$/);return unit}}})}},
    effect:cb=>{close=cb()},provide:(_,s)=>{service=s},typert:{register(){}}}
  apply(ctx,{root:'.'})
  const run=(operation,state='formal',uid='a'.repeat(64))=>service.query('memory',JSON.stringify({operation,state,uid,revision:'b'.repeat(64)}))
  await Promise.all([run('save'),run('save'),run('open')]);await close();apply(ctx,{root:'.'})
  assert.equal((await run('load')).favorites.length,1)
  assert.equal((await run('load','pending')).favorites.length,0)
  assert.equal((await run('unsave')).favorites.length,0)
  assert.ok((await run('save','formal','invalid')).error)
  for(let i=0;i<52;i++) await run('open','formal',String(i).padStart(64,'0'))
  const recent=(await run('load')).recent
  assert.equal(recent.length,50);assert.deepEqual(Object.keys(recent[0]),['uid','revision']);await close()
})

test('invalid graph filters and reference IDs are rejected',async()=>{
  const api=createKnowledge('.','test')
  for(const input of [{state:'pending'},{domain:'constructor'},{offset:-1}]) assert.ok((await api('graph',input)).error)
  assert.ok((await api('resolve',{state:'formal',refs:['invalid']})).error)
})

test('every order and marketing evidence line resolves in the configured library',{skip:!process.env.KB_TEST_ROOT},async()=>{
  const api=createKnowledge(process.env.KB_TEST_ROOT,'test')
  for(const domain of ['ord','mkt']){
    let offset=0, count=0, total, group
    const ids=new Set(),tables=new Set()
    do {
      const page=await api('graph',{domain,offset});assert.ok(page.results)
      total=page.total;group=page.overview.find(x=>x.code===domain)
      for(const row of page.results){
        const doc=await api('read',row);assert.ok(doc.text)
        const line=doc.text.split('\n')[row.line-doc.startLine].toLowerCase()
        assert.ok(line.includes(row.name.split('.').at(-1)))
        ids.add(row.uid);if(row.relation==='table')tables.add(row.name);count++
      }
      offset=page.nextOffset
    }while(offset!=null)
    assert.ok(count>0);assert.equal(count,total);assert.equal(ids.size,group.sections);assert.equal(tables.size,group.tables)
    const refs=[...ids].slice(0,20)
    assert.deepEqual((await api('resolve',{state:'formal',refs})).results.map(r=>r.uid),refs)
    console.log(domain,{count,sections:ids.size,tables:tables.size})
  }
})
test('dispose drains accepted writes once and rejects late arrivals',async()=>{
  let service,dispose,release,entered
  const events=[]
  const started=new Promise(resolve=>{entered=resolve})
  const hold=new Promise(resolve=>{release=resolve})
  const unit={
    async loadAll(){events.push('load');entered();await hold;return {global:null}},
    async setGlobal(){events.push('write')},
    async close(){events.push('close')}
  }
  apply({storage:{backend:{get:()=>({kv:{open:async()=>unit}})}},typert:{register(){}},
    effect:cb=>{dispose=cb()},provide:(_,s)=>{service=s}},{root:'.'})
  const save=()=>service.query('memory',JSON.stringify({state:'formal',operation:'save',uid:'1'.repeat(64),revision:'2'.repeat(64)}))
  const first=save();await started
  const queued=save(),drain=dispose(),late=save()
  release()
  await drain;await dispose()
  assert.ok((await late).error);assert.ok((await save()).error)
  assert.equal((await first).favorites.length,1);assert.equal((await queued).favorites.length,1)
  assert.deepEqual(events,['load','write','load','write','close'])
})
test('reuses a legacy open handle on hot reload, then closes it on unload', async () => {
  let service, unload, closed = 0
  const open = new Map()
  const data = { formal: { favorites: [{ uid: 'c'.repeat(64), revision: 'd'.repeat(64) }], recent: [] } }
  const unit = { loadAll: async () => ({ global: data }), setGlobal: async () => {}, close: async () => { closed++; open.clear() } }
  const backend = { open, kv: { open: async desc => { if (open.has(desc.name)) throw new Error("unit '"+desc.name+"' is already open; a unit has exactly one live handle"); open.set(desc.name, unit); return unit } } }
  const makeCtx = () => ({ storage: { backend: { get: () => backend } }, effect: cb => { unload = cb() }, provide: (_, s) => { service = s }, typert: { register() {} } })
  // Legacy instance 0.2.1 opened the unit and never fired its dispose listener.
  apply(makeCtx(), { root: '.' })
  await service.query('memory', JSON.stringify({ state: 'formal', operation: 'load' }))
  assert.equal(open.size, 1)
  // New instance must reuse the live handle instead of failing 'already open'.
  apply(makeCtx(), { root: '.' })
  const loaded = await service.query('memory', JSON.stringify({ state: 'formal', operation: 'load' }))
  assert.equal(loaded.favorites.length, 1)
  const current = unload
  await current()
  assert.equal(closed, 1)
  assert.equal(open.size, 0)
})