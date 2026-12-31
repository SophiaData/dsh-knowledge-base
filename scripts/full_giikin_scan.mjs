// Run in DSH. Keep only scoped system catalog fields. Never save raw connection options.
import {gzipSync,gunzipSync} from 'node:zlib'
import {cleanComment,collector} from './lineage-collect.mjs'

export const foreignSQL = "SELECT n.nspname AS ns,c.relname AS rel,po.option_value AS project,tb.option_value AS tab,c.relnatts AS ncols FROM pg_catalog.pg_foreign_table f JOIN pg_catalog.pg_class c ON f.ftrelid=c.oid JOIN pg_catalog.pg_namespace n ON c.relnamespace=n.oid CROSS JOIN LATERAL pg_catalog.pg_options_to_table(f.ftoptions) po CROSS JOIN LATERAL pg_catalog.pg_options_to_table(f.ftoptions) tb WHERE po.option_name='project_name' AND po.option_value IN ('giikin','giikin_aliyun') AND tb.option_name='table_name' ORDER BY ns,rel LIMIT 10000"
export const columnsSQL = "SELECT n.nspname AS ns,c.relname AS rel,a.attnum,encode(convert_to(a.attname,'UTF8'),'hex') AS col,encode(convert_to(pg_catalog.format_type(a.atttypid,a.atttypmod),'UTF8'),'hex') AS typ,encode(convert_to(coalesce(pg_catalog.col_description(a.attrelid,a.attnum),''),'UTF8'),'hex') AS notes FROM pg_catalog.pg_foreign_table f JOIN pg_catalog.pg_class c ON f.ftrelid=c.oid JOIN pg_catalog.pg_namespace n ON c.relnamespace=n.oid CROSS JOIN LATERAL pg_catalog.pg_options_to_table(f.ftoptions) po CROSS JOIN LATERAL pg_catalog.pg_options_to_table(f.ftoptions) tb JOIN pg_catalog.pg_attribute a ON a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped WHERE po.option_name='project_name' AND po.option_value IN ('giikin','giikin_aliyun') AND tb.option_name='table_name' ORDER BY ns,rel,a.attnum LIMIT 200000"
export const countSQL = "SELECT COUNT(1) AS n, COUNT(DISTINCT c.oid) AS total FROM pg_catalog.pg_foreign_table f JOIN pg_catalog.pg_class c ON f.ftrelid=c.oid JOIN pg_catalog.pg_namespace n ON c.relnamespace=n.oid CROSS JOIN LATERAL pg_catalog.pg_options_to_table(f.ftoptions) po CROSS JOIN LATERAL pg_catalog.pg_options_to_table(f.ftoptions) tb JOIN pg_catalog.pg_attribute a ON a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped WHERE po.option_name='project_name' AND po.option_value IN ('giikin','giikin_aliyun') AND tb.option_name='table_name'"
const projectNames=['giikin','giikin_aliyun']
const cleanName = s => typeof s==='string' && /^[a-z0-9_]+$/i.test(s)
const rows=(text,n)=>{
  const result=text.trimEnd().split(/\r?\n/).slice(1).map(s=>s.split(','))
  if(result.some(r=>r.length!==n))throw Error('partial metadata row')
  return result
}
function decode(s){
  if(!/^(?:[0-9a-f]{2})*$/i.test(s))throw Error('invalid metadata encoding')
  return new TextDecoder('utf-8',{fatal:true}).decode(Buffer.from(s,'hex'))
}
async function save(tools,file,value){
  const body=gzipSync(JSON.stringify(value),{level:5}).toString('base64')
  await tools.write({file_path:file,content:body.match(/.{1,960}/g).join('\n')+'\n'})
}
export async function readPart(tools,file_path){
  const lines=[]
  for(;;){
    const page=await tools.read({file_path,offset:lines.length+1,limit:500})
    if(!page.lines.length)throw Error('incomplete scan part')
    lines.push(...page.lines.map(x=>x.text))
    if(lines.length===page.totalLines)break
  }
  return JSON.parse(gunzipSync(Buffer.from(lines.join(''),'base64')))
}
export async function scanLinks(tools,dir,query=sql=>collector(tools).query(sql)){
  const records={},seen=new Map()
  const totals=rows(await query(countSQL),2)
  if(totals.length!==1)throw Error('missing count')
  const [total,objects]=totals[0].map(Number)
  const mapping=rows(await query(foreignSQL),5)
  if(!objects||!total||objects!==mapping.length)throw Error('incomplete foreign catalog')
  for(const [ns,rel,project,tab] of mapping){
    if(![ns,rel,tab].every(cleanName)||!projectNames.includes(project))throw Error('unverified foreign name')
    const id=(ns+'.'+rel).toLowerCase()
    if(records[id])throw Error('duplicate foreign name')
    records[id]={kind:'f',foreign:project+'.'+tab.toLowerCase(),columns:[]}
    seen.set(id,new Set())
  }
  let count=0,sql=columnsSQL,pages=0
  while(count<total){
    const batch=rows(await query(sql),6)
    if(!batch.length||batch.length+count>total)throw Error('unexpected column count')
    for(const [ns,rel,num,col,typ,notes] of batch){
      const id=(ns+'.'+rel).toLowerCase(),entry=records[id],name=decode(col).toLowerCase(),type=decode(typ).toUpperCase()
      if(!entry||!name||!type||!/^\d+$/.test(num)||seen.get(id).has(name)||!cleanName(ns)||!cleanName(rel))throw Error('invalid foreign column')
      entry.columns.push({name,type,comment:cleanComment(decode(notes)),partition:false})
      seen.get(id).add(name)
    }
    count+=batch.length;pages++
    const [ns,rel,num]=batch.at(-1)
    sql=columnsSQL.replace(' ORDER BY ns',` AND (n.nspname,c.relname,a.attnum)>('${ns}','${rel}',${Number(num)}) ORDER BY ns`)
  }
  if([...seen.values()].some(names=>!names.size))throw Error('empty foreign schema')
  await save(tools,dir+'/links.b64',{readAt:new Date().toISOString(),records,total,objects,pages})
  return {objects,total,pages}
}
