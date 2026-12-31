#!/usr/bin/env node
// 从 knowledge/ Markdown 链接派生可查询链接图；索引落 runtime/memory-index.json。
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const INDEX_REL = 'runtime/memory-index.json';
const INDEX_VERSION = 1;
const MAX_FILE_BYTES = 2 * 1024 * 1024;
const BLOCKED = /(?:^|[-_. ])(?:archives?|archived|backups?|examples?|candidates?|reviews?|logs?|task-log|pitfalls-harness)(?:$|[-_. ])/i;

function fold(value) {
  return value.normalize('NFKC').toLocaleLowerCase('en-US');
}

function rel(root, p) {
  return path.relative(root, p).split(path.sep).join('/');
}

function inside(root, target) {
  const relative = path.relative(root, target);
  return relative === '' || (!path.isAbsolute(relative) && relative !== '..' && !relative.startsWith(`..${path.sep}`));
}

function walkMarkdown(dir, root, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isSymbolicLink()) continue;
    if (BLOCKED.test(e.name) || /归档|备份|候选|审核|日志/.test(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walkMarkdown(p, root, out);
    else if (e.isFile() && e.name.endsWith('.md')) {
      try {
        const st = fs.lstatSync(p);
        if (st.isSymbolicLink() || st.nlink > 1 || st.size > MAX_FILE_BYTES) continue;
        const real = fs.realpathSync(p);
        if (!inside(root, real)) continue;
        out.push(p);
      } catch {
        // skip unreadable
      }
    }
  }
  return out;
}

function allowedKnowledgeFiles(root) {
  const knowledge = path.join(root, 'knowledge');
  const files = [];
  for (const name of ['boot.md', 'index.md', 'README.md']) {
    const p = path.join(knowledge, name);
    if (fs.existsSync(p) && fs.lstatSync(p).isFile()) files.push(p);
  }
  walkMarkdown(path.join(knowledge, 'skills'), root, files);
  walkMarkdown(path.join(knowledge, 'agents'), root, files);
  walkMarkdown(path.join(knowledge, 'standards'), root, files);
  walkMarkdown(path.join(knowledge, 'pitfalls'), root, files);
  // de-dupe
  return [...new Set(files.map((f) => fs.realpathSync(f)))];
}

