"""Read-only warehouse inventory. Run with the existing local SELECT client, no credentials here."""
import argparse, contextlib, datetime as dt, gzip, hashlib, io, json, re, runpy, sys
from pathlib import Path

# These are metadata columns only. Never export tasks_history.operation_text or settings.
QUERIES = {
    'week': ("SELECT input_tables,output_tables,COUNT(1) AS executions FROM giikin.ods_mc_information_schema__tasks_history_day "
             "WHERE dt BETWEEN '{start}' AND '{date}' AND task_schema='giikin' AND task_type='SQL' AND status='Terminated' AND input_tables IS NOT NULL AND output_tables IS NOT NULL GROUP BY input_tables,output_tables"),
    'snapshots': "SELECT table_name,ddl_text FROM giikin.dim_pub_mc_table_metadata_all WHERE dt='{date}' AND project_name='giikin' AND table_type='SNAPSHOT'",
    'sdk': "SELECT table_name,column_cnt,is_partitioned,is_virtual_view,column_detail,partition_detail,table_comment FROM giikin.ods_mc_sdk__table_meta_all WHERE dt='{date}'",
    'directory': "SELECT table_name,table_type,subject_domain,table_layering,table_comment FROM giikin.dim_pub_mc_table_metadata_all WHERE dt='{date}' AND project_name='giikin'",
    'history': ("SELECT input_tables,output_tables,COUNT(1) AS executions FROM giikin.ods_mc_information_schema__tasks_history_day "
                "WHERE dt='{date}' AND task_schema='giikin' AND task_type='SQL' AND status='Terminated' AND input_tables IS NOT NULL AND output_tables IS NOT NULL GROUP BY input_tables,output_tables"),
}
SENSITIVE = re.compile(r'https?://|(?:bearer|password|passwd|access[_-]?key|cookie|api[_-]?key|secret|token)\s*[:= ]|[\w.-]+@[\w.-]+\.\w+|(?<!\d)1[3-9]\d{9}(?!\d)|(?<!\d)\d{15,18}(?!\d)', re.I)
IDENT = re.compile(r'^[a-z0-9_]+$')

def clean(s):
    if not s or SENSITIVE.search(str(s)):
        return ''
    return re.sub(r'[\x00-\x1f]', ' ', str(s)).strip()[:512]

def select(reader, sql):
    # The existing CLI keeps its own authentication in process. Only use its SELECT entry.
    capture = io.StringIO()
    before = sys.argv
    try:
        sys.argv = [str(reader), '--action', 'select', '--sql', sql]
        with contextlib.redirect_stdout(capture):
            rc = runpy.run_path(str(reader))['main']()
        lines = capture.getvalue().split('\n', 2)
        if rc or len(lines) != 3 or 'status: SUCCESS' not in lines[1]:
            raise ValueError('unverified result')
        job = lines[0].split()[1]
        data = json.loads(lines[2])
        if not re.fullmatch(r'[a-zA-Z0-9_-]+', job) or data['rowCount'] != len(data['data']):
            raise ValueError('incomplete result')
        return job, data['data']
    finally:
        sys.argv = before

def fields(raw):
    return json.loads(raw) if raw else []

def unpack_schema(row):
    name, n, partitioned, view, raw, parts, comment = row
    cols, keys = fields(raw), fields(parts)
    if not cols or len(cols)!=n or bool(keys)!=partitioned:
        raise ValueError('column-count')
    partition_types = {c['name'].lower():c['type'].upper() for c in keys}
    if len(partition_types)!=len(keys):
        raise ValueError('duplicate-field')
    seen = set()
    result = []
    for c in cols:
        k, kind = c['name'].lower(), c['type'].upper()
        if not k or not kind or len(k)>512 or SENSITIVE.search(k) or SENSITIVE.search(kind):
            raise ValueError('invalid-field')
        if k in seen:
            raise ValueError('duplicate-field')
        seen.add(k)
        if k in partition_types and partition_types[k] != kind:
            raise ValueError('invalid-field')
        result.append(dict(name=k, type=kind, comment=clean(c.get('comment')), partition=k in partition_types))
    if not partition_types.keys() <= seen:
        raise ValueError('invalid-field')
    return dict(kind='view' if view else 'table', columns=result, comment=clean(comment))

