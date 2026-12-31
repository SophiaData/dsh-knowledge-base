// Run from DSH run_code with the session's tools. No standalone credentials or network client.
import { gzipSync, gunzipSync } from 'node:zlib'

const projects = new Map([[10716, 'giikin_aliyun'], [70827, 'giikin']])
const qualified = /^(?:giikin|giikin_aliyun)\.[a-z][a-z0-9_]+$/i
export const dayQuery = "SELECT r.relname,a.attnum,a.attname,replace(pg_catalog.format_type(a.atttypid,a.atttypmod),',','~') AS column_type,encode(convert_to(coalesce(pg_catalog.col_description(a.attrelid,a.attnum),''),'UTF8'),'hex') AS column_comment,r.relkind FROM pg_catalog.pg_namespace n JOIN pg_catalog.pg_class r ON r.relnamespace=n.oid JOIN pg_catalog.pg_attribute a ON a.attrelid=r.oid AND a.attnum>0 AND NOT a.attisdropped LEFT JOIN pg_catalog.pg_inherits i ON i.inhrelid=r.oid WHERE n.nspname='cda' AND r.relname ~ '^(tb_)?(ods|dim|dwd|dws|dmr|ads|dwm|dwt|dwsum|rp)_(mkt|ord)_' AND r.relkind IN ('r','f','p','v','m') AND i.inhrelid IS NULL ORDER BY r.relname,a.attnum LIMIT 200000"
export const foreignQuery = "SELECT c.relname AS local_name, op.option_name,op.option_value FROM pg_catalog.pg_foreign_table t JOIN pg_catalog.pg_class c ON t.ftrelid=c.oid JOIN pg_catalog.pg_namespace s ON c.relnamespace=s.oid CROSS JOIN LATERAL pg_catalog.pg_options_to_table(t.ftoptions) op WHERE s.nspname='cda' AND c.relname ~ '^(tb_)?(ods|dim|dwd|dws|dmr|ads|dwm|dwt|dwsum|rp)_(mkt|ord)_' AND op.option_name IN ('project_name','table_name') ORDER BY c.relname,op.option_name LIMIT 10000"
export const inventoryQuery = "SELECT r.relname,r.relkind,r.relnatts,case when exists (select 1 from pg_catalog.pg_inherits i where i.inhrelid = r.oid) then 1 else 0 end AS child FROM pg_catalog.pg_namespace n JOIN pg_catalog.pg_class r ON r.relnamespace=n.oid WHERE n.nspname='cda' AND r.relname ~ '^(tb_)?(ods|dim|dwd|dws|dmr|ads|dwm|dwt|dwsum|rp)_(mkt|ord)_' AND r.relkind IN ('r','f','p','v','m') ORDER BY r.relname LIMIT 20000"