function stripCode(text) {
  return text.replace(/^ {0,3}(`{3,}|~{3,})[\s\S]*?^ {0,3}\1[^\n]*$/gm, '');
}

function extractTitle(text, fallback) {
  const h = text.match(/^#{1,3}\s+(.+)$/m);
  return (h?.[1] ?? fallback).trim().slice(0, 200);
}

function extractLinks(fromRel, text, root) {
  const body = stripCode(text);
  const edges = [];
  for (const m of body.matchAll(/\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
    const raw = m[1].replace(/^<|>$/g, '');
    if (/^(?:[a-z][\w+.-]*:|#)/i.test(raw)) continue;
    const noHash = decodeURIComponent(raw.split('#')[0] || '');
    if (!noHash) continue;
    const abs = path.resolve(path.join(root, path.dirname(fromRel)), noHash);
    if (!inside(path.join(root, 'knowledge'), abs) && !inside(root, abs)) continue;
    if (!fs.existsSync(abs)) continue;
    let toRel = rel(root, abs).split(path.sep).join('/');
    if (!toRel.startsWith('knowledge/')) continue;
    edges.push({ from: fromRel, to: toRel, kind: 'md-link' });
  }
  // backtick route tokens in boot/index style
  if (fromRel === 'knowledge/boot.md' || fromRel === 'knowledge/index.md') {
    for (const m of body.matchAll(/`([^`\n]+)`/g)) {
      const token = m[1].replaceAll('\\', '/');
      if (/[<*\s]/.test(token)) continue;
      let candidate = null;
      if (/^(skills|agents|standards|pitfalls)\/.+\.md$/.test(token)) {
        candidate = path.join(root, 'knowledge', token);
      } else if (/^[a-z0-9][\w.-]*\.md$/i.test(token)) {
        const tries = ['', 'skills', 'standards', 'standards/references', 'agents', 'pitfalls']
          .map((d) => path.join(root, 'knowledge', d, token));
        candidate = tries.find((p) => fs.existsSync(p)) ?? null;
      }
      if (candidate && fs.existsSync(candidate)) {
        edges.push({ from: fromRel, to: rel(root, candidate), kind: 'route-ref' });
      }
    }
  }
  // PIT mentions → pitfalls skill / archive anchors as node ids
  for (const m of body.matchAll(/\bPIT-(\d{8}-\d+)\b/g)) {
    const pit = `PIT-${m[1]}`;
    edges.push({ from: fromRel, to: `pit:${pit}`, kind: 'pit-ref' });
  }
  return edges;
}

function nodeIdFor(relPath) {
  return relPath;
}

export function buildMemoryIndex(root) {
  const absoluteRoot = path.resolve(root);
  const files = allowedKnowledgeFiles(absoluteRoot);
  const nodes = {};
  const edges = [];
  const seenEdge = new Set();

  for (const file of files) {
    const bytes = fs.readFileSync(file);
    if (bytes.length > MAX_FILE_BYTES) continue;
    const text = bytes.toString('utf8').replace(/^\uFEFF/, '');
    const relative = rel(absoluteRoot, file);
    const title = extractTitle(text, path.basename(relative, '.md'));
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    nodes[nodeIdFor(relative)] = {
      id: relative,
      path: relative,
      title,
      sha256,
      bytes: bytes.length,
      terms: [...new Set(fold(`${title}\n${text.slice(0, 4000)}`).match(/[\p{L}\p{N}_]+(?:[.-][\p{L}\p{N}_]+)*/gu) ?? [])].slice(0, 400),
    };
    for (const edge of extractLinks(relative, text, absoluteRoot)) {
      const key = `${edge.from}>${edge.to}:${edge.kind}`;
      if (seenEdge.has(key)) continue;
      seenEdge.add(key);
      edges.push(edge);
      if (edge.to.startsWith('pit:') && !nodes[edge.to]) {
        nodes[edge.to] = { id: edge.to, path: null, title: edge.to.slice(4), sha256: null, bytes: 0, terms: [fold(edge.to.slice(4))] };
      }
    }
  }

  // ensure edge endpoints that are files exist as nodes if present on disk
  for (const edge of edges) {
    if (!nodes[edge.to] && edge.to.startsWith('knowledge/')) {
      const abs = path.join(absoluteRoot, edge.to);
      if (fs.existsSync(abs)) {
        const bytes = fs.readFileSync(abs);
        const text = bytes.toString('utf8').replace(/^\uFEFF/, '');
        nodes[edge.to] = {
          id: edge.to,
          path: edge.to,
          title: extractTitle(text, path.basename(edge.to, '.md')),
          sha256: createHash('sha256').update(bytes).digest('hex'),
          bytes: bytes.length,
          terms: [],
        };
      }
    }
  }

  return {
    version: INDEX_VERSION,
    built_at: new Date().toISOString(),
    root: absoluteRoot,
    node_count: Object.keys(nodes).length,
    edge_count: edges.length,
    nodes,
    edges,
  };
}

export function indexPath(root) {
  return path.join(path.resolve(root), INDEX_REL);
}

export function saveMemoryIndex(root, index = buildMemoryIndex(root)) {
  const target = indexPath(root);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, `${JSON.stringify(index, null, 2)}\n`, 'utf8');
  return { status: 'ok', path: INDEX_REL, node_count: index.node_count, edge_count: index.edge_count, built_at: index.built_at };
}

export function loadMemoryIndex(root, { buildIfMissing = true } = {}) {
  const target = indexPath(root);
  if (!fs.existsSync(target)) {
    if (!buildIfMissing) return null;
    const built = buildMemoryIndex(root);
    saveMemoryIndex(root, built);
    return built;
  }
  return JSON.parse(fs.readFileSync(target, 'utf8'));
}

