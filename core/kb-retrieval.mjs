import { lstat, readdir, readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';

const EXCLUDED_SCOPE = [
  'knowledge 外的所有路径（含 docs/task-log、inbox）',
  'knowledge 内非白名单路径、归档（含 pitfalls-archive）、examples、backup',
  '符号链接、硬链接、目录联接、路径逃逸、超出 2 MiB 的文件',
];
const BLOCKED = /(?:^|[-_. ])(?:archives?|archived|backups?|examples?|candidates?|reviews?|logs?|task-log|pitfalls-harness)(?:$|[-_. ])/i;
const MAX_FILE_BYTES = 2 * 1024 * 1024;
const MAX_SNIPPET = 800;

function normalizeQuery(query) {
  if (typeof query !== 'string' || !query.trim() || query.length > 300 || /[\p{Cc}\p{Cf}]/u.test(query)) {
    throw new TypeError('query 必须是 1–300 字符的非空文本，且不能含控制字符。');
  }
  const text = query.trim().normalize('NFKC');
  if (sensitive(text) || /-----BEGIN .*PRIVATE KEY-----/.test(text)) {
    throw new TypeError('query 不得包含凭据值。');
  }
  const terms = text.toLocaleLowerCase('en-US').match(/[\p{L}\p{N}_]+(?:[.\-][\p{L}\p{N}_]+)*/gu) ?? [];
  if (!terms.length || terms.length > 16) throw new TypeError('query 必须包含 1–16 个中文、英文或数字检索词。');
  return { text, terms: [...new Set(terms)] };
}

function sensitive(line) {
  return /(?:authorization\s*:\s*\S|\b(?:bearer|basic)\s+[A-Za-z0-9+/_.=\-]{8,}|\b(?:cookie|set-cookie)\s*[:=]\s*\S|(?:api[_ -]?key|access[_ -]?key(?:[_ -]?(?:id|secret))?|secret|password|passwd|token|口令|密码|密钥)\s*["'`]*\s*[:=：]\s*\S|\b(?:AKIA|LTAI)[A-Za-z0-9]{12,}|\bsk-[A-Za-z0-9_-]{16,}|https?:\/\/[^\s/@]+:[^\s/@]+@)/i.test(line);
}

function safeLines(lines) {
  let privateKey = false;
  return lines.map((line) => {
    if (/-----BEGIN .*PRIVATE KEY-----/.test(line)) privateKey = true;
    const hidden = privateKey || sensitive(line);
    if (/-----END .*PRIVATE KEY-----/.test(line)) privateKey = false;
    return hidden ? '[敏感内容已隐藏]' : line;
  });
}

function inside(root, target) {
  const relative = path.relative(root, target);
  return relative === '' || (!path.isAbsolute(relative) && relative !== '..' && !relative.startsWith(`..${path.sep}`));
}

async function safeStat(root, target) {
  try {
    const stat = await lstat(target);
    if (stat.isSymbolicLink() || (stat.isFile() && stat.nlink > 1) || !inside(root, await realpath(target))) return null;
    return stat;
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

async function allowedFiles(root) {
  const knowledge = path.join(root, 'knowledge');
  if (!(await safeStat(root, knowledge))?.isDirectory()) return [];
  const files = [];
  async function add(file) {
    const stat = await safeStat(root, file);
    if (stat?.isFile() && stat.size <= MAX_FILE_BYTES) files.push(file);
  }
  for (const name of ['boot.md', 'index.md', 'README.md']) await add(path.join(knowledge, name));
  async function directory(dir, recursive) {
    if (!(await safeStat(root, dir))?.isDirectory()) return;
    const entries = await readdir(dir, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name, 'en'));
    for (const entry of entries) {
      if (entry.isSymbolicLink() || BLOCKED.test(entry.name) || /归档|备份|候选|审核|日志/.test(entry.name)) continue;
      const file = path.join(dir, entry.name);
      if (entry.isDirectory() && recursive) await directory(file, true);
      else if (entry.isFile() && entry.name.endsWith('.md')) await add(file);
    }
  }
  await directory(path.join(knowledge, 'skills'), false);
  await directory(path.join(knowledge, 'agents'), false);
  await directory(path.join(knowledge, 'standards'), true);
  return files;
}

function sections(lines) {
  const headings = [];
  let fence = null;
  for (let index = 0; index < lines.length; index++) {
    const marker = lines[index].match(/^ {0,3}(`{3,}|~{3,})/);
    if (marker) {
      if (!fence) fence = marker[1];
      else if (marker[1][0] === fence[0] && marker[1].length >= fence.length) fence = null;
      continue;
    }
    if (fence) continue;
    const heading = lines[index].match(/^ {0,3}#{1,6}\s+(.+?)\s*#*\s*$/);
    if (heading) headings.push({ start: index, title: heading[1] });
    const card = lines[index].match(/^§ \[(table|preference|env|pitfall)\]\s*(.*)$/);
    if (card) {
      const content = card[2].trim();
      const leadingBold = content.match(/^\*\*(.+?)\*\*/);
      const title = (leadingBold?.[1] ?? content.split(/\*\*|[。！？；;]/, 1)[0]).trim().slice(0, 200);
      headings.push({ start: index, title: title || `§ [${card[1]}]`, kind: card[1] });
    }
  }
  if (!headings.length || headings[0].start > 0) headings.unshift({ start: 0, title: '文件说明' });
  return headings.map((heading, index) => ({ ...heading, end: (headings[index + 1]?.start ?? lines.length) - 1 }));
}

function fold(value) { return value.normalize('NFKC').toLocaleLowerCase('en-US'); }

function snippetFor(lines, section, terms) {
  let anchor = section.start;
  for (let index = section.start; index <= section.end; index++) {
    if (terms.some((term) => fold(lines[index]).includes(term))) { anchor = index; break; }
  }
  const start = Math.max(section.start, anchor - 1);
  const selected = [];
  let length = 0;
  let end = start;
  for (let index = start; index <= section.end && selected.length < 12; index++) {
    const available = MAX_SNIPPET - length - (selected.length ? 1 : 0);
    if (available <= 0) break;
    const line = lines[index];
    selected.push(line.length > available ? `${line.slice(0, Math.max(0, available - 1))}…` : line);
    length += selected.at(-1).length + (selected.length > 1 ? 1 : 0);
    end = index;
    if (line.length > available) break;
  }
  return { line: start + 1, end_line: end + 1, snippet: selected.join('\n') };
}

export class KnowledgeDriftError extends Error {
  constructor(relative) { super('已接纳知识在检索期间发生变化，本次不返回正文；请运行check并重新审核。'); this.name = 'KnowledgeDriftError'; this.code = 'ACCEPTED_CONTENT_CHANGED'; this.path = relative; }
}

/** 只读正式知识白名单；按章节返回定位与脱敏片段。sha256 是源文件字节的摘要。 */
export async function searchKnowledge(root, query, { limit = 5, allowedPaths, expectedHashes } = {}) {
  const { text, terms } = normalizeQuery(query);
  if (typeof root !== 'string' || !root.trim()) throw new TypeError('root 必须是知识库根目录路径。');
  if (!Number.isInteger(limit) || limit < 1 || limit > 20) throw new RangeError('limit 必须是 1–20 的整数。');
  if (allowedPaths !== undefined && !(allowedPaths instanceof Set)) throw new TypeError('allowedPaths 必须是相对路径 Set。');
  if (expectedHashes !== undefined && (!(expectedHashes instanceof Map) || [...expectedHashes.values()].some(value => typeof value !== 'string' || !/^[a-f0-9]{64}$/.test(value)))) throw new TypeError('expectedHashes 必须是路径到SHA-256的Map。');
  const absoluteRoot = path.resolve(root);
  const rootStat = await lstat(absoluteRoot);
  if (!rootStat.isDirectory()) throw new TypeError('root 必须是真实目录，不能经过符号链接或目录联接。');
  for (let ancestor = absoluteRoot; ; ancestor = path.dirname(ancestor)) {
    if ((await lstat(ancestor)).isSymbolicLink()) throw new TypeError('root 必须是真实目录，不能经过符号链接或目录联接。');
    if (path.dirname(ancestor) === ancestor) break;
  }
  const canonicalRoot = await realpath(absoluteRoot);
  const matches = [];
  for (const file of await allowedFiles(canonicalRoot)) {
    const relative = path.relative(canonicalRoot, file).split(path.sep).join('/');
    if (allowedPaths !== undefined && !allowedPaths.has(relative)) continue;
    if (expectedHashes !== undefined && !expectedHashes.has(relative)) continue;
    // 再次核对目标，避免遍历后被替换成链接。
    if (!(await safeStat(canonicalRoot, file))?.isFile()) continue;
    const bytes = await readFile(file);
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    if (expectedHashes !== undefined && expectedHashes.get(relative) !== sha256) throw new KnowledgeDriftError(relative);
    if (bytes.length > MAX_FILE_BYTES) continue;
    const lines = safeLines(bytes.toString('utf8').replace(/^\uFEFF/, '').split(/\r?\n/));
    for (const section of sections(lines)) {
      const body = fold(lines.slice(section.start, section.end + 1).join('\n'));
      if (!terms.every((term) => body.includes(term))) continue;
      const title = section.title.slice(0, 200);
      const titleFolded = fold(title);
      const score = terms.reduce((sum, term) => sum + (titleFolded.includes(term) ? 20 : 1), 0)
        + (section.kind && terms.some((term) => titleFolded.includes(term)) ? 10 : 0)
        + (terms.some((term) => /^pit-\d{8}-\d+$/i.test(term) && titleFolded.includes(term)) ? 50 : 0);
      matches.push({ score, path: relative, title, sha256, ...snippetFor(lines, section, terms), ...(section.kind ? { kind: section.kind } : {}) });
    }
  }
  matches.sort((a, b) => b.score - a.score || a.path.localeCompare(b.path, 'en') || a.line - b.line);
  return {
    query: text,
    results: matches.slice(0, limit).map(({ score, ...result }) => result),
    excluded_scope: [...EXCLUDED_SCOPE],
  };
}