const literal = /--[^\r\n]*|\/\*[\s\S]*?\*\/|'(?:''|\\[\s\S]|[^'\\])*'|"(?:""|\\[\s\S]|[^"\\])*"|`(?:``|[^`])*`/g
export function safeSQL(text,pg=false) {
  const stripped=text.replace(literal, token=>{
    if(token.startsWith('--') || token.startsWith('/*')) return ' '
    if(token.startsWith('`') || (pg && token.startsWith('"') && /^"[a-z_][a-z0-9_]*"$/i.test(token))) return token
    return "'?'"
  })
  // Only discard complete session statements. A line starting with SET can belong to ON CONFLICT.
  return stripped.split(';').filter(s=>!/^\s*(?:set|use|add\s+(?:jar|file))\b/i.test(s)).join(';')
    .replace(/\$\{[^{}]*\}/g,'param').replace(/[ \t]+/g,' ').replace(/(?<![\w.])\d{7,}\b/g,'0').trim()
}
const sensitive=/(?:https?:\/\/|bearer\s+|(?:password|passwd|access[_-]?key|cookie|api[_-]?key|secret|token)\s*[:=]\s*[^?\s']|[a-z0-9_.-]+@[a-z0-9-]+\.[a-z]+|\b1[3-9]\d{9}\b)/i
export function safeNode(row){
  const sql=safeSQL(row.sql,row.kind==='Hologres SQL')
  // Two qualified identifiers in a JOIN comparison carry no literal value.
  const check=sql.replace(/\b[a-z_]\w*\.[a-z_]\w*\s*=\s*[a-z_]\w*\.[a-z_]\w*(?=\s|\)|,|;|$)/gi,' ')
  if(sensitive.test(check)||!/^[a-f0-9]{64}$/.test(row.hash)||!/^\d+$/.test(row.nodeId)) throw Error('unsafe-script-or-missing-hash')
  const name=/^[\w.\-\u4e00-\u9fff]+$/.test(row.name)?row.name:row.nodeId
  return {nodeId:row.nodeId,name,hash:row.hash,sql,kind:row.kind,project:projects.get(row.project)}
}
export const cleanComment=s=>!s||sensitive.test(s)?'':String(s).replace(/[\x00-\x1f]+/g,' ').trim().slice(0,512)
const column=(name,type,comment,partition=false)=>({name:name.toLowerCase(),type:String(type||'').toUpperCase(),comment:cleanComment(comment),partition})
export function readHolo(columns,links,index,prefix='cda.'){
  const rows=(value,width)=>{const a=value.trimEnd().split(/\r?\n/).slice(1).map(s=>s.split(','));if(a.some(r=>r.length!==width))throw Error('invalid catalog row');return a}
  const schemas={},refs={},ids=rows(index,4), isolated=ids.filter(t=>t[3]==='0')
  for(const [name,kind] of isolated)schemas[prefix+name]={kind,columns:[]}
  for(const [name,,field,type,hex] of rows(columns,6)){
    schemas[prefix+name].columns.push(column(field,type.replaceAll('~',','),Buffer.from(hex,'hex').toString('utf8')))
  }
  for(const [local,key,value] of rows(links,3)){if(!['table_name','project_name'].includes(key))throw Error('unexpected foreign option');(refs[local]??={})[key]=value}
  for(const [name,ref] of Object.entries(refs)){const id=ref.project_name+'.'+ref.table_name;if(qualified.test(id)&&schemas[prefix+name])schemas[prefix+name].foreign=id}
  if(ids.length>=20000||Object.values(schemas).some(v=>!v.columns.length))throw Error('catalog not fully read')
  return {schemas,childCount:ids.length-isolated.length}
}

// Quoted identifiers, parametric types, explicit view columns, and inline partition clauses.
export function readDDL(ddl){
  if(!/^\s*create\s+(?:external\s+)?table\s/i.test(ddl)&&!/^\s*create\s+(?:or\s+replace\s+)?(?:external\s+)?view\s/i.test(ddl))throw Error('unsupported-ddl')
  const notes=[]; const text=ddl.replace(/'(?:''|\\[\s\S]|[^'\\])*'/g,t=>`'${notes.push(t.slice(1,-1).replaceAll("''","'"))-1}'`)
  const view=new RegExp("^\\s*create\\s+(?:or\\s+replace\\s+)?(?:external\\s+)?view\\b", "i").test(text)
  const viewHead=view&&new RegExp("^\\s*create\\s+(?:or\\s+replace\\s+)?(?:external\\s+)?view\\b\\s+(?:if\\s+not\\s+exists\\s+)?(?:`[^`]+`|[a-z0-9_$]+)(?:\\s*\\.\\s*(?:`[^`]+`|[a-z0-9_$]+))*\\s*\\(", "i").exec(text)
  if(view&&!viewHead)throw Error('view-missing-explicit-columns')
  function group(pos,partition){
    const start=text.indexOf('(',pos), out=[];let first=start+1,depth=0,quoted=false; if(start<0)throw Error('missing-list')
    for(let i=first;i<text.length;i++){
      if(text[i]==='`'){
        if(quoted&&text[i+1]==='`'){i++;continue}
        quoted=!quoted;continue
      }
      if(quoted)continue
      if(depth===0 && (text[i]===','||text[i]===')')){
        const def=text.slice(first,i).trim();first=i+1
        if(def.includes('``'))throw Error('bad-column')
        if(view&&!/^(?:`[^`]+`|[a-z0-9_][a-z0-9_$]*)$/i.test(def))throw Error('bad-column')
        if(def&&!/^(?:primary\s+key|constraint\s+)/i.test(def)){
          const id=def.match(/^`([^`]+)`|^([a-z0-9_][a-z0-9_$]*)(?=\s|$)/i); if(!id)throw Error('bad-column')
          const type=def.slice(id[0].length).trim().split(/\s+(?:COMMENT|DEFAULT|NOT NULL|NULL|MASK|GENERATED)\b/i)[0]
          const comment=def.match(/\bcomment\s*'(\d+)'/i)
          out.push(column(id[1]||id[2],view?'':type,comment?notes[Number(comment[1])]:'',partition))
        }
        if(text[i]===')')return out
      }else if('(<'.includes(text[i]))depth++;else if(')>'.includes(text[i]))depth--
    }
    throw Error('unbalanced-ddl')
  }
  const p=text.search(/\bpartitioned\s+by\s*\(/i);const viewStart=viewHead?viewHead[0].length-1:0
  if(view){
    let depth=0,close=-1,quoted=false
    for(let i=viewStart;i<text.length;i++){
      if(text[i]==='`'){
        if(quoted&&text[i+1]==='`'){i++;continue}
        quoted=!quoted;continue
      }
      if(quoted)continue
      if(text[i]==='(')depth++
      else if(text[i]===')'){
        depth--
        if(depth===0){close=i;break}
      }
    }
    if(close<0)throw Error('view-missing-explicit-columns')
    const listText=text.slice(viewStart+1,close).trim()
    if(!/^(?:`[^`]+`|[a-z0-9_][a-z0-9_$]*)(?:\s*,\s*(?:`[^`]+`|[a-z0-9_][a-z0-9_$]*))*$/i.test(listText))throw Error('view-missing-explicit-columns')
    let tail=text.slice(close+1).trimStart()
    if(tail.slice(0,7).toLowerCase()==='comment'&&tail.charCodeAt(7)<=32){
      tail=tail.slice(7).trimStart()
      if(tail.charCodeAt(0)!==39)throw Error('view-missing-explicit-columns')
      const quoteEnd=tail.indexOf(String.fromCharCode(39),1)
      if(quoteEnd<0)throw Error('view-missing-explicit-columns')
      tail=tail.slice(quoteEnd+1).trimStart()
    }
    if(tail.slice(0,2).toLowerCase()!=='as'||/[a-z0-9_$]/i.test(tail[2]||''))throw Error('view-missing-explicit-columns')
    const query=tail.slice(2).replace(/--[^\r\n]*|\/\*[\s\S]*?\*\//g,'').trim()
    if(!query)throw Error('view-empty-query')
  }
  let columns
  try{columns=group(view?viewStart:0,false)}
  catch(e){if(view)throw Error('view-invalid-columns');throw e}
  if(p>=0&&!view)columns.push(...group(p,true))
  if(!columns.length||new Set(columns.map(c=>c.name)).size!==columns.length)throw Error(view?'view-invalid-columns':'missing-or-duplicate-columns')
  return {kind:view?'view':'table',columns}
}

export async function saveBatch(tools,path,data){
  const payload=gzipSync(Buffer.from(JSON.stringify(data))).toString('base64')
  const file=await tools.write({file_path:path,content:payload});return {path:file.path,bytes:payload.length}
}

export function collector(tools){
  async function call(name,input){
    const result=await tools['mcp__data-mcp__'+name](input)
    const body=result.structuredContent??JSON.parse(result.content[0].text)
    const message=String(body.message||body.error||'')
    const classifySchemaError=name==='mc_admin'||name==='get_table_ddl'
    if(classifySchemaError&&body.error&&/NoSuchObject|Table not found|不存在/i.test(message))throw Error('object-not-found')
    if(classifySchemaError&&body.error&&/permission\s+(?:denied|error)|insufficient\s+permission|forbidden|无权限|无权访问|access\s+denied/i.test(message))throw Error('schema-access-denied')
    if(name==='get_table_ddl'&&body.error&&/为空|无 DDL|没有 DDL/i.test(message))throw Error('no-ddl-or-access')
    if(body.error)throw Error(String(body.error).slice(0,40))
    return body
  }
  async function metadata(id){
    if(!mcName.test(id))throw Error('out-of-scope')
    const [project,table]=id.split('.')
    const d=await call('mc_admin',{action:'table_schema',project,table})
    // PyODPS may include partition keys in both lists. Keep their DDL position and comments.
    const keys=new Map((d.partition_keys||[]).map(k=>[k.name.toLowerCase(),k]))
    const columns=(d.columns||[]).map(c=>column(c.name,c.type,c.comment,keys.has(c.name.toLowerCase())))
    for(const [name,key] of keys){
      const found=columns.find(c=>c.name===name)
      if(!found)columns.push(column(key.name,key.type,key.comment,true))
      else if(found.type!==String(key.type).toUpperCase())throw Error('conflicting-partition')
    }
    if(!columns.length||new Set(columns.map(c=>c.name)).size!==columns.length)throw Error('bad-schema')
    return {kind:table.toLowerCase().startsWith('vw_')?'view':'table',columns}
  }
  async function query(sql,engine='hologres'){
    const {job_code}=await call('submit_query',{engine,sql});
    const result=await call('wait_query_result',{job_code,preview_chars:32000000,timeout_seconds:220});
    if(!result.is_preview_complete||result.status!=='SUCCESS'||result.truncated)throw Error('incomplete '+job_code)
    if(result.total_rows>=Number(sql.match(/LIMIT (\d+)$/i)?.[1]||Infinity))throw Error('catalog limit reached')
    return result.preview
  }
  async function schedule(date,keyword,page=1){
    const res=await call('list_periodic_instances',{search_text:keyword,begin_biz_date:date,end_biz_date:date,task_types:[],page_size:500,page_num:page})
    const rows=res.data.filter(r=>projects.has(r.project_id)).map(r=>({nodeId:String(r.node_id),name:r.node_name,project:r.project_id,kind:r.prg_type_name}))
    return {rows,total:res.total_num,read:res.data.length}
  }
  async function production(row){
    const input={node_id:row.nodeId,env:'prod',preview_chars:200000}
    let d=await call('get_node_script',input)
    if(!d.is_preview_complete&&d.total_chars>0)d=await call('get_node_script',{...input,preview_chars:d.total_chars})
    if(!d.is_preview_complete||!d.preview)throw Error('incomplete-script')
    return safeNode({...row,hash:d.sha256,sql:d.preview})
  }
  async function fromHologres(){return readHolo(await query(dayQuery),await query(foreignQuery),await query(inventoryQuery))}
  async function ddl(id){
    if(!mcName.test(id))throw Error('out-of-scope')
    const table=id.split('.')[1]
    let metadataError
    if(!/^vw_/i.test(table)){
      try{return await metadata(id)}catch(e){metadataError=e}
    }
    try{
      return readDDL((await call('get_table_ddl',{engine:'maxcompute',table_guid:'odps.'+id})).ddl)
    }catch(e){
      if(metadataError&&['object-not-found','schema-access-denied'].includes(metadataError.message)&&
          ['object-not-found','schema-access-denied','no-ddl-or-access','bad-column','view-missing-explicit-columns','view-invalid-columns','view-empty-query'].includes(e.message))throw metadataError
      throw e
    }
  }
  return {metadata,schedule,production,fromHologres,query,ddl}
}

export function readSDK(text){
  const result={},decode=x=>x&&x!=='NULL'&&x!=='\\N'?JSON.parse(Buffer.from(x,'hex').toString('utf8')):[]
  const rows=text.trimEnd().split(/\r?\n/).slice(1)
  for(const row of rows){
    const [table,count,partitioned,view,body,extra,...tail]=row.split(',')
    const id='giikin.'+table,fields=decode(body),parts=decode(extra)
    if(!qualified.test(id)||result[id]||tail.length||!fields.length||fields.length!==Number(count))throw Error('invalid-sdk-row '+table)
    const byName=new Map(parts.map(c=>[c.name.toLowerCase(),c.type.toUpperCase()]))
    const columns=fields.map(c=>column(c.name,c.type,c.comment,byName.has(c.name.toLowerCase())))
    if(new Set(columns.map(c=>c.name)).size!==columns.length||parts.length!==byName.size||
      (partitioned==='true')!==!!parts.length||columns.filter(c=>c.partition).length!==parts.length||
      columns.some(c=>!c.type||(c.partition&&c.type!==byName.get(c.name))))throw Error('invalid-sdk-schema '+table)
    result[id]={kind:view==='true'?'view':'table',columns}
  }
  return result
}

const domainPattern = '^(vw_)?(tb_)?(ods|dim|dwd|dwf|dws|dwt|dwm|dwsum|dmr|ads|rp|stg|oss)_(ord|mkt|mar)_'
const business = new RegExp(domainPattern)
const mcName = /^(giikin|giikin_aliyun|giikin_develop|giikin_dt|black_myth)\.[a-z_][a-z0-9_]+$/
const pgName = /^(cda|cut|gimp|gorder|oms|cda_fill)\.[a-z_][a-z0-9_]+$/
const sqlKinds = /^(?:ODPS (?:Script|SQL)|Hologres SQL)$/

async function readLines(tools,file_path) {
  const lines=[]
  for(;;){
    const page=await tools.read({file_path,offset:lines.length+1,limit:1000})
    lines.push(...page.lines.map(l=>l.text))
    if(lines.length===page.totalLines)return lines.filter(Boolean)
    if(!page.lines.length)throw Error('truncated checkpoint')
  }
}
async function savePart(tools,dir,index,part){
  const payload=gzipSync(Buffer.from(JSON.stringify(part))).toString('base64')
  const file_path=dir+'/run-'+String(index).padStart(5,'0')+'.b64'
  await tools.write({file_path,content:payload.match(/.{1,960}/g).join('\n')})
}
async function loadPart(tools,dir,name){
  const lines=await readLines(tools,dir+'/'+name)
  return JSON.parse(gunzipSync(Buffer.from(lines.join(''),'base64')))
}
function references(nodes){
  const result=new Set()
  for(const n of Object.values(nodes)){
    const home=n.kind==='Hologres SQL'?'cda':n.project
    for(const match of n.sql.replace(/["`]/g,'').matchAll(/\b(?:insert\s+(?:overwrite|into)(?:\s+table)?|from|join|update|merge\s+into|view(?:\s+if\s+not\s+exists)?)\s+([\w.]+)/ig)){
      const raw=match[1].toLowerCase(),id=raw.includes('.')?raw:home+'.'+raw
      if(mcName.test(id)&&/^(?:vw_)?(?:tb_)?(?:ods|dim|dwd|dws|dmr|ads|rp|oss|stg)_/.test(id.split('.')[1]))result.add(id)
      if(pgName.test(id)&&raw.includes('.'))result.add(id)
    }
  }
  return result
}
async function fetchCatalog(api,date,seed){
  const dt=date.replaceAll('-','')
  const where="table_name RLIKE '"+domainPattern+"'"
  const dir=await api.query("SELECT table_name,table_type FROM giikin.dim_pub_mc_table_metadata_all WHERE dt='"+dt+"' AND project_name='giikin' AND (subject_domain IN ('ord','mkt') OR "+where+") ORDER BY table_name LIMIT 15000",'maxcompute')
  const kinds={}
  for(const row of dir.trim().split(/\r?\n/).slice(1)){
    const [name,kind]=row.split(',')
    if(!/^[a-z0-9_]+$/.test(name)||!kind||kinds['giikin.'+name])throw Error('invalid directory')
    kinds['giikin.'+name]=kind
  }
  const extras=[...seed].filter(k=>k.startsWith('giikin.')&&mcName.test(k)&&!business.test(k.slice(7)))
  const inList=extras.length?' OR table_name IN ('+extras.map(k=>"'"+k.slice(7)+"'").join(',')+')':''
  const sdk=readSDK(await api.query("SELECT table_name,column_cnt,is_partitioned,is_virtual_view,HEX(column_detail) AS cols,HEX(partition_detail) AS parts FROM giikin.ods_mc_sdk__table_meta_all WHERE dt='"+dt+"' AND ("+where+inList+") ORDER BY table_name LIMIT 15000",'maxcompute'))
  if(!Object.keys(kinds).length || !Object.keys(sdk).length || !Object.keys(sdk).some(k=>kinds[k]))throw Error('missing date partition')
  const scope="~ '"+domainPattern+"'"
  const pg=[...seed].filter(k=>pgName.test(k))
  const pgScope=(n,r)=>{
    const exact=pg.map(k=>"'"+k+"'").join(',')
    return "(("+n+".nspname='cda' AND "+r+".relname "+scope+")"+(pg.length?" OR ("+n+".nspname||'.'||"+r+".relname) IN ("+exact+")":'')+')'
  }
  const scoped=(sql,n,r)=>sql.replace(/\w\.nspname='cda' AND \w\.relname ~ '[^']*'/,pgScope(n,r)).replace('SELECT '+r+'.relname',"SELECT "+n+".nspname||'.'||"+r+".relname")
  const holo=readHolo(await api.query(scoped(dayQuery,'n','r')),await api.query(scoped(foreignQuery,'s','c')),await api.query(scoped(inventoryQuery,'n','r')),'')
  return {kinds,schemas:{...sdk,...holo.schemas},childCount:holo.childCount}
}

async function inventory(api,date){
  const tasks={},nonSQL={},totals={}
  for(const keyword of ['_ord_','_mkt_','_mar_']){
    let read=0, page=0, total
    do{
      const batch=await api.schedule(date,keyword,++page)
      total??=batch.total
      if(!Number.isSafeInteger(total)||batch.total!==total||(!batch.read&&read<total))throw Error('incomplete schedule')
      read+=batch.read
      for(const row of batch.rows){
        if(keyword==='_mar_'&&row.project!==10716)continue
        tasks[row.nodeId]=row
      }
    }while(read<total)
    if(read!==total)throw Error('unstable schedule')
    totals[keyword]=read
  }
  const rows=[]
  for(const row of Object.values(tasks)){
    if(sqlKinds.test(row.kind))rows.push(row)
    else nonSQL[row.kind]=(nonSQL[row.kind]||0)+1
  }
  if(!rows.length)throw Error('missing schedule')
  return {rows,nonSQL,totals}
}

// An immutable part contains its own continuation. Resume after an interruption with the same date and directory.
export async function refresh(tools,{dir,date,previous,budgetMs=40000}){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!(budgetMs>0))throw Error('invalid refresh options')
  const api=collector(tools)
  const listing=await tools.glob({path:dir,pattern:'*.b64'})
  const names=listing.paths.map(x=>String(x).split(/[\\/]/).at(-1))
  if(listing.incomplete||names.some(x=>!/^run-\d{5}\.b64$/.test(x)))throw Error('use a fresh backup directory')
  const name=names.slice().sort().at(-1)
  const last=name?await loadPart(tools,dir,name):null
  if(last?.bizDate&&last.bizDate!==date)throw Error('different date')
  if(last?.sealed)return {done:true,...last.sealed}
  let cursor=last?.cursor
  const index=last?Number(name.slice(4,9))+1:0
  const part={bizDate:date,nodes:{},schemas:{},failures:{}}
  if(!cursor){
    const {rows,totals,nonSQL}=await inventory(api,date)
    const seed=previous?await readLines(tools,previous+'/refresh-seed.txt'):[]
    if(seed.some(k=>!mcName.test(k)&&!pgName.test(k)))throw Error('invalid inventory seed')
    cursor={rows,seed,loaded:0,stage:'nodes',count:0}
    part.inventory={instances:totals};part.nonSQL=nonSQL
  }
  const start=Date.now()
  if(cursor.stage==='nodes'){
    while(cursor.rows.length&&Date.now()-start<budgetMs){
      const row=cursor.rows[0]
      part.nodes[row.nodeId]=await api.production(row)
      cursor.rows.shift();cursor.loaded++
    }
    cursor.seed=[...new Set([...cursor.seed,...references(part.nodes)])]
    if(!cursor.rows.length)cursor.stage='catalog'
  }else if(cursor.stage==='catalog'){
    const catalog=await fetchCatalog(api,date,new Set(cursor.seed))
    Object.assign(part,catalog)
    const all=new Set([...cursor.seed,...Object.keys(catalog.kinds)])
    for(const row of Object.values(catalog.schemas))if(row.foreign)all.add(row.foreign)
    part.expected=[...all]
    cursor.todo=part.expected.filter(k=>mcName.test(k)&&!catalog.schemas[k])
    cursor.count=Object.keys(catalog.schemas).length
    cursor.stage='ddl';cursor.seed=[]
  }else if(cursor.stage==='ddl'){
    while(cursor.todo.length&&Date.now()-start<budgetMs){
      const id=cursor.todo[0]
      try{part.schemas[id]=await api.ddl(id);cursor.count++}
      catch(e){
        if(!['no-ddl-or-access','object-not-found','schema-access-denied','view-missing-explicit-columns','view-invalid-columns','view-empty-query','bad-column'].includes(e.message))throw e
        part.failures[id]=e.message
      }
      cursor.todo.shift()
    }
    if(!cursor.todo.length)part.sealed={schemas:cursor.count,nodes:cursor.loaded}
  }else throw Error('unknown stage')
  if(!part.sealed)part.cursor=cursor
  await savePart(tools,dir,index,part)
  return {done:!!part.sealed,stage:cursor.stage,nodes:cursor.loaded,schemas:cursor.count,remaining:cursor.todo?.length??cursor.rows.length}
}