export function graphNeighbors(root, id, { depth = 1, limit = 20 } = {}) {
  if (typeof id !== 'string' || !id.trim()) throw new TypeError('id 必须是节点路径或 pit:PIT-…');
  if (!Number.isInteger(depth) || depth < 1 || depth > 3) throw new RangeError('depth 必须是 1–3');
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new RangeError('limit 必须是 1–100');
  const index = loadMemoryIndex(root);
  const start = id.trim();
  if (!index.nodes[start]) {
    // allow basename / pit bare forms
    const alt = Object.keys(index.nodes).find((k) => k === start || k.endsWith(`/${start}`) || k === `pit:${start}` || k === `pit:PIT-${start.replace(/^PIT-/i, '')}`);
    if (!alt) return { status: 'ok', id: start, found: false, nodes: [], edges: [], paths: [] };
    return graphNeighbors(root, alt, { depth, limit });
  }

  const adj = new Map();
  for (const e of index.edges) {
    if (!adj.has(e.from)) adj.set(e.from, []);
    if (!adj.has(e.to)) adj.set(e.to, []);
    adj.get(e.from).push(e);
    adj.get(e.to).push({ from: e.to, to: e.from, kind: `${e.kind}:rev`, via: e });
  }

  const visited = new Set([start]);
  const edges = [];
  const paths = [];
  let frontier = [{ id: start, path: [start] }];
  for (let d = 0; d < depth; d++) {
    const next = [];
    for (const cur of frontier) {
      for (const e of adj.get(cur.id) ?? []) {
        const dest = e.to;
        const pathIds = [...cur.path, dest];
        edges.push({ from: e.from, to: e.to, kind: e.kind });
        paths.push({ nodes: pathIds, depth: pathIds.length - 1 });
        if (!visited.has(dest)) {
          visited.add(dest);
          next.push({ id: dest, path: pathIds });
        }
        if (visited.size >= limit + 1) break;
      }
      if (visited.size >= limit + 1) break;
    }
    frontier = next;
    if (visited.size >= limit + 1) break;
  }

  const nodes = [...visited].slice(0, limit + 1).map((nid) => {
    const n = index.nodes[nid] ?? { id: nid, path: null, title: nid };
    return { id: n.id, path: n.path, title: n.title, sha256: n.sha256 ?? null };
  });

  return {
    status: 'ok',
    id: start,
    found: true,
    depth,
    nodes,
    edges: edges.slice(0, limit * 4),
    paths: paths.slice(0, limit),
  };
}

/** 给 recall 用：在关键词命中基础上，按图邻接加权。 */
export function boostWithGraph(root, hits, { neighborBonus = 8, limitNeighbors = 8, buildIfMissing = true } = {}) {
  if (!hits?.length) return { hits, graph: [] };
  const index = loadMemoryIndex(root, { buildIfMissing }) ?? { nodes: {}, edges: [] };
  const hitPaths = new Set(hits.map((h) => h.path));
  const bonus = new Map();
  const graphExtra = [];
  for (const hit of hits) {
    for (const e of index.edges) {
      if (e.from !== hit.path && e.to !== hit.path) continue;
      const other = e.from === hit.path ? e.to : e.from;
      if (hitPaths.has(other)) {
        bonus.set(hit.path, (bonus.get(hit.path) ?? 0) + 2);
        continue;
      }
      const node = index.nodes[other];
      if (!node?.path) continue;
      bonus.set(other, (bonus.get(other) ?? 0) + neighborBonus);
      if (graphExtra.length < limitNeighbors) {
        graphExtra.push({
          path: node.path,
          title: node.title,
          via: hit.path,
          kind: e.kind,
          sha256: node.sha256,
        });
      }
    }
  }
  const rescored = hits.map((h) => ({ ...h, graph_bonus: bonus.get(h.path) ?? 0 }));
  rescored.sort((a, b) => (b.graph_bonus - a.graph_bonus) || a.path.localeCompare(b.path, 'en'));
  return { hits: rescored, graph: graphExtra };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.resolve(process.argv[2] || path.join(path.dirname(fileURLToPath(import.meta.url)), '..'));
  const result = saveMemoryIndex(root);
  console.log(JSON.stringify(result, null, 2));
}
