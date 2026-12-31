import assert from 'node:assert/strict'
import { test } from 'node:test'
import { gzipSync, gunzipSync } from 'node:zlib'
import { collector, readDDL, refresh } from './lineage-collect.mjs'

const date = '2026-12-29'
const tableId = 'giikin.vw_demo'

test('readDDL accepts verified explicit view declaration forms', () => {
  for (const ddl of [
    'CREATE VIEW giikin.vw_demo (id, name) AS SELECT t.id, t.name FROM giikin.src t',
    'CREATE OR REPLACE VIEW giikin.vw_demo (id, name) AS SELECT t.id, t.name FROM giikin.src t',
    'CREATE EXTERNAL VIEW giikin.vw_demo (id, name) AS SELECT t.id, t.name FROM giikin.src t',
    'CREATE VIEW IF NOT EXISTS giikin.vw_demo (id, name) AS SELECT t.id, t.name FROM giikin.src t',
    'CREATE VIEW giikin.vw_demo (id, name) COMMENT \'view comment\' AS SELECT t.id, t.name FROM giikin.src t',
  ]) {
    const view = readDDL(ddl)
    assert.equal(view.kind, 'view')
    assert.deepEqual(view.columns.map(c => c.name), ['id', 'name'])
    assert.ok(view.columns.every(c => c.type === ''))
  }
})

test('readDDL accepts commas and parentheses inside quoted column names', () => {
  const view = readDDL('CREATE VIEW giikin.vw_demo (`part,name`, `left(right)`, plain) AS SELECT a, b, c FROM giikin.src')
  assert.deepEqual(view.columns.map(c => c.name), ['part,name', 'left(right)', 'plain'])
})

test('readDDL rejects escaped backticks that it cannot decode safely', () => {
  assert.throws(() => readDDL("CREATE VIEW giikin.vw_demo (`odd``name`, id) AS SELECT a, b FROM giikin.src"), /view-missing-explicit-columns/)
})

test('readDDL rejects missing or expression based view lists', () => {
  const cases = [
    'CREATE VIEW giikin.vw_demo AS SELECT COALESCE(id, 0) AS id FROM giikin.src',
    'CREATE OR REPLACE VIEW giikin.vw_demo AS SELECT id FROM giikin.src',
    `CREATE VIEW giikin.vw_demo (id, COALESCE(name, '')) AS SELECT id, name FROM giikin.src`,
  ]
  for (const ddl of cases) assert.throws(() => readDDL(ddl), /view-missing-explicit-columns/)
})

test('readDDL rejects empty AS query bodies, including comments only', () => {
  assert.throws(() => readDDL('CREATE VIEW giikin.vw_demo (id) AS'), /view-empty-query/)
  assert.throws(() => readDDL('CREATE OR REPLACE VIEW giikin.vw_demo (id) AS -- comment only'), /view-empty-query/)
})

test('readDDL keeps ordinary table partition parsing', () => {
  const table = readDDL('CREATE TABLE giikin.t (id STRING, value BIGINT) PARTITIONED BY (dt STRING)')
  assert.deepEqual(table.columns.map(c => c.name), ['id', 'value', 'dt'])
})

function fakeRefreshTools(ddl, tableSchema, id = tableId, fullPath = false) {
  const initial = { bizDate: date, cursor: { stage: 'ddl', todo: [id], loaded: 0, count: 0, rows: [] } }
  const initialB64 = gzipSync(Buffer.from(JSON.stringify(initial))).toString('base64')
  const writes = new Map()
  const tools = {
    async glob() { return { paths: [fullPath ? 'E:/fixture/run-00000.b64' : 'run-00000.b64'] } },
    async read({ offset = 1, limit = 1000 }) {
      const lines = initialB64.split(/\r?\n/)
      return { lines: lines.slice(offset - 1, offset - 1 + limit).map((text, i) => ({ number: offset + i, text })), totalLines: lines.length }
    },
    async write({ file_path, content }) { writes.set(file_path, content); return { path: file_path, bytes: content.length } },
  }
  tools['mcp__data-mcp__get_table_ddl'] = async () => ({ structuredContent: { ddl } })
  if(tableSchema) tools['mcp__data-mcp__mc_admin'] = async () => ({ structuredContent: tableSchema })
  return { tools, writes }
}