def parse_snapshot(name, ddl):
    # The directory encodes comments as escaped text, not SQL literals.
    # Consume only an exact, line-oriented signature and validate every line.
    lines = [x.strip() for x in ddl.strip().rstrip(';').splitlines() if x.strip()]
    if not re.fullmatch(r'create\s+table\s+(?:if\s+not\s+exists\s+)?(?:`?giikin`?\.)?`?'+re.escape(name)+'`?',lines[0],re.I) or lines[1]!='(':
        raise ValueError('snapshot header')
    end=lines.index(')')
    def field(line, partition=False):
        head=re.split(r'\s+comment\s+',line,1,flags=re.I)[0]
        m=re.fullmatch(r'(`?[a-z_][a-z0-9_]*`?)\s+([a-z]+(?:\(\d+(?:\s*,\s*\d+)?\))?)',head.strip(),re.I)
        if not m or m[1].count('`') not in (0,2):
            raise ValueError('unconfirmed column')
        return dict(name=m[1].strip('`').lower(),type=m[2].upper(),comment='',partition=partition)
    cols=[]
    for line in lines[2:end]:
        if bool(cols)!=line.startswith(','):
            raise ValueError('misplaced comma')
        cols.append(field(line.removeprefix(',').strip()))
    if len(lines)>end+1:
        match = re.fullmatch(r'partitioned\s+by\s*\((.*)\)',lines[end+1],re.I)
        if len(lines)!=end+2 or not match or re.search(r'(?<!\\),\s*[a-z_`]',match[1],re.I):
            raise ValueError('unconfirmed partition')
        cols.append(field(match[1], True))
    if not cols or len({c['name'] for c in cols})!=len(cols):
        raise ValueError('snapshot columns')
    return dict(kind='SNAPSHOT', columns=cols, comment='')

def extract(section, rows):
    records, errors = {}, {}
    if section in ('week','history'):
        flows = []
        for src, dst, n in rows:
            inputs, outputs = fields(src), fields(dst)
            if not all(isinstance(x, list) and all(isinstance(i,str) and re.fullmatch(r'[a-zA-Z0-9_]+(?:\.[a-zA-Z0-9_]+){1,2}', i) for i in x) for x in (inputs,outputs)):
                errors['unknown-format']=errors.get('unknown-format',0)+n
                continue
            flows.append([sorted(set(i.lower() for i in inputs)),sorted(set(i.lower() for i in outputs)),n])
        return flows, errors
    for row in rows:
        name = row[0].lower()
        if not IDENT.fullmatch(name) or name in records or name in errors:
            raise ValueError('nonunique or invalid name')
        if section=='snapshots':
            try:
                records[name]=parse_snapshot(name,row[1])
            except (ValueError, TypeError, AttributeError, SyntaxError) as exc:
                errors[name]=type(exc).__name__
        elif section=='sdk':
            try:
                records[name] = unpack_schema(row)
            except (ValueError, KeyError, TypeError, AttributeError) as exc:
                errors[name] = str(exc) if str(exc) in ('column-count','duplicate-field','invalid-field') else 'malformed-columns'
        else:
            records[name] = dict(kind=clean(row[1]),domain=clean(row[2]),layer=clean(row[3]),comment=clean(row[4]))
    return records, errors

def scan(reader, out, date, section):
    if not re.fullmatch(r'\d{8}',date):
        raise ValueError('invalid date')
    key = 'schemas' if section == 'sdk' else section
    path = out / f'{key}-{date}.json.gz'
    first=dt.datetime.strptime(date,'%Y%m%d')-dt.timedelta(days=6)
    sql = QUERIES[section].format(date=date,start=first.strftime('%Y%m%d'))
    if path.exists():
        d = json.loads(gzip.decompress(path.read_bytes()))
        if d['sql']!=sql or d['date']!=date or d['section']!=section:
            raise ValueError('incompatible checkpoint')
    else:
        job, rows = select(reader, sql)
        print('instance', job, 'records', len(rows), flush=True)
        records, errors = extract(section,rows)
        if not records:
            raise ValueError('empty collection')
        d=dict(section=section,date=date,job=job,sql=sql,readAt=dt.datetime.now(dt.timezone.utc).isoformat(),count=len(rows),records=records,errors=errors)
        if section in ('week','history'):
            d['executions']=sum(x[2] for x in rows)
        tmp=path.with_suffix('.pending')
        with tmp.open('xb') as f:
            f.write(gzip.compress(json.dumps(d,ensure_ascii=False,separators=(',',':')).encode(),compresslevel=4,mtime=0))
        tmp.rename(path)
    print(section,d['job'],d['count'],len(d['records']),len(d['errors']),d.get('executions'),hashlib.sha256(path.read_bytes()).hexdigest()[:12])

if __name__=='__main__':
    ap=argparse.ArgumentParser()
    ap.add_argument('reader',type=Path)
    ap.add_argument('out',type=Path)
    ap.add_argument('date')
    ap.add_argument('sections',nargs='+',choices=QUERIES)
    a=ap.parse_args()
    for section in a.sections:
        scan(a.reader,a.out,a.date,section)