test('refresh records malformed DDL as a gap and completes the batch', async () => {
  const cases = [
    ['CREATE VIEW giikin.vw_demo AS SELECT id FROM giikin.src', 'view-missing-explicit-columns'],
    ['CREATE OR REPLACE VIEW giikin.vw_demo AS SELECT id FROM giikin.src', 'view-missing-explicit-columns'],
    [`CREATE VIEW giikin.vw_demo (id, COALESCE(name, '')) AS SELECT id, name FROM giikin.src`, 'view-missing-explicit-columns'],
    ['CREATE OR REPLACE VIEW giikin.vw_demo (id) AS', 'view-empty-query'],
    ['CREATE TABLE giikin.vw_demo (`odd``name` STRING)', 'bad-column'],
  ]
  for (const [ddl, expected] of cases) {
    const { tools, writes } = fakeRefreshTools(ddl)
    const result = await refresh(tools, { dir: 'fixture', date, budgetMs: 1000 })
    assert.equal(result.done, true)
    const raw = writes.get('fixture/run-00001.b64').replace(/\s/g, '')
    const part = JSON.parse(gunzipSync(Buffer.from(raw, 'base64')).toString('utf8'))
    assert.equal(part.failures[tableId], expected)
  }
})

test('refresh uses mc_admin schema fallback for non-view MaxCompute objects', async () => {
  const id = 'giikin.dwd_demo'
  const tableSchema = { columns: [{ name: 'id', type: 'STRING', comment: '' }], partition_keys: [{ name: 'dt', type: 'STRING', comment: '' }] }
  const { tools, writes } = fakeRefreshTools(null, tableSchema, id)
  const result = await refresh(tools, { dir: 'fixture', date, budgetMs: 1000 })
  assert.equal(result.done, true)
  const raw = writes.get('fixture/run-00001.b64').replace(/\s/g, '')
  const part = JSON.parse(gunzipSync(Buffer.from(raw, 'base64')).toString('utf8'))
  assert.deepEqual(part.schemas[id].columns.map(c => c.name), ['id', 'dt'])
  assert.equal(part.failures[id], undefined)
})

test('refresh resumes when glob returns absolute batch paths', async () => {
  const id = 'giikin.dwd_resume_demo'
  const tableSchema = { columns: [{ name: 'id', type: 'STRING', comment: '' }], partition_keys: [] }
  const { tools, writes } = fakeRefreshTools(null, tableSchema, id, true)
  const result = await refresh(tools, { dir: 'fixture', date, budgetMs: 1000 })
  assert.equal(result.done, true)
  assert.ok(writes.has('fixture/run-00001.b64'))
})
test('collector classifies missing objects and schema permissions', async () => {
  const tools = {
    async ['mcp__data-mcp__mc_admin']({ table }) {
      const message = table === 'missing_table' ? 'NoSuchObject: Table not found' : 'permission denied for table'
      return { content: [{ text: JSON.stringify({ error: 'request_error', message }) }] }
    },
  }
  const api = collector(tools)
  await assert.rejects(() => api.metadata('giikin.missing_table'), /object-not-found/)
  await assert.rejects(() => api.metadata('giikin.secret_table'), /schema-access-denied/)
})
test('ddl preserves specific metadata errors when both schema paths fail', async () => {
  const tools = {
    async ['mcp__data-mcp__mc_admin']({ table }) {
      const message = table === 'missing_table' ? 'NoSuchObject: Table not found' : 'permission denied for table'
      return { content: [{ text: JSON.stringify({ error: 'request_error', message }) }] }
    },
    async ['mcp__data-mcp__get_table_ddl']() {
      return { content: [{ text: JSON.stringify({ error: 'request_error', message: '无 DDL' }) }] }
    },
  }
  const api = collector(tools)
  await assert.rejects(() => api.ddl('giikin.missing_table'), /object-not-found/)
  await assert.rejects(() => api.ddl('giikin.secret_table'), /schema-access-denied/)
})
test('get_table_ddl classifies direct permission and missing errors', async () => {
  const tools = {
    async ['mcp__data-mcp__get_table_ddl']({ table_guid }) {
      const message = table_guid.endsWith('missing') ? 'NoSuchObject: Table not found' : 'insufficient permission'
      return { content: [{ text: JSON.stringify({ error: 'request_error', message }) }] }
    },
  }
  const api = collector(tools)
  await assert.rejects(() => api.ddl('giikin.vw_missing'), /object-not-found/)
  await assert.rejects(() => api.ddl('giikin.vw_permission'), /schema-access-denied/)
})

test('ddl keeps metadata error when fallback DDL is malformed', async () => {
  const tools = {
    async ['mcp__data-mcp__mc_admin']() {
      return { content: [{ text: JSON.stringify({ error: 'request_error', message: 'NoSuchObject: Table not found' }) }] }
    },
    async ['mcp__data-mcp__get_table_ddl']() {
      return { structuredContent: { ddl: 'CREATE TABLE giikin.missing_table (`odd``name` STRING)' } }
    },
  }
  const api = collector(tools)
  await assert.rejects(() => api.ddl('giikin.missing_table'), /object-not-found/)
})
