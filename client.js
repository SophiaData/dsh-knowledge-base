window.__ModuleLoader__.load({
  id: '@local/dsh-knowledge-base',
  factory(require) {
    const React = require('react');
    const { createElement: h, useEffect, useMemo, useState, useRef, useCallback } = React;
    const panelId = 'dsh-knowledge-base';
    const storageKey = `${panelId}:view`;
    const types = ['table', 'rule', 'incident', 'guide'];
    const states = ['formal', 'pending', 'archived'];
    const stringCodec = { mode: 'strict', typeSymbol: 'string', create: () => ({ parse(value) { if (typeof value !== 'string') throw new TypeError('Expected string'); return value; } }) };
    const objectCodec = { mode: 'strict', typeSymbol: 'object', create: () => ({ parse(value) { return value; } }) };
    const descriptor = {
      id: 'knowledgeBase/query', service: 'knowledgeBase', namespace: 'knowledgeBase', method: 'query', invocation: { kind: 'direct' },
      parameters: ['action', 'payload'].map(name => ({ name, wire: name, source: 'json', codec: stringCodec })), result: objectCodec,
    };
    async function request(ctx, action, input) {
      const reply = await ctx.get('remote.knowledgeBase').query(action, JSON.stringify(input));
      if (!reply?.ok || !reply.value || typeof reply.value !== 'object') throw new Error(`Knowledge base request failed: ${action}`);
      if (typeof reply.value.error === 'string' && reply.value.error) { const error = new Error(reply.value.error); error.publicMessage = reply.value.error; throw error; }
      return reply.value;
    }
    async function loadAtlas(ctx, live) {
      if (typeof DecompressionStream !== 'function') return request(ctx,'metagraph',{});
      const parts=[]; let revision; let offset=0;
      while(live()) {
        const part=await request(ctx,'metagraph',{encoding:'gzip',offset,revision});
        if (!offset && Array.isArray(part.tables)) return part;
        if (!part.revision || (revision && revision!==part.revision) || part.offset!==offset || !part.payload) throw new Error('Snapshot mismatch');
        revision=part.revision;
        const bytes=Uint8Array.from(atob(part.payload),c=>c.charCodeAt(0));
        parts.push(bytes); offset+=bytes.length;
        if (offset===part.size) {
          const stream=new Blob(parts).stream().pipeThrough(new DecompressionStream('gzip'));
          return new Response(stream).json();
        }
        if (offset>part.size) throw new Error('Snapshot size mismatch');
      }
    }
    const messages = {
      nav: ['知识库', 'Knowledge base'], title: ['数仓知识库', 'Data warehouse knowledge base'],
      localSource: ['本机数仓知识库', 'Local warehouse knowledge base'], selectionMissing: ['原条目已不可用，请重新选择。', 'The previous entry is unavailable. Select another.'], version: ['版本', 'Version'], versionLoading: ['读取中…', 'Loading…'], versionUnknown: ['暂不可用', 'Unavailable'], source: ['来源', 'Source'], manage: ['前往插件管理', 'Manage plugins'], manageHint: ['通过 DSH 插件管理更新', 'Update through DSH plugin management'],
      search: ['搜索', 'Search'], placeholder: ['搜索表名、口径定义、命名规范或排障记录...', 'Search tables, definitions, naming rules or troubleshooting...'], clear: ['清空搜索', 'Clear search'], filters: ['按分类筛选', 'Filter by category'], all: ['全部', 'All'], rule: ['规范', 'Standard'], table: ['表口径', 'Table'], incident: ['排障', 'Troubleshooting'], guide: ['导航', 'Guide'],
      formal: ['正式知识', 'Formal'], pending: ['待审核', 'Pending'], archived: ['已归档', 'Archived'], status: ['知识状态', 'Knowledge status'],
      results: ['知识条目', 'Knowledge entries'], browse: ['目录浏览', 'Browse directory'], loading: ['正在加载…', 'Loading…'], searchError: ['加载失败，请重试。', 'Could not load entries. Try again.'], empty: ['暂无匹配条目。', 'No matching entries.'], filteredEmpty: ['此分类下没有匹配条目。', 'No entries in this category.'], loadMore: ['加载更多', 'Load more'], noMore: ['已显示全部条目', 'All entries shown'], close: ['关闭详情', 'Close details'], back: ['返回列表', 'Back to list'], detail: ['原文详情', 'Document detail'], choose: ['选择左侧条目阅读原文', 'Select an entry to read its source'], readLoading: ['正在读取原文…', 'Loading document…'], readError: ['读取原文失败。', 'Could not load document.'], retry: ['重试', 'Retry'], refreshList: ['刷新列表', 'Refresh list'], stale: ['出处已失效，刷新列表后重新读取。', 'This citation is stale. Refresh the list to read again.'], original: ['原文源码', 'Source'], reading: ['阅读视图', 'Reading view'], code: ['代码', 'Code'], plain: ['纯文本', 'Plain text'], line: ['第 %s 行', 'Line %s'], lineRange: ['第 %s 行', 'Lines %s'], expand: ['展开上下文', 'Expand context'], collapse: ['收起上下文', 'Collapse context'], copy: ['复制原文与出处', 'Copy text and citation'], copyCitation: ['复制出处', 'Copy citation'], copyCode: ['复制代码', 'Copy code'], copied: ['已复制', 'Copied'], copyError: ['复制失败，请手动复制。', 'Copy failed. Copy manually.'], verifyHint: ['线上字段与分区仍需另行核验。', 'Verify live columns and partitions separately.'], sections: ['本节目录', 'In this section'], shortcuts: ['搜索 / 或 Ctrl/Cmd+K · 切换阅读 M · 上下选择 ↑ ↓ · 关闭 Esc', 'Search / or Ctrl/Cmd+K · Toggle view M · Navigate ↑ ↓ · Close Esc'],
      favorites:['我的收藏','Favorites'], recent:['最近阅读','History'], atlas:['表结构血缘','Table lineage'],
      metaScope:['按可见生产目录及节点采集。字段来自 SQL 投影或外表目录同名列推定，旧仓范围及未解析来源不完整。','Visible production metadata, SQL projections and matching foreign columns. Coverage is partial.'],
      favorite:['收藏','Save'], unfavorite:['取消收藏','Unsave'], changed:['原文有更新','Updated'],
      prev:['上一页','Previous'], next:['下一页','Next'], tableRefs:['表名引用','table names'], sectionsCount:['章节','sections'],
      storageFail:['个人记录不可用，请检查 DSH 配置存储或收藏上限。','Local storage unavailable.'],
      evidenceHint:['主题域 → 表名或域名提及 → 原文章节。仅表示文档证据，不是生产血缘。点击节点查看证据。','Domain → table or mention → source section. Documentary evidence, not lineage. Click to read.'],
      unavailable:['条引用已变更或不可用','unavailable references'], memoryTitle:['知识与记忆','Knowledge & Memory'],
      paperTitle: ['DSH 数仓知识库 — 纸感阅读风 ·', 'DSH Knowledge Base — Paper Reader ·'],
      resultHint: ['%s 条 · 点击任意卡片进入沉浸阅读', '%s entries · Select any card to read'],
      exportView: ['导出', 'Export'], share: ['分享', 'Share'], fullscreen: ['切换宽屏', 'Toggle wide'],
    };
    const styles = `
.dsh-kb {
  --kb-paper: #fffdf9; --kb-layer: #f4eee4; --kb-soft: #ece4d6;
  --kb-line: #e7ded0; --kb-accent: #a65c26; --kb-text: #2e2822; --kb-muted: #8a7e70;
  --kb-error: #b43b2f; --kb-desk: #ece5da; --kb-category: #b4621f;
  --kb-hover: rgba(74,54,34,.06); --kb-active: rgba(74,54,34,.10);
  --kb-hit: #f3e2c8; --kb-shadow: 0 4px 14px rgba(90,66,36,.07);
  container-type: inline-size; position: relative; display: flex; flex-direction: column; flex: 1; width: 100%; height: 100%; min-width: 0; min-height: 0; overflow: hidden;
  box-sizing: border-box; background: var(--kb-desk); color: var(--kb-text); color-scheme: light; font-size: 15px; line-height: 1.6; padding: 16px 32px 18px; scrollbar-color: rgba(130,110,85,.45) transparent;
}
.dsh-kb * { box-sizing: border-box; scrollbar-color: rgba(130,110,85,.45) transparent; }
.dsh-kb-shell { container-type: inline-size; display: flex; flex-direction: column; flex: 1; min-height: 0; min-width: 0; width: min(100%, 1180px); margin-inline: auto; border-radius: 28px; overflow: hidden; background: #f5efe5; border: 1px solid rgba(214,201,183,.65); box-shadow: 0 14px 40px rgba(92,68,38,.10); }
.dsh-kb.is-wide { padding: 0; }
.dsh-kb.is-wide .dsh-kb-shell { width: 100%; max-width: none; border-radius: 0; border: 0; box-shadow: none; }
.dsh-kb :where(button) { font: inherit; color: inherit; cursor: pointer; }
.dsh-kb button:disabled { opacity: .55; cursor: default; }
.dsh-kb :is(button, article, [tabindex]):focus-visible { outline: 2px solid var(--kb-accent); outline-offset: -2px; }
.dsh-kb svg { display: block; flex: none; }
.dsh-kb mark { background: var(--kb-hit); color: inherit; border-radius: 3px; }
.dsh-kb-muted { color: var(--kb-muted); }
.dsh-kb-error { color: var(--kb-error); overflow-wrap: anywhere; }
.dsh-kb :is(.dsh-kb-file, .dsh-kb-version, .dsh-kb-num, .dsh-kb-citation, kbd, .dsh-kb-line-num, .dsh-kb-source-head, .dsh-kb-result-line, code, pre) { font-family: ui-monospace, monospace; font-variant-numeric: tabular-nums; }

.dsh-kb-top { display: flex; flex-direction: column; gap: 12px; flex: none; padding: 16px 28px 14px; min-width: 0; background: #fffdf9; }
.dsh-kb-head-row { display: flex; align-items: center; gap: 10px; min-width: 0; }
.dsh-kb-brand { display: flex; align-items: center; gap: 8px; min-width: 0; flex: 1 1 auto; }
.dsh-kb-brand h1 { margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 17px; font-weight: 660; letter-spacing: -.01em; color: #2b251f; }
.dsh-kb-actions { display: flex; align-items: center; gap: 3px; flex: none; min-width: 0; color: #71665a; }
.dsh-kb .dsh-kb-state { appearance: none; -webkit-appearance: none; border: 0; background: transparent; border-radius: 999px; padding: 4px 7px; font: inherit; font-size: 12px; color: #7e7366; cursor: pointer; max-width: 76px; }
.dsh-kb .dsh-kb-state:hover { background: var(--kb-hover); }
.dsh-kb :is(.dsh-kb-icon, .dsh-kb-button, .dsh-kb-version) { display: inline-flex; align-items: center; justify-content: center; gap: 5px; flex: none; border: 0; border-radius: 999px; background: transparent; white-space: nowrap; font-size: 12px; padding: 4px 7px; min-height: 26px; }
.dsh-kb :is(.dsh-kb-icon, .dsh-kb-button, .dsh-kb-version):not(:disabled):hover { background: var(--kb-hover); }
.dsh-kb .dsh-kb-icon { width: 30px; height: 30px; padding: 0; min-height: 0; color: #6f6458; }
.dsh-kb .dsh-kb-button { border: 1px solid var(--kb-line); border-radius: 10px; }
.dsh-kb .dsh-kb-export { display: inline-flex; align-items: center; justify-content: center; gap: 4px; flex: none; height: 30px; padding: 0 10px; border: 1px solid #e9e1d5; border-radius: 999px; background: #fffdf9; color: #5a5148; font-size: 12px; white-space: nowrap; box-shadow: 0 1px 2px rgba(90,66,36,.04); }
.dsh-kb .dsh-kb-export:hover { background: #f9f4ec; }
.dsh-kb .dsh-kb-version { margin: 0 0 0 2px; padding: 0; width: 16px; height: 16px; min-height: 0; }
.dsh-kb .dsh-kb-version [role=status] { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.dsh-kb-dot { width: 6px; height: 6px; border-radius: 50%; background: #cfc4b6; }
.dsh-kb-dot.is-ready { background: var(--kb-accent); }
.dsh-kb-search { display: flex; align-items: center; gap: 10px; min-width: 0; height: 46px; padding: 0 15px; border: 1px solid #e9e1d5; border-radius: 14px; background: #f9f6f0; color: #a39787; }
.dsh-kb-search:focus-within { border-color: var(--kb-accent); box-shadow: 0 0 0 3px rgba(166,92,38,.08); }
.dsh-kb-search input { width: 0; flex: 1; min-width: 0; font: inherit; font-size: 14px; color: var(--kb-text); outline: none; border: 0; padding: 0; background: transparent; }
.dsh-kb-search input::placeholder { color: #a39787; }
.dsh-kb-search kbd { white-space: nowrap; font-size: 10px; color: #b0a597; }

.dsh-kb-workspace { display: grid; grid-template-columns: minmax(0, 1fr); gap: 20px; flex: 1; min-width: 0; min-height: 0; background: #f5efe5; padding: 0 28px 20px; }
.dsh-kb-workspace.is-desktop-detail { grid-template-columns: minmax(250px, 320px) minmax(0, 1fr); }
.dsh-kb-list-pane { display: flex; flex-direction: column; min-width: 0; min-height: 0; }
.dsh-kb-workspace:not(.is-desktop-detail) .dsh-kb-list-pane { width: 100%; }
.dsh-kb-list-head { display: flex; flex-direction: column; gap: 10px; padding: 18px 0 14px; min-width: 0; }
.dsh-kb-list-filters { display: flex; align-items: center; gap: 12px; min-width: 0; }
.dsh-kb-pills { display: flex; flex: 1; flex-wrap: wrap; gap: 6px; align-items: center; min-width: 0; }
.dsh-kb .dsh-kb-pill { border: 0; border-radius: 999px; padding: 6px 14px; background: transparent; color: #7a6f62; font-size: 13px; white-space: nowrap; flex: none; }
.dsh-kb .dsh-kb-pill:hover { background: var(--kb-hover); }
.dsh-kb .dsh-kb-pill[aria-pressed=true] { background: #e9e0d3; color: #2e2822; font-weight: 650; }
.dsh-kb-list-total { color: #968a7c; font-size: 11px; white-space: nowrap; flex: none; margin-inline-start: auto; }
.dsh-kb-list-scroll { flex: 1; min-height: 0; padding: 2px 4px 16px 0; overflow: auto; overscroll-behavior: contain; scrollbar-width: thin; }
.dsh-kb-items { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 18px; }
.dsh-kb-result { position: relative; display: flex; flex-direction: column; align-items: stretch; gap: 7px; width: 100%; padding: 20px 22px 18px; border: 1px solid rgba(214,200,181,.55); border-radius: 18px; background: #fffdf9; text-align: start; box-shadow: 0 3px 12px rgba(92,68,38,.05); }
.dsh-kb-result:hover { background: #fffefb; border-color: rgba(180,110,55,.32); box-shadow: 0 5px 16px rgba(92,68,38,.08); }
.dsh-kb-result[aria-current=true] { border-color: rgba(166,92,38,.38); box-shadow: 0 5px 16px rgba(92,68,38,.09); }
.dsh-kb-result[aria-current=true]::before { content: ''; position: absolute; inset-block: 16px; inset-inline-start: -1px; width: 3px; border-radius: 7px; background: var(--kb-accent); }
.dsh-kb-workspace:not(.is-desktop-detail) .dsh-kb-result[aria-current=true] { border-color: rgba(214,200,181,.55); box-shadow: 0 3px 12px rgba(92,68,38,.05); }
.dsh-kb-workspace:not(.is-desktop-detail) .dsh-kb-result[aria-current=true]::before { display: none; }
.dsh-kb-result-top { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-width: 0; }
.dsh-kb-result-title, .dsh-kb-result-snippet { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; overflow-wrap: anywhere; }
.dsh-kb-result-title { font-size: 18px; font-weight: 700; line-height: 1.42; color: #29231d; }
.dsh-kb-result-snippet { margin: 0; color: #85796b; font-size: 14px; line-height: 1.65; -webkit-line-clamp: 2; }
.dsh-kb-result-meta { display: flex; align-items: center; min-width: 0; margin-top: 2px; color: #9b8f81; font-size: 11px; }
.dsh-kb-result-meta .dsh-kb-file { display: block; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-family: ui-monospace, monospace; }
.dsh-kb-result-line { flex: none; margin-inline-start: auto; color: #a89d8f; font-size: 11px; }
.dsh-kb-workspace.is-desktop-detail .dsh-kb-result { padding: 14px 16px; gap: 5px; border-radius: 14px; }
.dsh-kb-workspace.is-desktop-detail .dsh-kb-result-title { font-size: 15px; }
.dsh-kb-workspace.is-desktop-detail .dsh-kb-result-snippet { font-size: 12px; -webkit-line-clamp: 1; }
.dsh-kb-workspace.is-desktop-detail .dsh-kb-list-filters { align-items: flex-start; flex-direction: column; gap: 6px; }
.dsh-kb-workspace.is-desktop-detail .dsh-kb-list-total { margin-inline-start: 0; }
.dsh-kb-badge { flex: none; color: var(--kb-category); font-size: 13px; font-weight: 650; }
.dsh-kb-file, .dsh-kb-citation span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsh-kb-progress, .dsh-kb-empty, .dsh-kb-footer { padding: 12px 0; color: var(--kb-muted); }
.dsh-kb-footer { text-align: center; }

.dsh-kb-reader-canvas { display: none; flex-direction: column; min-width: 0; min-height: 0; overflow: hidden; padding: 0 0 0 2px; background: transparent; }
.dsh-kb-workspace.is-desktop-detail .dsh-kb-reader-canvas { display: flex; }
.dsh-kb-detail { display: none; flex: 1 1 auto; width: 100%; min-width: 0; min-height: 0; margin: 0; overflow: auto; overscroll-behavior: contain; scrollbar-width: thin; border: 1px solid rgba(214,200,181,.55); border-radius: 18px; background: #fffdf9; box-shadow: 0 3px 12px rgba(92,68,38,.05); }
.dsh-kb-workspace.is-desktop-detail .dsh-kb-detail { display: block; }
.dsh-kb-toolbar { position: sticky; top: 0; z-index: 2; display: flex; flex-wrap: wrap; align-items: center; gap: 6px; min-height: 46px; padding: 8px 14px; background: #fffdf9; border-bottom: 1px solid color-mix(in srgb, var(--kb-line) 70%, transparent); }
.dsh-kb .dsh-kb-citation { min-width: 0; flex: 1; display: flex; align-items: center; gap: 5px; padding: 4px; border: 0; border-radius: 8px; background: transparent; text-align: start; color: var(--kb-muted); font-size: 11px; }
.dsh-kb-citation:not(:disabled):hover { background: var(--kb-hover); }
.dsh-kb .dsh-kb-mobile-back { display: none; }
.dsh-kb-page { box-sizing: content-box; max-width: 680px; margin: 0 auto; padding: 44px clamp(24px, 5cqi, 56px) 64px; }
.dsh-kb-page-title { margin: 0 0 10px; font-size: 30px; font-weight: 690; line-height: 1.28; letter-spacing: -.02em; overflow-wrap: anywhere; }
.dsh-kb-page-meta { margin: 0 0 5px; }
.dsh-kb-note { margin: 0 0 18px; color: var(--kb-muted); font-size: 12px; }
.dsh-kb-anchors { display: flex; align-items: baseline; gap: 8px; overflow: auto; scrollbar-width: thin; margin-bottom: 14px; padding: 6px 0; border-block: 1px solid var(--kb-line); font-size: 12px; }
.dsh-kb-anchors > * { flex: none; white-space: nowrap; }
.dsh-kb-anchors button, .dsh-kb-codebar button { border: 0; border-radius: 7px; background: transparent; padding: 3px 6px; }
.dsh-kb-anchors button:hover, .dsh-kb-codebar button:hover { background: var(--kb-hover); }
.dsh-kb-source-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; color: var(--kb-muted); font-size: 12px; }
.dsh-kb-lines { list-style: none; padding: 9px 0; margin: 12px 0; background: var(--kb-layer); border-radius: 10px; font-size: 12px; line-height: 1.65; overflow: auto; }
.dsh-kb-lines li { display: flex; align-items: baseline; min-width: 100%; width: max-content; padding-inline-end: 12px; scroll-margin-top: 66px; }
.dsh-kb-lines li.dsh-kb-hit { background: var(--kb-hit); }
.dsh-kb-lines code { white-space: pre; }
.dsh-kb-line-num { display: inline-block; min-width: 52px; padding: 0 12px; color: var(--kb-muted); user-select: none; text-align: end; }
.dsh-kb-markdown { font-size: 16px; line-height: 1.78; overflow-wrap: anywhere; }
.dsh-kb-markdown :is(p, ul, ol, blockquote) { max-width: 68ch; }
.dsh-kb-markdown p { margin: 0 0 14px; }
.dsh-kb-markdown :is(h1, h2, h3, h4, h5, h6) { font-weight: 680; line-height: 1.4; margin: 22px 0 10px; scroll-margin-top: 66px; }
.dsh-kb-markdown h1 { font-size: 24px; letter-spacing: -.02em; }
.dsh-kb-markdown h2 { font-size: 20px; }
.dsh-kb-markdown h3 { font-size: 17px; }
.dsh-kb-markdown :is(h4, h5, h6) { font-size: 15px; }
.dsh-kb-markdown > :first-child { margin-top: 0; }
.dsh-kb-markdown :is(ul, ol) { margin: 10px 0 16px; padding-inline-start: 24px; }
.dsh-kb-markdown li { margin: 4px 0; }
.dsh-kb-markdown blockquote { margin: 22px 0; padding: 4px 0 4px 18px; border: 0; border-inline-start: 3px solid color-mix(in srgb, var(--kb-accent) 45%, transparent); border-radius: 0; background: transparent; color: var(--kb-muted); white-space: pre-line; }
.dsh-kb-markdown blockquote p:last-child { margin: 0; }
.dsh-kb-markdown code { font-size: 13px; padding: 1px 4px; border: 0; border-radius: 7px; background: var(--kb-layer); }
.dsh-kb-markdown .dsh-kb-table-scroll { width: 100%; overflow-x: auto; margin: 14px 0; }
.dsh-kb-markdown table { width: 100%; min-width: max-content; border: 0; border-collapse: collapse; font-size: 13px; }
.dsh-kb-markdown :is(th, td) { padding: 9px 12px 9px 0; border: 0; border-bottom: 1px solid var(--kb-line); background: transparent; text-align: start; }
.dsh-kb-markdown th { border-bottom-width: 1.5px; }
.dsh-kb-markdown hr { border: 0; border-top: 1px solid var(--kb-line); margin: 18px 0; }
.dsh-kb-codeblock { width: 100%; margin: 12px 0; border-radius: 10px; overflow: hidden; background: var(--kb-layer); }
.dsh-kb-codeblock pre { margin: 0; padding: 12px 14px; border: 0; background: transparent; overflow: auto; white-space: pre; font-size: 13px; line-height: 1.65; }
.dsh-kb-codeblock pre code { padding: 0; background: transparent; }
.dsh-kb-codebar { display: flex; align-items: center; justify-content: space-between; padding: 5px 10px; border-bottom: 1px solid var(--kb-line); color: var(--kb-muted); font-size: 11px; }
.dsh-kb-sql-keyword { color: var(--kb-accent); font-weight: 650; }
.dsh-kb-sql-comment { color: var(--kb-muted); font-style: italic; }
.dsh-kb-sql-string { color: #8c5a2e; }
.dsh-kb-sql-number { color: #9a4c20; }
.dsh-kb-toast { position: absolute; z-index: 3; inset-inline-end: 18px; bottom: 18px; padding: 7px 12px; border: 1px solid var(--kb-line); border-radius: 999px; background: #fffdf9; box-shadow: var(--kb-shadow); }
.dsh-kb-toast.is-error { color: var(--kb-error); border-color: color-mix(in srgb, var(--kb-error) 45%, var(--kb-line)); }

@container (820px < width <= 1040px) {
  .dsh-kb-workspace.is-desktop-detail { grid-template-columns: clamp(220px, 24cqi, 248px) minmax(0, 1fr); gap: 14px; }
  .dsh-kb-reader-canvas { padding: 0; }
  .dsh-kb-page { padding: 34px 24px 48px; }
}
@container (max-width: 820px) {
  .dsh-kb-top { padding: 14px 18px 12px; }
  .dsh-kb-workspace, .dsh-kb-workspace.is-desktop-detail { grid-template-columns: minmax(0, 1fr); padding: 0 18px 14px; }
  .dsh-kb-reader-canvas { padding: 0; }
  .dsh-kb-detail { min-height: 100%; border-radius: 0; border: 0; box-shadow: none; }
  .dsh-kb-reader-canvas { display: none; }
  .dsh-kb-workspace.is-mobile-detail .dsh-kb-list-pane { display: none; }
  .dsh-kb-workspace.is-mobile-detail .dsh-kb-reader-canvas { display: flex; }
  .dsh-kb-workspace.is-mobile-detail .dsh-kb-detail { display: block; }
  .dsh-kb .dsh-kb-mobile-back { display: inline-flex; }
  .dsh-kb-toolbar { padding-inline: 8px; }
}
@container (max-width: 560px) {
  .dsh-kb-top { padding: 12px 14px 10px; gap: 10px; }
  .dsh-kb-head-row { flex-wrap: wrap; }
  .dsh-kb-brand { flex-basis: 100%; }
  .dsh-kb-actions { margin-inline-start: auto; }
  .dsh-kb-brand h1 { font-size: 15px; }
  .dsh-kb .dsh-kb-state { max-width: 64px; font-size: 11px; padding: 4px 4px; }
  .dsh-kb .dsh-kb-action-share, .dsh-kb .dsh-kb-action-fullscreen { display: none; }
  .dsh-kb .dsh-kb-export span, .dsh-kb .dsh-kb-export .dsh-kb-chevron { display: none; }
  .dsh-kb .dsh-kb-export { width: 30px; padding: 0; }
  .dsh-kb-search kbd, .dsh-kb-copy-label, .dsh-kb-mobile-back > span { display: none; }
  .dsh-kb-search { height: 44px; }
  .dsh-kb-workspace { padding-inline: 14px; }
  .dsh-kb-list-head { padding: 14px 0 10px; }
  .dsh-kb-list-filters { flex-direction: column; align-items: flex-start; gap: 6px; }
  .dsh-kb-pills { width: 100%; flex: none; gap: 4px; }
  .dsh-kb-list-total { margin-inline-start: 0; }
  .dsh-kb .dsh-kb-pill { padding: 5px 11px; font-size: 12px; }
  .dsh-kb-list-total { font-size: 10px; }
  .dsh-kb-items { gap: 12px; }
  .dsh-kb-result { padding: 16px 16px 14px; border-radius: 14px; }
  .dsh-kb-result-title { font-size: 16px; }
  .dsh-kb-result-snippet { font-size: 13px; }
  .dsh-kb .dsh-kb-citation { flex: 1 0 100%; order: 1; }
  .dsh-kb-markdown :is(h1, h2, h3, h4, h5, h6), .dsh-kb-lines li { scroll-margin-top: 96px; }
}
.dsh-kb-atlas { display:flex; flex-wrap:wrap; gap:6px; align-items:center; font-size:13px; }
.dsh-kb-atlas button { padding:5px 10px; background:transparent; border:1px solid var(--kb-line); border-radius:10px; color:var(--kb-text); }
.dsh-kb-atlas button:hover,.dsh-kb-atlas button[aria-pressed=true] { background:var(--kb-hit); border-color:var(--kb-accent); }
.dsh-kb-atlas small { color:var(--kb-muted); }
.dsh-kb-map { background:var(--kb-paper); padding:16px; border-radius:18px; margin-bottom:12px; }
.dsh-kb-map svg { width:100%; min-width:610px; max-height:460px; }
.dsh-kb-map g[role=button] { cursor:pointer; }
.dsh-kb-map g[role=button]:is(:focus,:hover) rect { stroke-width:2; stroke:var(--kb-accent); }
.dsh-kb-workspace.is-desktop-detail .dsh-kb-map { display:none; }
.dsh-kb-top { max-height:46%; overflow:auto; }
.dsh-kb-result-title { overflow-wrap:anywhere; }
.dsh-kb{--kb-muted-strong:#6b6053;--kb-trace:#8f491e;--kb-accent-soft:#f6e9d7;--kb-accent-line:rgba(166,92,38,.36)}
.dsh-kb.is-atlas:not(.is-wide) .dsh-kb-shell{width:min(100%,1480px)}
.dsh-kb.is-atlas .dsh-kb-top{padding-block:12px 10px;gap:8px;border-bottom:1px solid var(--kb-line)}
.dsh-kb.is-atlas .dsh-kb-workspace{padding-bottom:16px}
.dsh-kb-list-scroll.is-meta{overflow:hidden;padding:0}
.dsh-kb-meta{display:flex;flex-direction:column;height:100%;min-height:0;font-size:13px;color:var(--kb-text)}
.dsh-kb-meta-stats,.dsh-kb-meta-stat,.dsh-kb-meta-caption,.dsh-kb-meta-title,.dsh-kb-meta-tools,.dsh-kb-meta-tabs,.dsh-kb-meta-toggle,.dsh-kb-meta-row{display:flex;align-items:center;gap:8px;min-width:0}
.dsh-kb-meta-stats{flex:none;flex-wrap:wrap;gap:4px 0;padding:9px 0;line-height:1.3;color:var(--kb-muted-strong);font-size:12px}
.dsh-kb-meta-stat{gap:4px;padding:0 14px;border-left:1px solid var(--kb-line);white-space:nowrap}
.dsh-kb-meta-stat:nth-child(2){padding-left:0;border:0}
.dsh-kb-meta-stat b{font-size:13px;font-weight:650;font-variant-numeric:tabular-nums}
.dsh-kb-meta-stats-toggle{display:none}
.dsh-kb-meta-origin{margin-left:auto;display:flex;align-items:center;gap:5px;font-size:11.5px}
@container (width>900px){
  .dsh-kb-meta-stat:nth-child(2){display:none}
  .dsh-kb-meta-stat:nth-child(3){padding-left:0;border:0}
}
.dsh-kb-meta-grid{display:grid;flex:1;min-height:0;grid-template-columns:clamp(245px,22cqi,304px) minmax(0,1fr);grid-template-rows:minmax(0,1fr);gap:14px}
.dsh-kb-meta-list,.dsh-kb-meta-card{display:flex;flex-direction:column;min-width:0;min-height:0;background:var(--kb-paper);border:1px solid var(--kb-line);border-radius:16px;box-shadow:var(--kb-shadow);overflow:hidden}
.dsh-kb-meta-list{padding:12px 8px 6px}
.dsh-kb-meta-caption{justify-content:space-between;margin:0 5px 10px;font-weight:650}
.dsh-kb-meta-caption span,.dsh-kb-meta-count,.dsh-kb-meta-node{font-size:11.5px;color:var(--kb-muted-strong);font-weight:400}
.dsh-kb-meta-search{display:flex;align-items:center;gap:6px;margin:0 3px 8px;padding:0 9px;height:35px;flex:none;min-width:0;color:var(--kb-muted-strong);border:1px solid var(--kb-line);background:var(--kb-layer);border-radius:9px}
.dsh-kb-meta-search:focus-within{border-color:var(--kb-accent)}
.dsh-kb-meta-search input{min-width:0;width:100%;font:inherit;font-size:12px;border:0;outline:none;background:transparent;color:var(--kb-text)}
.dsh-kb-meta-search input::placeholder{color:var(--kb-muted-strong)}
.dsh-kb-meta-search kbd,.dsh-kb-meta-clear{background:var(--kb-paper);border:1px solid var(--kb-line);border-radius:5px;line-height:18px;font-size:12px;padding:0 5px}
.dsh-kb-meta-directory,.dsh-kb-meta-targets,.dsh-kb-meta-sources,.dsh-kb-meta-tablewrap,.dsh-kb-meta-card{overflow:auto;scrollbar-width:thin;min-height:0;min-width:0;overscroll-behavior:contain}
.dsh-kb-meta :is(button,select,[tabindex]):focus-visible{outline:2px solid var(--kb-trace);outline-offset:-2px}
.dsh-kb-meta-back{display:flex;flex:none;align-items:center;gap:6px;position:sticky;top:0;z-index:2;width:100%;height:34px;padding:0 16px;background:var(--kb-paper);border:0;border-bottom:1px solid var(--kb-line);font-size:12px;color:var(--kb-trace);white-space:nowrap}
.dsh-kb-meta-back span{overflow:hidden;text-overflow:ellipsis;font-weight:600}
.dsh-kb-meta-back:hover{background:var(--kb-accent-soft)}
.dsh-kb-meta-table,.dsh-kb-meta-target{display:block;width:100%;padding:9px 10px;border:0;border-radius:9px;background:transparent;text-align:left;overflow-wrap:anywhere}
.dsh-kb-meta-table b,.dsh-kb-meta-target code{display:block;font-size:12.5px;font-weight:600;line-height:1.4}
.dsh-kb-meta-table small,.dsh-kb-meta-target small,.dsh-kb-meta-nodeinfo{display:flex;align-items:center;gap:6px;color:var(--kb-muted-strong);font-size:11px;line-height:1.5;margin-top:3px}
.dsh-kb-meta-tcount{margin-left:auto;font-variant-numeric:tabular-nums;white-space:nowrap}
.dsh-kb-meta-table:hover,.dsh-kb-meta-target:hover,.dsh-kb-meta-toggle:hover{background:var(--kb-hover)}
.dsh-kb-meta-table.on,.dsh-kb-meta-target.on{background:var(--kb-accent-soft);box-shadow:inset 3px 0 var(--kb-accent)}
.dsh-kb-meta-layer{display:inline-flex;align-items:center;gap:5px;font-size:11px;font-weight:600;color:var(--kb-muted-strong)}
.dsh-kb-meta-layer i{width:7px;height:7px;border-radius:2px}
.dsh-kb-meta-card{container:kb-detail / inline-size}
.dsh-kb-meta-title{padding:12px 16px;justify-content:space-between;flex-wrap:wrap;flex:none}
.dsh-kb-meta-identity{min-width:0}
.dsh-kb-meta-title .name{display:block;font-size:19px;line-height:1.35;font-weight:650;overflow-wrap:anywhere}
.dsh-kb-meta-title .proj{display:flex;align-items:center;gap:8px;color:var(--kb-muted-strong);font-size:12px}
.dsh-kb-meta-toggle,.dsh-kb-meta-expand,.dsh-kb-meta select{font:inherit;font-size:12px;color:var(--kb-muted-strong);border:1px solid var(--kb-line);border-radius:8px;padding:5px 9px;background:var(--kb-paper);min-height:32px}
.dsh-kb-meta-toggle[aria-expanded=true] svg,.dsh-kb-meta-stats-toggle[aria-expanded=true] svg{transform:rotate(180deg)}
.dsh-kb-meta-toggle span:first-child{color:var(--kb-trace);font-weight:600}
.dsh-kb-meta-diagram{flex:none;margin:0 16px 12px;border:1px solid var(--kb-line);border-radius:12px;padding:12px;background-color:color-mix(in srgb,var(--kb-layer) 54%,var(--kb-paper));background-image:radial-gradient(var(--kb-line) .8px,transparent .9px);background-size:12px 12px}
.dsh-kb-meta-flow{display:flex;align-items:center;justify-content:center}
.dsh-kb-meta-lane{display:grid;gap:6px;min-width:0;flex:1}
.dsh-kb-meta-route{flex:0 0 8%;display:grid;min-width:0;color:var(--kb-muted-strong)}
.dsh-kb-meta-route svg{width:100%;overflow:visible}
.dsh-kb-meta-box{display:flex;flex-direction:column;justify-content:center;align-items:stretch;width:100%;height:50px;min-width:0;background:var(--kb-paper);border:1px solid var(--kb-line);border-radius:9px;text-align:left;padding:4px 10px;line-height:1.4;box-shadow:0 1px 2px var(--kb-hover)}
.dsh-kb-meta-box b{display:block;overflow-wrap:anywhere;font-size:12.5px;font-weight:600}
button.dsh-kb-meta-box{padding-block:0;line-height:1.2}
button.dsh-kb-meta-box:hover{border-color:var(--kb-accent);color:var(--kb-accent)}
.dsh-kb-meta-nodeinfo{margin-top:1px;white-space:nowrap}
.dsh-kb-meta-box.current{flex:1;min-height:64px;height:auto;border-color:var(--kb-accent-line);background:var(--kb-accent-soft);padding:9px 12px}
.dsh-kb-meta-box.current b{font-size:14px;white-space:normal;overflow-wrap:anywhere}
.dsh-kb-meta-expand{display:block;margin:9px auto 0;min-height:26px;padding:2px 12px;color:var(--kb-accent)}
.dsh-kb-meta-expand:hover,.dsh-kb-meta-hint:hover{background:var(--kb-hit)}
.dsh-kb-meta-tools{flex:none;justify-content:space-between;flex-wrap:wrap;padding:0 16px;border-bottom:1px solid var(--kb-line)}
.dsh-kb-meta-tabs{gap:15px}
.dsh-kb-meta-tabs button{padding:10px 1px;background:transparent;border:0;border-bottom:2px solid transparent;margin-bottom:-1px;color:var(--kb-muted-strong);font-size:13px;white-space:nowrap}
.dsh-kb-meta-tabs button.on{color:var(--kb-accent);font-weight:650;border-color:var(--kb-accent)}
.dsh-kb-meta-tabs button span,.dsh-kb-meta-num{border-radius:6px;background:var(--kb-layer);padding:2px 6px;font-size:11px;white-space:nowrap;margin-left:5px}
.dsh-kb-meta-tabs button.on span,.dsh-kb-meta-target.on .dsh-kb-meta-num{background:var(--kb-hit);color:var(--kb-trace)}
.dsh-kb-meta select{max-width:100%;min-width:0;text-overflow:ellipsis}
.dsh-kb-meta-filter{display:flex;align-items:center;gap:8px;flex:1 1 260px;min-width:0;justify-content:flex-end;margin-block:4px}
.dsh-kb-meta-filter span{font-size:11.5px;color:var(--kb-muted-strong);white-space:nowrap;font-variant-numeric:tabular-nums}
.dsh-kb-meta-filter select{flex:0 1 310px;min-width:0}
.dsh-kb-meta-filter span+select{color:var(--kb-trace);border-color:var(--kb-accent-line);background:var(--kb-accent-soft)}
.dsh-kb-meta-miss{margin:12px 0 0;padding:12px;background:var(--kb-layer);border-radius:9px;color:var(--kb-muted-strong);font-size:12px}
.dsh-kb-meta-reset{color:var(--kb-trace);text-decoration:underline;text-underline-offset:3px;background:none;padding:4px;border:0}
.dsh-kb-meta-fields{display:grid;flex:1;min-height:218px;grid-template-columns:minmax(190px,32%) minmax(0,1fr);grid-template-rows:minmax(0,1fr)}
.dsh-kb-meta-targets{padding:6px;border-right:1px solid var(--kb-line)}
.dsh-kb-meta-target .dsh-kb-meta-row{justify-content:space-between}
.dsh-kb-meta-target small{display:block;white-space:nowrap;text-overflow:ellipsis;overflow:hidden}
.dsh-kb-meta-sources{padding:12px 16px;overflow-wrap:anywhere}
.dsh-kb-meta-sources .dsh-kb-meta-row{flex-wrap:wrap;gap:4px 9px}
.dsh-kb-meta-sources strong{font:600 14px ui-monospace,monospace}
.dsh-kb-meta-src{border-top:1px solid var(--kb-line);padding:12px 0}
.dsh-kb-meta-src:first-of-type{margin-top:10px}
.dsh-kb-meta-jump{display:flex;align-items:flex-start;gap:5px;max-width:100%;background:transparent;color:var(--kb-trace);font:600 12px/1.5 ui-monospace,monospace;overflow-wrap:anywhere;text-align:left;padding:0;border:0}
.dsh-kb-meta-jump svg{flex:none;margin-top:2px}
.dsh-kb-meta-jump:hover span{text-decoration:underline}
.dsh-kb-meta-expr{display:block;margin:6px 0;white-space:pre-wrap;overflow-wrap:anywhere;font:12px/1.6 ui-monospace,monospace;color:var(--kb-text);background:var(--kb-layer);border-radius:7px;padding:8px 10px}
.dsh-kb-meta-note{font-size:11.5px;color:var(--kb-muted-strong);margin:0}
.dsh-kb-meta-tablewrap{flex:1;min-height:215px}
.dsh-kb-meta-cols{width:100%;table-layout:fixed;border-collapse:separate;border-spacing:0;font-size:12.5px;text-align:left}
.dsh-kb-meta-cols :is(th,td){padding:8px 14px;border-bottom:1px solid var(--kb-line);overflow-wrap:anywhere}
.dsh-kb-meta-cols th{position:sticky;top:0;background:var(--kb-layer);font-weight:600;font-size:12px;color:var(--kb-muted-strong)}
.dsh-kb-meta-cols th:first-child{width:38%}.dsh-kb-meta-cols th:nth-child(2){width:25%}
.dsh-kb-meta-cols tr:hover{background:var(--kb-hover)}
.dsh-kb-meta-cols tr.is-traced{background:var(--kb-accent-soft);scroll-margin-top:42px}
.dsh-kb-meta-cols tr.is-traced td:first-child{box-shadow:inset 3px 0 var(--kb-accent);font-weight:650}
.dsh-kb-meta-cols code{font-size:12px}
.dsh-kb-meta-part,.dsh-kb-meta-hint{display:inline-flex;align-items:center;margin-left:6px;font-size:11px;white-space:nowrap;color:var(--kb-trace)}
.dsh-kb-meta-part{padding:1px 5px;border:1px solid var(--kb-line);border-radius:5px;background:var(--kb-layer)}
.dsh-kb-meta-hint{padding:2px 4px;min-height:24px;background:transparent;border:0;border-radius:5px;text-decoration:underline;text-underline-offset:3px;font-weight:600}
.dsh-kb-meta-hint:hover{background:var(--kb-hit)}
.dsh-kb-meta-empty,.dsh-kb-meta-state{padding:22px 12px;color:var(--kb-muted-strong);text-align:center;font-size:13px;overflow-wrap:anywhere}
.dsh-kb-meta-picker{display:none}
@container (max-width:900px){
  .dsh-kb-meta-grid{grid-template-columns:minmax(0,1fr);grid-template-rows:auto minmax(0,1fr);gap:8px}
  .dsh-kb-meta-list{display:flex;flex-direction:row;align-items:center;padding:0;border-radius:10px;box-shadow:none}
  .dsh-kb-meta-list:focus-within{border-color:var(--kb-accent)}
  .dsh-kb-meta-search{background:transparent;flex:1;min-width:0;margin:0;border:0}
  .dsh-kb-meta-list .dsh-kb-meta-picker{display:block;flex:none;width:106px;min-height:0;height:26px;border:0;border-radius:0;border-left:1px solid var(--kb-line);padding:1px 7px;color:var(--kb-trace)}
  .dsh-kb-meta-directory,.dsh-kb-meta-caption{display:none}
}
@container (max-width:680px){
  .dsh-kb-meta-stats{padding:5px 0;font-size:11.5px}
  .dsh-kb-meta-stats-toggle{display:inline-flex;align-items:center;gap:3px;padding:3px 0;font:inherit;border:0;background:transparent}
  .dsh-kb-meta-stat.is-total,.dsh-kb-meta-stats-toggle[aria-expanded=false]~.dsh-kb-meta-stat{display:none}
  .dsh-kb-meta-stat{order:1;flex:0 0 50%;padding:0;border:0}
  .dsh-kb-meta-stat b{font-size:12px}
  .dsh-kb-meta-origin{font-size:11px;gap:3px}
  .dsh-kb-meta-search kbd{display:none}
  .dsh-kb.is-atlas .dsh-kb-brand{flex-basis:auto}.dsh-kb.is-atlas .dsh-kb-head-row{flex-wrap:nowrap}
  .dsh-kb.is-atlas .dsh-kb-atlas{gap:4px}.dsh-kb.is-atlas .dsh-kb-atlas button{padding:4px 7px;font-size:12px}
  .dsh-kb.is-atlas .dsh-kb-workspace{padding:0 10px 10px}
}
@container (max-width:355px){.dsh-kb-meta-origin svg{display:none}}
@container kb-detail (max-width:660px){
  .dsh-kb-meta-title{padding:8px 12px;gap:5px;display:grid;grid-template-columns:minmax(0,1fr) auto}
  .dsh-kb-meta-identity{display:contents}
  .dsh-kb-meta-title .name{font-size:15px;grid-area:2/1/3/-1}
  .dsh-kb-meta-title .proj{flex-wrap:wrap;font-size:11px;gap:2px 5px;overflow-wrap:anywhere}
  .dsh-kb-meta-toggle{min-height:28px;font-size:11px;gap:4px;padding:3px 6px}
  .dsh-kb-meta-tools{padding:0 12px;gap:3px}.dsh-kb-meta-tabs{gap:10px}
  .dsh-kb-meta-tabs button{padding-block:7px}
  .dsh-kb-meta-tabs button span{margin-left:3px;padding:2px 4px}
  .dsh-kb-meta-filter{flex:1 1 225px;margin-bottom:5px}
  .dsh-kb-meta-filter select{flex:1}
  .dsh-kb-meta-diagram{padding:8px;margin:0 10px 6px}
  .dsh-kb-meta-flow{flex-direction:column;align-items:stretch}
  .dsh-kb-meta-box,.dsh-kb-meta-box.current{height:auto;min-height:36px;flex:auto;padding:5px 8px}
  .dsh-kb-meta-box b{white-space:normal;overflow-wrap:anywhere}
  .dsh-kb-meta-nodeinfo{white-space:normal;flex-wrap:wrap}
  .dsh-kb-meta-lane{gap:4px}
  .dsh-kb-meta-route{display:flex;justify-content:center;flex:auto;font-size:14px;line-height:1.2}.dsh-kb-meta-route:after{content:"↓"}.dsh-kb-meta-route svg{display:none}
  .dsh-kb-meta-fields{grid-template-columns:minmax(0,1fr);grid-template-rows:auto auto;flex:none;min-height:0;padding:4px 12px 0}
  .dsh-kb-meta-picker{display:block;width:100%;height:32px}
  .dsh-kb-meta-targets{display:none}
  .dsh-kb-meta-sources{padding:8px 0;overflow:visible}
  .dsh-kb-meta-tablewrap{flex:none;min-height:0;overflow:visible}
  .has-trail .dsh-kb-meta-cols th{top:34px}
  .has-trail .dsh-kb-meta-fields select{scroll-margin-top:40px}
  .dsh-kb-meta-cols :is(th,td){padding:7px 8px;font-size:12px}
  .dsh-kb-meta-hint{margin:2px 0 0;display:flex;white-space:normal;line-height:1.4;padding-inline:2px}
}
@container kb-detail (max-width:470px){
  .dsh-kb-meta-filter{flex-basis:100%}
  .dsh-kb-meta-cols code{font-size:11px}.dsh-kb-meta-cols th:first-child{width:42%}
}
@media(max-width:720px){.dsh-kb.is-atlas{padding:0}.dsh-kb.is-atlas .dsh-kb-shell{border:0;border-radius:0}}

`;
    function Icon({ name, size = 16, className }) {
      const paths = {
        book: 'M4 3h13a2 2 0 0 1 2 2v15H6a3 3 0 0 1 0-6h13M7 3v11M10 7h6M10 10h6',
        search: 'M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14M15 15l5 5', close: 'M6 6l12 12M18 6L6 18',
        copy: 'M9 8h11v13H9zM16 8V3H4v13h5', link: 'M10 13l4-4M8 16H6a4 4 0 0 1 0-8h4M14 8h4a4 4 0 0 1 0 8h-4',
        settings: 'M4 4h16v16H4zM8 4v16M11 8h6M11 12h6M11 16h4', back: 'M14 5l-7 7 7 7M7 12h13', refresh: 'M20 7v6h-6M20 13a8 8 0 1 1-2-7', export: 'M12 3v12M7 10l5 5 5-5M4 20h16', share: 'M18 8a3 3 0 1 0-2.83-4M6 14a3 3 0 1 0 2.83 4M8.5 15.5l7-4M8.5 8.5l7 4', chevron: 'M6 9l6 6 6-6', fullscreen: 'M8 3H3v5M16 3h5v5M8 21H3v-5M16 21h5v-5',
      };
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.65, strokeLinecap: 'round', strokeLinejoin: 'round', className, 'aria-hidden': true }, h('path', { d: paths[name] || paths.book }));
    }
    function loadView() { try { const saved = JSON.parse(window.sessionStorage.getItem(storageKey)); return { state: states.includes(saved?.state) ? saved.state : 'formal', query: typeof saved?.query === 'string' ? saved.query : '', selected: typeof saved?.selected === 'string' ? saved.selected : '', filter: types.includes(saved?.filter) ? saved.filter : 'all', loaded: Number.isSafeInteger(saved?.loaded) && saved.loaded > 0 ? saved.loaded : 20 }; } catch { return { state: 'formal', query: '', selected: '', filter: 'all', loaded: 20 }; } }
    function resultKey(result) { return JSON.stringify([result.path, result.line,...(result.name?[result.name]:[])]); }
    function sourceLabel(path, start, end = start) { return `${path}:${start}${end > start ? `-${end}` : ''}`; }
    function highlightMatches(text, query) { if (!query) return text; const terms = [...new Set([query, ...query.split(/\s+/).filter(Boolean)])]; const escaped = terms.map(term => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')); return String(text).split(new RegExp(`(${escaped.join('|')})`, 'gi')).map((part, index) => index % 2 ? h('mark', { key: index }, part) : part); }
    function validResults(value) { if (!Array.isArray(value.results)) throw new Error('Invalid list results'); return value.results.filter(result => typeof result?.path === 'string' && Number.isInteger(result.line) && result.line > 0); }
    function renderMarkdown(h, text, query, { copyCode, codeLabel, plainLabel, kindLabel = value => value, documentTitle }) {
      const lines = text.replace(/\r\n?/g, '\n').split('\n');
      const words = [...new Set(query.trim().split(/\s+/).filter(Boolean))].sort((a, b) => b.length - a.length);
      const highlight = words.length ? new RegExp(`(${words.map(word => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi') : null;
      const mark = (value, key) => highlight ? value.split(highlight).map((part, i) => i % 2 ? h('mark', { key: `${key}-${i}` }, part) : part) : value;
      const inline = (value, key, depth = 0) => {
        if (depth >= 4) return mark(value, key);
        const nodes = [];
        let offset = 0;
        for (const match of value.matchAll(/(`+)([^`\n]+)\1|\*\*(.+?)\*\*|(?<![\p{L}\p{N}_])__(.+?)__(?![\p{L}\p{N}_])|\*([^*\n]+)\*/gu)) {
          const part = `${key}-${match.index}`;
          nodes.push(mark(value.slice(offset, match.index), `${part}-prefix`));
          nodes.push(match[1] ? h('code', { key: part }, mark(match[2], part))
            : h(match[5] ? 'em' : 'strong', { key: part }, inline(match[3] || match[4] || match[5], part, depth + 1)));
          offset = match.index + match[0].length;
        }
        nodes.push(mark(value.slice(offset), `${key}-tail`));
        return nodes;
      };
      const sqlWords = new Set('SELECT FROM WHERE LEFT RIGHT INNER OUTER FULL CROSS JOIN ON AS AND OR NOT NULL IS IN EXISTS BETWEEN LIKE CASE WHEN THEN ELSE END WITH RECURSIVE UNION ALL DISTINCT INTERSECT EXCEPT GROUP BY HAVING ORDER ASC DESC LIMIT OFFSET INSERT INTO OVERWRITE VALUES UPDATE SET DELETE CREATE ALTER DROP TABLE VIEW IF PARTITION PARTITIONED TRUNCATE OVER WINDOW ROWS RANGE UNBOUNDED PRECEDING FOLLOWING CURRENT ROW PRIMARY KEY USING CAST TRUE FALSE LATERAL DISTRIBUTE SORT CLUSTER QUALIFY MERGE MATCHED COMMENT LIFECYCLE SUM COUNT AVG MIN MAX ROW_NUMBER RANK DENSE_RANK COALESCE'.split(' '));
      const lex = /--[^\n]*|'(?:''|\\[\s\S]|[^'\\])*(?:'|$)|"(?:""|\\[\s\S]|[^"\\])*(?:"|$)|`(?:``|[^`])*(?:`|$)|(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|[A-Za-z_$][\w$]*|\s+|[\s\S]/y;
      function sql(raw, key) {
        const tokens = [], dollarFence = /\$(?:[A-Za-z_]\w*)?\$/y;
        for (let i = 0; i < raw.length;) {
          const start = i, k = `${key}-${i}`;
          let type = '';
          if (raw.startsWith('/*', i)) {
            let depth = 1; i += 2;
            while (i < raw.length && depth) {
              if (raw.startsWith('/*', i)) { depth++; i += 2; }
              else if (raw.startsWith('*/', i)) { depth--; i += 2; }
              else i++;
            }
            type = 'comment';
          } else {
            dollarFence.lastIndex = i;
            const delimiter = raw[i] === '$' && dollarFence.exec(raw)?.[0];
            if (delimiter) {
              const end = raw.indexOf(delimiter, i + delimiter.length);
              i = end < 0 ? raw.length : end + delimiter.length; type = 'string';
            } else {
              lex.lastIndex = i;
              const v = lex.exec(raw)[0]; i += v.length;
              type = v.startsWith('--') ? 'comment' : /^['"`]/.test(v) ? 'string'
                : /^(?:\d|\.\d)/.test(v) ? 'number' : sqlWords.has(v.toUpperCase()) ? 'keyword' : '';
            }
          }
          const value = mark(raw.slice(start, i), k);
          tokens.push(type ? h('span', { key: k, className: `dsh-kb-sql-${type}` }, value) : value);
        }
        return tokens;
      }
      const fence = /^ {0,3}(`{3,}(?!`)|~{3,}(?!~))[ \t]*([^\s`~]*)[ \t]*([^\n]*)$/;
      const fenceAt = line => {
        const match = line.match(fence);
        return match && !(match[1][0] === '`' && match[3].includes('`')) ? match : null;
      };
      const heading = /^ {0,3}(#{1,6})\s+(.+?)(?:\s+#+)?\s*$/;
      const card = /^§ \[(table|preference|env|pitfall)\]\s*(.*)$/;
      const quote = /^ {0,3}>\s?(.*)$/;
      const list = /^( *)([-+*]|\d+[.)])[ \t]+(.+)$/;
      const rule = /^ {0,3}(?:(?:-\s*){3,}|(?:\*\s*){3,}|(?:_\s*){3,})$/;
      function cells(line) {
        const fields = [];
        let buf = '', ticks = 0;
        for (let i = 0; i < line.length; i++) {
          const c = line[i];
          if (c === '\\' && line[i+1] === '|') { buf += '|'; i++; }
          else if (c === '`') {
            let end = i+1;
            while (line[end] === '`') end++;
            const run = end-i;
            if (!ticks) {
              const remainder = line.slice(end);
              if ([...remainder.matchAll(/`+/g)].some(match => match[0].length === run)) ticks = run;
            }
            else if (ticks === run) ticks = 0;
            buf += line.slice(i,end); i = end-1;
          } else if (c === '|' && !ticks) { fields.push(buf.trim()); buf = ''; }
          else buf += c;
        }
        fields.push(buf.trim());
        if (line.trimStart().startsWith('|')) fields.shift();
        if (line.trimEnd().endsWith('|') && fields.at(-1) === '') fields.pop();
        return fields;
      }
      function tableAt(i) {
        if (!lines[i]?.includes('|') || !lines[i+1]?.includes('|')) return null;
        const titles = cells(lines[i]), sizes = cells(lines[i+1]);
        return titles.length === sizes.length && sizes.length && sizes.every(v => /^:?-{3,}:?$/.test(v)) ? [titles, sizes] : null;
      }
      const nodes = [], sections = [];
      for (let i = 0; i < lines.length;) {
        const line = lines[i], key = `block-${i}`;
        if (!line.trim()) { i++; continue; }
        let m;
        if ((m = fenceAt(line))) {
          const close = new RegExp(`^ {0,3}${m[1][0]}{${m[1].length},}\\s*$`);
          const body = [];
          while (++i < lines.length && !close.test(lines[i])) body.push(lines[i]);
          if (i < lines.length) i++;
          const raw = body.join('\n'), lang = m[2];
          const copyLabel = typeof codeLabel === 'function' ? codeLabel() : codeLabel;
          const plain = typeof plainLabel === 'function' ? plainLabel() : plainLabel;
          nodes.push(h('div', { key, className: 'dsh-kb-codeblock' },
            h('div', { className: 'dsh-kb-codebar dsh-kb-code-bar' }, h('span', null, lang.toUpperCase() || plain),
              h('button', { type: 'button', onClick: event => copyCode(raw, event) }, copyLabel)),
            h('pre', null, h('code', null, /^(?:sql|odps|odps_sql|hologres|postgresql|pgsql|mysql|hive)$/i.test(lang) ? sql(raw, key) : mark(raw, key)))));
        } else if ((m = line.match(heading))) {
          const level = m[1].length, id = `dsh-kb-section-${i}`;
          const duplicateTitle = nodes.length === 0 && m[2] === documentTitle;
          if (!duplicateTitle) {
            if (level === 3) sections.push({ id, title: m[2], label: inline(m[2], `${key}-anchor`) });
            nodes.push(h(`h${level}`, { key, id }, inline(m[2], key)));
          }
          i++;
        } else if ((m = line.match(card))) {
          nodes.push(h('p', { key, className: 'dsh-kb-meta' }, h('strong', null, kindLabel(m[1])), ' ', inline(m[2], key))); i++;
        } else if (rule.test(line)) { nodes.push(h('hr', { key })); i++; }
        else if ((m = tableAt(i))) {
          const [titles, sizes] = m;
          const row = (values, tag, n) => h('tr', { key: n }, titles.map((_, j) => h(tag, {
            key: j, scope: tag === 'th' ? 'col' : undefined, style: { textAlign: sizes[j].endsWith(':') ? (sizes[j].startsWith(':') ? 'center' : 'right') : 'left' },
          }, inline(values[j] || '', `${key}-${n}-${j}`))));
          const rows = [];
          for (i += 2; i < lines.length && lines[i].includes('|') && ![fence, heading, card, quote, list].some(re => re.test(lines[i])); i++) rows.push(row(cells(lines[i]), 'td', i));
          nodes.push(h('div', { key, className: 'dsh-kb-table-scroll dsh-kb-table-wrap', tabIndex: 0 },
            h('table', null, h('thead', null, row(titles, 'th', -1)), h('tbody', null, rows))));
        } else if (quote.test(line)) {
          const body = [];
          while (i < lines.length && (m = lines[i].match(quote))) { body.push(m[1]); i++; }
          nodes.push(h('blockquote', { key }, inline(body.join('\n'), key)));
        } else if ((m = line.match(list))) {
          function listAt(from, depth = 0) {
            const first = lines[from].match(list), indent = first[1].length, ordered = /^\d/.test(first[2]);
            const items = []; let pos = from, item;
            while (pos < lines.length && (item = lines[pos].match(list)) && item[1].length === indent && /^\d/.test(item[2]) === ordered) {
              const at = pos++, body = [inline(item[3], `${key}-${at}`)];
              while (pos < lines.length && lines[pos].trim()) {
                const nested = lines[pos].match(list);
                if (nested && nested[1].length > indent && depth < 12) {
                  const [child, next] = listAt(pos, depth + 1); body.push(child); pos = next;
                } else if (!nested && /^ +/.test(lines[pos]) && lines[pos].search(/\S/) > indent) {
                  body.push(' ', inline(lines[pos].trim(), `${key}-${pos++}`));
                } else break;
              }
              items.push(h('li', { key: at }, body));
            }
            return [h(ordered ? 'ol' : 'ul', { key: from, start: ordered ? parseInt(first[2], 10) : undefined }, items), pos];
          }
          const [parsed, next] = listAt(i); nodes.push(parsed); i = next;
        } else {
          const body = [line];
          while (++i < lines.length && lines[i].trim() && ![fence, heading, card, rule, quote, list].some(re => re.test(lines[i])) && !tableAt(i)) body.push(lines[i]);
          nodes.push(h('p', { key }, inline(body.join(' '), key)));
        }
      }
      return { nodes, sections };
    }
    function DomainMap({overview, domain, items, choose, open, t}) {
      const group = overview.find(g => g.code === domain);
      const height = Math.max(160,items.length*37+20);
      const center = height/2;
      const node = (key,x,y,w,label,title,action) => h('g', {key,role:'button',tabIndex:0,'aria-label':title,onClick:action,
        onKeyDown:e => { if (['Enter',' '].includes(e.key)) {e.preventDefault();action();} }},
        h('title',null,title),h('rect',{x,y:y-14,width:w,height:28,rx:9,fill:'var(--kb-hit)',stroke:'var(--kb-line)'}),
        h('text',{x:x+10,y:y+4,fill:'var(--kb-text)',fontSize:12},label));
      const shorten = (s,n) => { const text = String(s ?? ''); return text.length>n ? text.slice(0,n-1)+'…' : text; };
      return h('div',{className:'dsh-kb-map'},
        h('div',{className:'dsh-kb-atlas'},overview.map(g=>h('button',{key:g.code,type:'button','aria-pressed':domain===g.code,onClick:()=>choose(g.code)},g.label+' · '+g.tables))),
        h('p',null,t('evidenceHint')),
        group && h('strong',null,`${group.label} · ${group.tables} ${t('tableRefs')} · ${group.sections} ${t('sectionsCount')}`),
        items.length>0 && h('div',{style:{overflowX:'auto'}},h('svg',{viewBox:`0 0 730 ${height}`,role:'group','aria-label':t('atlas')},
          items.map((r,i)=>h('path',{key:i,d:`M100 ${center} C133 ${center},112 ${24+i*37},155 ${24+i*37} H490`,stroke:'var(--kb-muted)',fill:'none',opacity:0.5})),
          h('text',{x:5,y:center+5,fontSize:15,fill:'var(--kb-accent)'},group?.label),
          items.map((r,i)=>h('g',{key:resultKey(r)},
            node('table',155,24+i*37,295,shorten(r.name,34),r.name,()=>open(r)),
            node('section',490,24+i*37,235,shorten(r.title,13)+' :'+r.line,`${r.path}:${r.line}`,()=>open(r)))))));
    }
    function MetaGraph({data,error,t,searchRef,onRetry}) {
      const [selected,setSelected] = useState('');
      const [local,setLocal] = useState('');
      const [tab,setTab] = useState(null);
      const [sourceFilter,setSourceFilter] = useState('');
      const [field,setField] = useState('');
      const [graphChoice,setGraphChoice] = useState(null);
      const [room,setRoom] = useState(0);
      const [expanded,setExpanded] = useState(false);
      const [statsOpen,setStatsOpen] = useState(false);
      const [trail,setTrail] = useState([]);
      const index=useMemo(()=>{
        const rows=new Map(),out=new Map(); let nonSelf=0;
        for(const e of data?.fieldEdges||[]){
          if(!rows.has(e.targetTable)) rows.set(e.targetTable,[]);
          rows.get(e.targetTable).push(e);
          if(e.sourceTable===e.targetTable) continue;
          nonSelf++;
          if(!out.has(e.sourceTable))out.set(e.sourceTable,new Map());
          const counts=out.get(e.sourceTable);counts.set(e.targetTable,(counts.get(e.targetTable)||0)+1);
        }
        return {rows,out,nonSelf};
      },[data]);
      const tables=data?.tables||[];
      const term=local.trim().toLowerCase();
      const list=useMemo(()=>term?tables.filter(tb=>tb.id.toLowerCase().includes(term)||(tb.columns||[]).some(c=>c.name.toLowerCase().includes(term)||(c.comment||'').toLowerCase().includes(term))):tables,[tables,term]);
      const previous=trail[trail.length-1];
      const cardRef=useRef(null), tableRef=useRef(null), fieldRef=useRef(null);
      const directoryRef=useRef(null), sourcesRef=useRef(null), pending=useRef(null);
      function fieldSpace(card) {
        // Scrollbars must not toggle the layout when extra dependencies are opened.
        if (card.offsetWidth<=676) return 0;
        const fixed=card.querySelectorAll('.dsh-kb-meta-back,.dsh-kb-meta-title,.dsh-kb-meta-tools');
        return card.offsetHeight-2-Array.from(fixed).reduce((n,el)=>n+el.offsetHeight,0);
      }
      React.useLayoutEffect(()=>{
        const card=cardRef.current;
        if (!card) return;
        const measure=()=>setRoom(fieldSpace(card));
        const observer=new ResizeObserver(measure);
        observer.observe(card);
        card.querySelectorAll('.dsh-kb-meta-title,.dsh-kb-meta-tools').forEach(el=>observer.observe(el));
        measure();
        return ()=>observer.disconnect();
      },[selected,data,error]);
      function scrollAreas(card) {
        return [directoryRef.current,card,...card.querySelectorAll('.dsh-kb-meta-targets,.dsh-kb-meta-sources,.dsh-kb-meta-tablewrap')];
      }
      React.useLayoutEffect(()=>{ tableRef.current?.scrollIntoView({block:'nearest',container:'nearest'}); },[selected,data]);
      React.useLayoutEffect(()=>{
        fieldRef.current?.scrollIntoView({block:'nearest',container:'nearest'});
        if (sourcesRef.current) sourcesRef.current.scrollTop=0;
      },[field,sourceFilter,tab,selected]);
      React.useLayoutEffect(()=>{
        const card=cardRef.current, action=pending.current;
        if (!card || !action) return;
        const available=fieldSpace(card);
        if (room!==available) { setRoom(available); return; }
        pending.current=null;
        const title=card.querySelector('.dsh-kb-meta-title .name');
        if (action.kind==='back') {
          scrollAreas(card).forEach((el,i)=>{el.scrollTop=action.offsets[i]||0;});
          const anchor=card.querySelectorAll(action.selector)[action.index];
          (anchor||title).focus({preventScroll:true});
          return;
        }
        let node=title;
        if (action.kind==='column') node=card.querySelector('tr.is-traced')||title;
        if (action.kind==='field') node=fieldRef.current?.offsetWidth?fieldRef.current:card.querySelector('.dsh-kb-meta-fields select');
        if (action.kind==='filter') node=card.querySelector('.dsh-kb-meta-tools select');
        if (!node) return;
        node.focus({preventScroll:true});
        node.scrollIntoView({block:action.kind==='column'?'center':'nearest',inline:'nearest'});
      });
      if (error) return h('div',{className:'dsh-kb-meta'},h('div',{className:'dsh-kb-meta-state',role:'alert'},h('p',null,t('metaError')),onRetry&&h('button',{type:'button',className:'dsh-kb-button',onClick:onRetry},t('retry'))));
      if (!data || !Array.isArray(data.tables) || !data.tables.length) return h('div',{className:'dsh-kb-meta'},h('div',{className:'dsh-kb-meta-state',role:'status'},t('metaLoading')));
      const layerOf = id => {
        const n=String(id||'').split('.').pop().toLowerCase();
        if(/(^|_)(ods)_/.test(n)) return ['ODS','#5b7c99'];
        if(/(^|_)(dwd)_/.test(n)) return ['DWD','#3f8768'];
        if(/(^|_)dws_/.test(n)) return ['DWS','#a65c26'];
        if(/(^|_)(dmr|rp)_/.test(n)) return [n.includes('rp_')?'RP':'DMR','#a65c26'];
        if(/(^|_)(dim)_/.test(n)) return ['DIM','#8a6bb3'];
        return ['DATA','#8a7e70'];
      };
      const colCount=data.stats?.columns??tables.reduce((a,b)=>a+b.columns.length,0);
      const sel=tables.find(x=>x.id===selected)||tables.find(x=>x.id==='giikin.dmr_mkt_ad_effect_day')||tables[0];
      const allFields=index.rows.get(sel.id)||[];
      const edges=(data.tableEdges||[]).filter(e=>e.source!==e.target);
      const ups=[...new Set(edges.filter(e=>e.target===sel.id).map(e=>e.source))];
      const downs=[...new Set(edges.filter(e=>e.source===sel.id).map(e=>e.target))];
      const selectedMappings=allFields.filter(e=>e.targetTable===sel.id&&e.sourceTable!==sel.id);
      const allByCol=Object.create(null); for(const m of selectedMappings){(allByCol[m.targetColumn]??=[]).push(m)}
      const visibleMappings=sourceFilter?selectedMappings.filter(m=>m.sourceTable===sourceFilter):selectedMappings;
      const byCol=Object.create(null); for(const m of visibleMappings){(byCol[m.targetColumn]??=[]).push(m)}
      const sourceCounts={}; for(const m of selectedMappings){sourceCounts[m.sourceTable]=(sourceCounts[m.sourceTable]||0)+1}
      const sourceList=Object.keys(sourceCounts).sort((a,b)=>sourceCounts[b]-sourceCounts[a]);
      const fieldCols=[...new Set([...sel.columns.map(c=>c.name),...Object.keys(byCol)])].filter(n=>byCol[n]);
      const nonSelfFields=index.nonSelf;
      const selfCount=allFields.filter(e=>e.targetTable===sel.id&&e.sourceTable===sel.id).length;
      const activeTab=tab||(selectedMappings.length?'fields':'columns');
      const stats=data.stats||{};
      const target=field && allByCol[field] ? field : fieldCols[0];
      const sources=byCol[target]||[];
      const columns=new Map(sel.columns.map(c=>[c.name,c]));
      function chooseTable(id,via=null,column='') {
        if (id===sel.id) return;
        if (via) {
          const card=cardRef.current;
          const selector=column?'.dsh-kb-meta-jump':'button.dsh-kb-meta-box';
          const snapshot={id:sel.id,local,tab:activeTab,sourceFilter,field,graphChoice,expanded,statsOpen,
            label:sel.name+(column?'.'+target:''),offsets:scrollAreas(card).map(el=>el.scrollTop),
            selector,index:Array.from(card.querySelectorAll(selector)).indexOf(via)};
          setTrail(stack=>[...stack,snapshot]);
          pending.current={kind:column?'column':'title'};
        } else setTrail([]);
        setSelected(id); setTab(column?'columns':null); setSourceFilter(''); setField(column); setExpanded(false);
        setGraphChoice(column?false:null);
        if (!list.some(tb=>tb.id===id)) setLocal('');
      }
      function goBack() {
        pending.current={...previous,kind:'back'};
        setTrail(stack=>stack.slice(0,-1));
        setSelected(previous.id); setLocal(previous.local); setTab(previous.tab); setField(previous.field);
        setSourceFilter(previous.sourceFilter); setGraphChoice(previous.graphChoice); setExpanded(previous.expanded); setStatsOpen(previous.statsOpen);
      }
      function openField(name) {
        pending.current={kind:'field'}; setField(name); setTab('fields'); setSourceFilter('');
      }
      const listFocus=list.some(tb=>tb.id===sel.id)?sel.id:list[0]?.id;
      function onTraceKey(event) {
        if (event.defaultPrevented || event.nativeEvent.isComposing || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
        const el=event.target;
        if (el.closest('input,select')) return;
        if (event.key==='Escape' && previous) {
          event.preventDefault(); if (!event.repeat) goBack(); return;
        }
        if (event.key==='Enter') {
          const action=el.matches('tr.is-traced') ? el.querySelector('button') : el.closest('button');
          if (!action) return;
          event.preventDefault();
          if (event.repeat) return;
          if (action.matches('.dsh-kb-meta-target.on')) cardRef.current.querySelector('.dsh-kb-meta-jump')?.focus();
          else action.click();
          return;
        }
        if (!el.matches('.dsh-kb-meta-table,.dsh-kb-meta-target')) return;
        const next=event.key==='ArrowDown'?el.nextElementSibling:event.key==='ArrowUp'?el.previousElementSibling:null;
        if (next) { event.preventDefault(); next.focus(); next.click(); }
      }
      const layer = id => {
        const [label,color]=layerOf(id);
        return h('span',{className:'dsh-kb-meta-layer'},h('i',{style:{background:color}}),label);
      };
      function related(ids,upstream) {
        const rows = ids.map(id=>({id, count:upstream ? (sourceCounts[id]||0) : (index.out.get(sel.id)?.get(id)||0)}));
        return rows.sort((a,b)=>b.count-a.count).slice(0,expanded?rows.length:3);
      }
      const left=related(ups,true), right=related(downs,false);
      const hidden=ups.length+downs.length-left.length-right.length;
      // Keep text in HTML. Only the connectors scale with the space between lanes.
      function lane(rows,upstream) {
        if (!rows.length) return null;
        const direction=upstream?'上游':'下游';
        const boxes=h('div',{key:'rows',className:'dsh-kb-meta-lane'},rows.map(({id,count})=>
          h('button',{type:'button',key:id,className:'dsh-kb-meta-box',title:id,onClick:e=>chooseTable(id,e.currentTarget)},
            h('b',null,id.split('.').pop()),
            h('span',{className:'dsh-kb-meta-nodeinfo'},layer(id),direction,' · ',count?count+' 条映射':'仅表依赖'))));
        const height=rows.length*56-6, mid=height/2;
        const links=h('div',{key:'links',className:'dsh-kb-meta-route','aria-hidden':true},
          h('svg',{viewBox:'0 0 64 '+height,height,preserveAspectRatio:'none',fill:'none',stroke:'currentColor'},rows.map(({id,count},i)=>{
            const y=i*56+25, start=upstream?y:mid, end=upstream?mid:y;
            return h('path',{key:id,d:`M0 ${start} C32 ${start} 32 ${end} 62 ${end}`,strokeDasharray:count?undefined:'4 4',vectorEffect:'non-scaling-stroke'});
          }), (upstream?[mid]:rows.map((_,i)=>i*56+25)).map(y=>h('path',{key:y,d:`M56 ${y-4} L63 ${y} 56 ${y+4}`,strokeWidth:1.5}))));
        return upstream?[boxes,links]:[links,boxes];
      }
      const hasGraph=ups.length+downs.length>0;
      // Preview rows are 50px high with 6px gaps. Reserve 320px for the fields below.
      const rows=Math.min(3,Math.max(ups.length,downs.length));
      const previewHeight=Math.max(64,rows*56-6)+38+(Math.max(ups.length,downs.length)>3?35:0);
      const showGraph=graphChoice ?? (room>=previewHeight+320);
      const diagram=showGraph && hasGraph && h('section',{className:'dsh-kb-meta-diagram','aria-label':t('metaDiagram')},
        h('div',{className:'dsh-kb-meta-flow'},lane(left,true),
          h('div',{className:'dsh-kb-meta-box current'},h('b',null,sel.name),
            h('span',{className:'dsh-kb-meta-nodeinfo'},layer(sel.id),'当前表 · '+sel.columns.length+' 列')),lane(right,false)),
        (hidden>0 || expanded) && h('button',{type:'button',className:'dsh-kb-meta-expand','aria-expanded':expanded,onClick:()=>setExpanded(!expanded)},expanded?'收起更多依赖':'展开其余 '+hidden+' 张表'));
      const fieldsPanel=target ? h('div',{className:'dsh-kb-meta-fields'},
        h('select',{'aria-label':'目标字段',className:'dsh-kb-meta-picker',value:target,onChange:e=>setField(e.target.value)},
          !sources.length && h('option',{value:target,disabled:true},target+' · 无匹配来源'),
          fieldCols.map(col=>h('option',{key:col,value:col},col+' · '+byCol[col].length+' 个来源'))),
        h('div',{className:'dsh-kb-meta-targets',role:'group','aria-label':'目标字段'},fieldCols.map(col=>
          h('button',{type:'button',key:col,className:'dsh-kb-meta-target'+(target===col?' on':''),'aria-pressed':target===col,
            tabIndex:(sources.length?target===col:col===fieldCols[0])?0:-1,ref:target===col?fieldRef:null,onClick:()=>setField(col)},
            h('span',{className:'dsh-kb-meta-row'},h('code',null,col),h('span',{className:'dsh-kb-meta-num'},'← '+byCol[col].length)),
            columns.get(col)?.comment && h('small',null,columns.get(col).comment)))),
        h('section',{ref:sourcesRef,className:'dsh-kb-meta-sources','aria-label':'字段来源'},
          h('header',{className:'dsh-kb-meta-row','aria-live':'polite','aria-atomic':true},h('strong',null,target),h('span',{className:'dsh-kb-meta-count'},columns.get(target)?.type,' · ',sources.length,' 个来源')),
          !sources.length && h('div',{className:'dsh-kb-meta-miss',role:'status'},'该来源未映射此字段。',
            h('button',{type:'button',className:'dsh-kb-meta-reset',onClick:()=>{pending.current={kind:'filter'};setSourceFilter('');}},'恢复全部来源')),
          sources.map((m,i)=>h('article',{key:i,className:'dsh-kb-meta-src'},
            h('button',{type:'button',className:'dsh-kb-meta-jump',title:m.sourceTable+'.'+m.sourceColumn,onClick:e=>chooseTable(m.sourceTable,e.currentTarget,m.sourceColumn)},
              h(Icon,{name:'link',size:14}),h('span',null,m.sourceTable.split('.').pop()+'.'+m.sourceColumn)),
            h('code',{className:'dsh-kb-meta-expr'},m.expression),
            h('span',{className:'dsh-kb-meta-node'},m.confidence==='catalog'?'目录 · ':'节点 · ',m.nodeName,' · ',m.sourceTable.split('.')[0]))),
          selfCount>0 && h('p',{className:'dsh-kb-meta-note'},'全表另有 '+selfCount+' 条自引用映射，已折叠。')))
        : h('div',{className:'dsh-kb-meta-empty'},'当前快照未解析到该表的跨表字段来源。');
      const columnsPanel=h('div',{className:'dsh-kb-meta-tablewrap'},h('table',{className:'dsh-kb-meta-cols'},
        h('thead',null,h('tr',null,['字段','类型','注释'].map(x=>h('th',{key:x,scope:'col'},x)))),
        h('tbody',null,sel.columns.map(c=>{
          const n=allByCol[c.name]?.length||0;
          const traced=c.name===field;
          return h('tr',{key:c.name,className:traced?'is-traced':undefined,tabIndex:traced?-1:undefined,
            'aria-label':traced?sel.name+'.'+c.name:undefined},h('td',null,h('code',null,c.name),
            c.partition && h('span',{className:'dsh-kb-meta-part'},'分区'),
            n>0 && h('button',{type:'button',className:'dsh-kb-meta-hint','aria-label':c.name+'，查看 '+n+' 个来源',onClick:()=>openField(c.name)},'查看 '+n+' 个来源')),
            h('td',null,h('code',null,c.type||'类型未提供')),h('td',null,c.comment||'—'));
        }))));
      const tabButton=(id,label,count)=>h('button',{type:'button',className:activeTab===id?'on':'','aria-pressed':activeTab===id,onClick:()=>setTab(id)},label,h('span',null,count));
      return h('div',{className:'dsh-kb-meta',onKeyDown:onTraceKey},
        h('div',{className:'dsh-kb-meta-stats'},
          h('button',{className:'dsh-kb-meta-stats-toggle',type:'button','aria-expanded':statsOpen,onClick:()=>setStatsOpen(!statsOpen)},
            tables.length+' 张表 · '+colCount+' 个字段',h(Icon,{name:'chevron',size:13})),
          h('div',{className:'dsh-kb-meta-stat is-total'},h('b',null,tables.length),' 张表'),
          h('div',{className:'dsh-kb-meta-stat is-total'},h('b',null,colCount),' 个字段'),
          h('div',{className:'dsh-kb-meta-stat',title:'跨表依赖'},h('b',null,stats.nonSelfTableEdges??edges.length),' 条表依赖'),
          h('div',{className:'dsh-kb-meta-stat',title:'跨表映射，含外表同名列推定'},h('b',null,stats.nonSelfFieldEdges??nonSelfFields),' 条字段血缘'),
          h('span',{className:'dsh-kb-meta-origin',title:[t('metaScope'),data.bizDate&&`${data.bizDate} · ${stats.nodesWithIssues} 个节点待核，${stats.unverified} 个引用或候选未核实`].filter(Boolean).join(' ')},h(Icon,{name:'link',size:13}),data.bizDate?`${data.bizDate} · 部分覆盖`:'生产快照 · SQL 解析推导')),
        h('div',{className:'dsh-kb-meta-grid'},
          h('aside',{className:'dsh-kb-meta-list','aria-label':'数据表'},
            h('div',{className:'dsh-kb-meta-caption'},'数据表',h('span',null,term?list.length+' / '+tables.length:tables.length+' 张')),
            h('div',{className:'dsh-kb-meta-search'},h(Icon,{name:'search',size:15}),
              h('input',{ref:searchRef,value:local,onChange:e=>setLocal(e.target.value),onKeyDown:e=>{if(e.key==='Escape' && local){e.preventDefault();setLocal('');}},placeholder:t('metaSearch'),'aria-label':t('metaSearch')}),
              local?h('button',{type:'button',className:'dsh-kb-meta-clear','aria-label':'清空筛选',onClick:()=>{setLocal(''); searchRef.current?.focus();}},'×'):h('kbd',{title:t('shortcuts')},'/')),
            h('select',{className:'dsh-kb-meta-picker','aria-label':'切换数据表',value:'',onChange:e=>chooseTable(e.target.value),disabled:!list.length},
              h('option',{value:'',disabled:true},list.length?(term?'匹配 ':'切换表 ')+list.length:'无匹配表'),
              list.map(tb=>h('option',{key:tb.id,value:tb.id},(tb.id===sel.id?'✓ ':'')+tb.id))),
            h('div',{ref:directoryRef,className:'dsh-kb-meta-directory'},list.length?list.map(tb=>
              h('button',{key:tb.id,type:'button',className:'dsh-kb-meta-table'+(tb.id===sel.id?' on':''),'aria-current':tb.id===sel.id?'true':undefined,tabIndex:tb.id===listFocus?0:-1,ref:tb.id===sel.id?tableRef:null,onClick:()=>chooseTable(tb.id),title:tb.id},
                h('b',null,tb.name),h('small',null,layer(tb.id),tb.project,h('span',{className:'dsh-kb-meta-tcount'},tb.columns.length+' 列')))):
              h('div',{className:'dsh-kb-meta-empty'},'没有匹配「'+local+'」的表或字段'))),
          h('div',{className:'dsh-kb-meta-card'+(previous?' has-trail':''),key:sel.id,ref:cardRef},
            previous && h('button',{type:'button',className:'dsh-kb-meta-back',onClick:goBack,'aria-keyshortcuts':'Escape',title:'返回 '+previous.label},
              h(Icon,{name:'back',size:14}),'返回',h('span',null,previous.label)),
            h('div',{className:'dsh-kb-meta-title'},
              h('div',{className:'dsh-kb-meta-identity'},h('span',{className:'proj'},layer(sel.id),sel.project),h('span',{className:'name',tabIndex:-1},sel.name)),
              hasGraph?h('button',{type:'button',className:'dsh-kb-meta-toggle','aria-expanded':showGraph,onClick:()=>{setGraphChoice(!showGraph);setExpanded(false);}},
                h('span',null,showGraph?'收起依赖图':'展开依赖图'),h('span',null,'上游 '+ups.length+' / 下游 '+downs.length),h(Icon,{name:'chevron',size:14})):h('span',{className:'dsh-kb-meta-count'},'快照内无跨表依赖')),
            diagram,
            h('div',{className:'dsh-kb-meta-tools'},
              h('div',{className:'dsh-kb-meta-tabs',role:'group','aria-label':'表详情'},tabButton('columns','表结构',sel.columns.length+' 列'),tabButton('fields','字段血缘',selectedMappings.length+' 条')),
              activeTab==='fields' && sourceList.length>0 && h('div',{className:'dsh-kb-meta-filter'},
                sourceFilter && h('span',{role:'status'},'目标字段 '+fieldCols.length+'/'+Object.keys(allByCol).length),
                h('select',{'aria-label':'来源表筛选',value:sourceFilter,onChange:e=>{setField(target);setSourceFilter(e.target.value);}},
                  h('option',{value:''},'全部来源 · '+sourceList.length+' 张表 / '+Object.keys(allByCol).length+' 个目标字段'),
                  sourceList.map(s=>h('option',{key:s,value:s},s+' · '+sourceCounts[s]+' 条映射'))))),
            activeTab==='columns'?columnsPanel:fieldsPanel)));
    }
    function KnowledgePanel({ ctx, t }) {
      const locale = React.useSyncExternalStore(fn => ctx.locale.subscribe(fn), () => ctx.locale.getSnapshot());
      const saved = useMemo(loadView, []); const root = useRef(null); const detailRef = useRef(null); const searchRef = useRef(null); const resultRefs = useRef(new Map());
      const generation = useRef(0); const activeMore = useRef(false); const preferred = useRef(saved.selected); const restoreLimit = useRef(saved.loaded); const copyTimer = useRef(); const selectionRef = useRef(saved.selected);
      const [draft, setDraft] = useState(saved.query); const [state, setState] = useState(saved.state); const [desktopDetail, setDesktopDetail] = useState(false); const [query, setQuery] = useState(saved.query); const [filter, setFilter] = useState(saved.filter); const [items, setItems] = useState([]); const [total, setTotal] = useState(0); const [counts, setCounts] = useState({}); const [nextOffset, setNextOffset] = useState(null); const [loading, setLoading] = useState(true); const [error, setError] = useState(false); const [selection, setSelection] = useState(saved.selected); const [readResult, setReadResult] = useState(null); const [readAttempt, setReadAttempt] = useState(0); const [listAttempt, setListAttempt] = useState(0); const [expanded, setExpanded] = useState(false); const [mode, setMode] = useState('read'); const [mobileDetail, setMobileDetail] = useState(false); const [version, setVersion] = useState(null); const [versionSource, setVersionSource] = useState(''); const [toast, setToast] = useState(null); const [wide, setWide] = useState(false);
      const [view,setView] = useState('list');
      const [domain,setDomain] = useState('ord');
      const [overview,setOverview] = useState([]);
      const [offset,setOffset] = useState(0);
      const [favorites,setFavorites] = useState([]);
      const [recent,setRecent] = useState([]);
      const [storageError,setStorageError] = useState(false);
      const [totals,setTotals] = useState({});
      const [missing,setMissing] = useState([]);
      const [meta,setMeta] = useState(null);
      const [metaError,setMetaError] = useState(false);
      const [metaAttempt,setMetaAttempt] = useState(0);
      const memoryEpoch = useRef(0);
      const [readyState,setReadyState] = useState('');
      const prefix = readyState===state;
      function syncMemory(operation,item) {
        const epoch = memoryEpoch.current;
        request(ctx,'memory',{state,operation,uid:item?.uid,revision:item?.revision}).then(data=>{
          if (memoryEpoch.current!==epoch) return;
          setFavorites(data.favorites); setRecent(data.recent);setStorageError(false);setReadyState(state);
          if (operation==='unsave' && view==='favorites') {preferred.current='';backToList();setListAttempt(n=>n+1);}
        }).catch(()=>{if (epoch===memoryEpoch.current) setStorageError(true);});
      }
      useEffect(()=>{
        memoryEpoch.current++;setReadyState('');setFavorites([]);setRecent([]);syncMemory('load');
        return ()=>{memoryEpoch.current++;};
      },[ctx,state]);
      const shelf = view === 'favorites' || view === 'recent';
      const records = view === 'recent' ? recent : favorites;
      const graph = view === 'atlas';
      const graphItems = graph ? items.filter(row => row && typeof row.name === 'string') : [];
      useEffect(()=>{ if(!graph) return; let live=true; setMeta(null); setMetaError(false); loadAtlas(ctx,()=>live).then(value=>{if(live)setMeta(value)}).catch(()=>{if(live)setMetaError(true)}); return ()=>{live=false}; },[ctx,graph,metaAttempt]);
      useEffect(()=>{
        let live=true;
        (async()=>{for(const s of states){
          if (!live) break;
          try {const value=await request(ctx,'list',{state:s,query:'',offset:0});if(live)setTotals(old=>({...old,[s]:value.total}));}catch{ /* show no count on failure */ }
        }})();return ()=>{live=false;};
      },[ctx,listAttempt]);
      function navigate(next, code=domain, page=0) {
        preferred.current=''; backToList(); setView(next); setOffset(page);setDomain(code);setFilter('all');
        if(next!==view || code!==domain){setDraft('');setQuery('');}
        if(next==='atlas') switchState('formal');
      }
      useEffect(() => { let active = true; request(ctx, 'status', {}).then(value => { if (active) { setVersion(typeof value.version === 'string' ? value.version : ''); setVersionSource(typeof value.source === 'string' ? value.source : ''); } }).catch(() => { if (active) setVersion(''); }); return () => { active = false; }; }, [ctx]);
      useEffect(() => { const timer = setTimeout(() => { const clean = draft.trim(); if (clean !== query) { preferred.current = ''; setOffset(0); setDesktopDetail(false);setMobileDetail(false); setQuery(clean); } }, 275); return () => clearTimeout(timer); }, [draft, query]);
      useEffect(() => {
        let active = true; const token = ++generation.current; activeMore.current = false;
        setLoading(true); setError(false); setNextOffset(null); setItems([]); setReadResult(null); setTotal(0); setCounts({});
        const refs = shelf && prefix ? records.map(row=>row.uid) : [];
        const input = { state, query, offset: 0, ...(state === 'formal' ? { type: filter } : {}) };
        async function load() {
          if (graph) return Promise.resolve({results:[],total:0});
          if (!shelf) return request(ctx,'list',input);
          const results=[];
          for (let i=0; i<refs.length && active; i+=50) {
            const page=await request(ctx,'resolve',{state,query,refs:refs.slice(i,i+50)});
            results.push(...validResults(page));
          }
          return {results,total:results.length};
        }
        load().then(async value => {
          if (!active || token !== generation.current) return;
          setOverview(value.overview || []);
          const resolved = new Set(value.results.map(row=>row.uid));
          setMissing(shelf && !query ? records.filter(row=>!resolved.has(row.uid)) : []);
          const valid = validResults(value);
          const wanted = (graph || shelf) ? '' : preferred.current;
          // Follow the saved selection across pages, without exposing stale results.
          while (!graph && wanted && !valid.some(result => resultKey(result) === wanted) && value.nextOffset != null && value.nextOffset < restoreLimit.current) {
            const next = await request(ctx, 'list', { ...input, offset: value.nextOffset });
            if (!active || token !== generation.current) return;
            if (next.nextOffset != null && next.nextOffset <= value.nextOffset) break;
            valid.push(...validResults(next)); value = next;
          }
          setItems(valid); setTotal(Number.isInteger(value.total) ? value.total : valid.length);
          setCounts(value.counts && typeof value.counts === 'object' ? value.counts : {}); setNextOffset(value.nextOffset == null ? null : value.nextOffset);
          const next = valid.find(result => resultKey(result) === wanted) || (!wanted ? valid[0] : undefined);
          selectionRef.current = next ? resultKey(next) : ''; setSelection(selectionRef.current); preferred.current = selectionRef.current; restoreLimit.current = valid.length; if (wanted && !next) { clearTimeout(copyTimer.current); setToast('selectionMissing'); copyTimer.current = setTimeout(() => setToast(null), 2500); }
        }).catch(() => { if (active && token === generation.current) setError(true); }).finally(() => { if (active && token === generation.current) setLoading(false); });
        return () => { active = false; if (token === generation.current) generation.current++; };
      }, [ctx, state, query, filter, listAttempt,view,domain,offset,shelf && prefix]);
      useEffect(() => {
        if (view !== 'list' || loading || error || (selection && !items.some(row=>!row.name && resultKey(row)===selection))) return;
        try { window.sessionStorage.setItem(storageKey, JSON.stringify({ state, query, filter, selected: selection, loaded: items.length })); } catch { /* best effort */ } }, [view, loading, error, state, query, filter, selection, items]);
      const selected = items.find(result => resultKey(result) === selection);
      const selectedPath = selected?.path, selectedLine = selected?.line;
      useEffect(() => {
        if (!selectedPath || !selectedLine) return;
        let active = true;
        request(ctx, 'read', { path: selectedPath, line: selectedLine }).then(value => {
          if (value.path !== selectedPath || typeof value.text !== 'string' || !Number.isInteger(value.startLine) || !Number.isInteger(value.endLine)) throw new Error('Invalid document excerpt');
          if (active) setReadResult({ path: selectedPath, line: selectedLine, attempt: readAttempt, value });
        }).catch(err => { if (active) setReadResult({ path: selectedPath, line: selectedLine, attempt: readAttempt, error: true, stale: /过期|重新搜索|已更新|已变化|expired|search again|stale/i.test(err.publicMessage || '') }); });
        return () => { active = false; };
      }, [ctx, selectedPath, selectedLine, readAttempt]);
      useEffect(() => { setExpanded(false); if (detailRef.current) detailRef.current.scrollTop = 0; }, [selectedPath, selectedLine]);
      useEffect(() => () => clearTimeout(copyTimer.current), []);
      const currentRead = readResult?.path === selectedPath && readResult?.line === selectedLine && readResult?.attempt === readAttempt ? readResult : null;
      const document = currentRead?.value;
      const favorite = !!selected && favorites.some(r=>r.uid===selected.uid);
      useEffect(()=>{
        if (desktopDetail && document && selected?.uid && prefix && items.includes(selected)) syncMemory('open',selected);
      },[desktopDetail,document,prefix]);
      const endLine = selected && Math.max(selected.line, Number.isInteger(selected.endLine) ? selected.endLine : selected.line);
      const citation = document ? sourceLabel(document.path, document.startLine, document.endLine) : '';
      const renderedSource = useMemo(() => document ? document.text.split(/\r?\n/).map((text, index) => ({ line: document.startLine + index, text })) : [], [document]);
      const hitLines = useMemo(() => renderedSource.filter(row => row.line >= selectedLine && row.line <= endLine), [renderedSource, selectedLine, endLine]);
      const collapsedSource = hitLines.length ? hitLines : renderedSource; const displayLines = expanded ? renderedSource : collapsedSource;
      const copyText = useCallback(async text => {
        let copied = false;
        try { if (window.navigator.clipboard?.writeText) { await window.navigator.clipboard.writeText(text); copied = true; } } catch { /* use fallback */ }
        if (!copied && root.current) {
          const doc = root.current.ownerDocument; const previous = doc.activeElement; const area = doc.createElement('textarea');
          area.value = text; area.setAttribute('readonly', ''); area.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0'; root.current.appendChild(area);
          try { area.focus(); area.select(); copied = doc.execCommand('copy'); } catch { /* report failure */ } finally { area.remove(); previous?.focus?.(); }
        }
        if (!root.current) return; clearTimeout(copyTimer.current); setToast(copied ? 'copied' : 'copyError'); copyTimer.current = setTimeout(() => setToast(null), 2000);
      }, []);
      const exportView = useCallback(() => { if (document) { copyText(`${document.text}\n\n${citation}`); return; } const text = items.map(item => `${item.title || item.path}\t${sourceLabel(item.path, item.line, item.endLine)}`).join('\n'); if (text) copyText(text); }, [document, citation, items, copyText]);
      const shareView = useCallback(() => { const text = document ? citation : items.map(item => sourceLabel(item.path, item.line, item.endLine)).join('\n'); if (text) copyText(text); }, [document, citation, items, copyText]);
      const documentText = document?.text;
      const markdown = useMemo(() => documentText === undefined ? null : renderMarkdown(h, documentText, query, {
        copyCode: copyText, codeLabel: t('copyCode'), plainLabel: t('plain'),
        kindLabel: kind => t(({ table: 'table', preference: 'rule', env: 'guide', pitfall: 'incident' })[kind]),
        documentTitle: selected?.title,
      }), [documentText, query, copyText, locale, t, selected?.title]);
      useEffect(() => {
        if (mode === 'source' && document) detailRef.current?.querySelector('.dsh-kb-lines .dsh-kb-hit')?.scrollIntoView({ block: 'start' });
      }, [mode, document, expanded]);
      function select(next, open = true) { if (next !== selectionRef.current) { selectionRef.current = next; preferred.current = next; setSelection(next); setReadResult(null); setReadAttempt(n => n + 1); } if (open) { setDesktopDetail(true); setMobileDetail(true); } }
      function backToList() { const previous = selectionRef.current; setDesktopDetail(false); setMobileDetail(false); window.requestAnimationFrame(() => resultRefs.current.get(previous)?.focus()); }
      function close() { backToList(); select('', false); }
      useEffect(() => { if (mobileDetail && selected && root.current?.clientWidth <= 820) detailRef.current?.querySelector('.dsh-kb-mobile-back')?.focus(); }, [mobileDetail, selectedPath, selectedLine]);
      function submit(value) { const clean = value.trim(); setDraft(clean); if (clean !== query) { preferred.current = ''; setOffset(0);backToList(); setQuery(clean); } }
      function switchState(next) { if (next === state) return; setReadyState(''); setState(next); setDraft(''); setQuery(''); setFilter('all'); preferred.current = ''; setDesktopDetail(false); setMobileDetail(false); setReadAttempt(n => n + 1); }
      function filterBy(next) { if (next !== filter) { preferred.current = ''; setFilter(next); } }
      function refreshList() { restoreLimit.current = Math.max(items.length, 20); setReadResult(null); setItems([]); setReadAttempt(n => n + 1); setListAttempt(n => n + 1); }
      function loadMore() {
        if (nextOffset == null || loading || activeMore.current) return;
        const token = generation.current; activeMore.current = true; setLoading(true); setError(false);
        request(ctx, 'list', { state, query, offset: nextOffset, ...(state === 'formal' ? { type: filter } : {}) }).then(value => {
          if (token !== generation.current) return; const valid = validResults(value);
          setItems(current => [...current, ...valid.filter(result => !current.some(item => resultKey(item) === resultKey(result)))]);
          if (Number.isInteger(value.total)) setTotal(value.total); if (value.counts && typeof value.counts === 'object') setCounts(value.counts);
          setNextOffset(value.nextOffset == null ? null : value.nextOffset);
        }).catch(() => { if (token === generation.current) setError(true); }).finally(() => { if (token === generation.current) { activeMore.current = false; setLoading(false); } });
      }
      useEffect(() => {
        function onKey(event) {
          const key = event.key.toLowerCase(); const editable = event.target?.closest?.('input,textarea,select,[contenteditable]:not([contenteditable=false])');
          if(event.target?.closest?.('button') && key==='enter') return;
          if (!root.current?.getClientRects().length || event.defaultPrevented || event.isComposing || (editable && !root.current.contains(editable))) return;
          if (event.target !== window.document?.body && event.target !== window.document?.documentElement && !root.current.contains(event.target)) return;
          if (((event.ctrlKey || event.metaKey) && key === 'k') || (!editable && !event.ctrlKey && !event.metaKey && key === '/')) { event.preventDefault(); setMobileDetail(false); searchRef.current?.focus(); return; }
          if (key === 'escape' && (editable === searchRef.current || !editable)) {
             if (draft || query) { event.preventDefault(); submit(''); return; }
             if (selected) { event.preventDefault(); close(); return; }
           }
           if (editable || event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) return;
          if (key === 'm' && selected) { event.preventDefault(); setMode(old => old === 'read' ? 'source' : 'read'); return; }
          if (key === 'enter' && selected && !editable) { event.preventDefault(); select(selectionRef.current || selection, true); return; }
          if (key === 'arrowup' || key === 'arrowdown') { if (!items.length || detailRef.current?.contains(event.target)) return; event.preventDefault(); const index = items.findIndex(item => resultKey(item) === selection); const next = items[Math.min(items.length-1, Math.max(0, index + (key === 'arrowdown' ? 1 : -1)))]; const id = resultKey(next); select(id, mobileDetail); const node = resultRefs.current.get(id); node?.scrollIntoView({ block: 'nearest' }); if (event.target?.closest?.('.dsh-kb-result')) node?.focus({ preventScroll: true }); }
        }
        window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey);
      }, [items, selection, selected, mobileDetail, draft, query]);
      const button = (label, icon, onClick, props = {}) => h('button', { type: 'button', title: label, 'aria-label': label, className: 'dsh-kb-icon', onClick, ...props }, h(Icon, { name: icon }));
      const segmented = (label, values, active, action) => h('div', { className: 'dsh-kb-segment', role: 'group', 'aria-label': label }, values.map(([value, caption]) => h('button', { type: 'button', key: value, 'aria-pressed': active === value, onClick: () => action(value) }, caption)));
      const goAnchor = id => { const target = [...(detailRef.current?.querySelectorAll('[id]') || [])].find(node => node.id === id); target?.scrollIntoView({ block: 'start', behavior: 'smooth' }); };
      return h('section', { className: `dsh-kb${graph ? ' is-atlas' : ''}${wide ? ' is-wide' : ''}`, ref: root, 'aria-label': t('title') },
        h('style', null, styles), h('div', { className: 'dsh-kb-shell' },
        h('header', { className: 'dsh-kb-top' },
          h('div', { className: 'dsh-kb-head-row' },
            h('div', { className: 'dsh-kb-brand', title: t('memoryTitle') }, h(Icon, { name: 'book', size: 20 }), h('h1', null, t('memoryTitle')),
              h('button', { type: 'button', className: 'dsh-kb-version', onClick: () => ctx.layout.selectPanel('plugins'), title: versionSource ? `${t('localSource')}: ${versionSource}` : t('manage'), 'aria-label': `${t('manage')}${version ? ` · v${version}` : ''}` }, h('span', { className: `dsh-kb-dot${version ? ' is-ready' : ''}`, 'aria-hidden': true }), h('span', { role: 'status' }, version === null ? t('versionLoading') : version ? `v${version}` : t('versionUnknown')))),
            h('div', { className: 'dsh-kb-actions' },

              button(t('refresh'), 'refresh', refreshList, { className: 'dsh-kb-icon dsh-kb-action-refresh' }),
              h('button', { type: 'button', className: 'dsh-kb-export', title: t('exportView'), 'aria-label': t('exportView'), onClick: exportView }, h(Icon, { name: 'export', size: 14 }), h('span', null, t('exportView')), h(Icon, { name: 'chevron', size: 12, className: 'dsh-kb-chevron' })),
              button(t('share'), 'share', shareView, { className: 'dsh-kb-icon dsh-kb-action-share' }),
              button(t('fullscreen'), 'fullscreen', () => setWide(open => !open), { className: 'dsh-kb-icon dsh-kb-action-fullscreen', 'aria-pressed': wide }),
              button(t('close'), 'close', close, { className: 'dsh-kb-icon dsh-kb-action-close' }),
            )),
          h('nav',{className:'dsh-kb-atlas','aria-label':t('status')},
            states.map(s=>h('button',{key:s,type:'button','aria-pressed':!graph && state===s,onClick:()=>{navigate('list');switchState(s);}},t(s),totals[s]!=null?'  '+totals[s]:'')),
            ['favorites','recent','atlas'].map(s=>h('button',{key:s,type:'button',disabled:s!=='atlas'&&!prefix,'aria-pressed':view===s,onClick:()=>navigate(view===s?'list':s)},t(s))),
            storageError && h('small',{role:'alert'},t('storageFail'),h('button',{type:'button',onClick:()=>syncMemory('load')},t('retry')))),
          !graph && h('form', { className: 'dsh-kb-search', role: 'search', onSubmit: event => { event.preventDefault(); submit(draft); } }, h(Icon, { name: 'search' }), h('input', { ref: searchRef, type: 'text', maxLength: 300, placeholder: t('placeholder'), 'aria-label': t('search'), value: draft, onChange: event => setDraft(event.target.value) }), draft ? button(t('clear'), 'close', () => submit('')) : h('kbd', { title: t('shortcuts') }, '/ · Ctrl/Cmd+K')),
        ),
        h('div', { className: `dsh-kb-workspace${desktopDetail && selected ? ' is-desktop-detail' : ''}${mobileDetail && selected ? ' is-mobile-detail' : ''}` },
          h('section', { className: 'dsh-kb-list-pane', 'aria-label': t('results') },
             !graph && h('div', { className: 'dsh-kb-list-head' },
               h('div', { className: 'dsh-kb-list-filters' },
                 view==='list' && state === 'formal' && h('div', { className: 'dsh-kb-pills', role: 'group', 'aria-label': t('filters') }, ['all', ...types].map(type => h('button', { key: type, type: 'button', className: 'dsh-kb-pill', 'aria-pressed': filter === type, onClick: () => filterBy(type) }, t(type)))),
                 h('span', { className: 'dsh-kb-list-total', title: query || t('results') }, t('resultHint').replace('%s', total)))),
            h('div', { key: view+domain+offset+query, className: 'dsh-kb-list-scroll'+(graph?' is-meta':'') },
              graph && h(MetaGraph,{data:meta,error:metaError,t,searchRef,onRetry:()=>setMetaAttempt(n=>n+1)}),
              shelf && !query && missing.length>0 && !loading && !error && h('div',{className:'dsh-kb-atlas'},
                h('span',null,missing.length+' '+t('unavailable')),
                view==='favorites' && missing.map(row=>h('button',{key:row.uid,type:'button',
                  onClick:()=>syncMemory('unsave',row)},t('unfavorite')+' · '+row.uid.slice(0,10)))),
              !graph && items.length > 0 && h('ul', { className: 'dsh-kb-items' }, items.map(result => {
                const id = resultKey(result); const filename = result.path.split(/[\\/]/).pop();
                const lineLabel = `:${result.line}${result.endLine > result.line ? `–${result.endLine}` : ''}`;
                return h('li', { key: id }, h('button', { type: 'button', className: 'dsh-kb-result', ref: node => { if (node) resultRefs.current.set(id, node); else resultRefs.current.delete(id); }, 'aria-current': selection === id ? 'true' : undefined, onClick: () => select(id) },
                  h('div', { className: 'dsh-kb-result-top' }, favorites.some(r=>r.uid===result.uid) && h('span',{title:t('favorites')},'★'), state === 'formal' && types.includes(result.type) && h('span', { className: 'dsh-kb-badge' }, t(result.type)), h('span', { className: 'dsh-kb-result-line' }, lineLabel)),
                  h('div', { className: 'dsh-kb-result-title' }, shelf && records.some(row=>row.uid===result.uid && row.revision!==result.revision) && h('small',null,t('changed')+' · '), highlightMatches(result.title || filename, query)),
                  result.snippet && h('div', { className: 'dsh-kb-result-snippet' }, highlightMatches(result.snippet.replace(/\s+/g, ' '), query)),
                  h('div', { className: 'dsh-kb-result-meta' }, h('span', { title: sourceLabel(result.path, result.line, result.endLine), className: 'dsh-kb-file' }, result.path))));
              })),
              !graph && loading && h('div', { className: 'dsh-kb-progress', role: 'status' }, t('loading')),
              !graph && error && h('div', { className: 'dsh-kb-empty', role: 'alert' }, h('p', { className: 'dsh-kb-error' }, t('searchError')), h('button', { className: 'dsh-kb-button', type: 'button', onClick: refreshList }, t('refreshList'))),
              !graph && !loading && !error && !items.length && h('div', { className: 'dsh-kb-empty', role: 'status' }, t(filter === 'all' ? 'empty' : 'filteredEmpty')),
              !graph && !loading && !error && items.length > 0 && h('div', { className: 'dsh-kb-footer' }, nextOffset != null ? h('button', { type: 'button', className: 'dsh-kb-button', onClick: loadMore }, t('loadMore')) : t('noMore')))),
            h('div', { className: 'dsh-kb-reader-canvas' }, h('article', { ref: detailRef, tabIndex: 0, className: 'dsh-kb-detail', 'aria-label': t('detail') }, selected ? h(React.Fragment, null,
             h('header', { className: 'dsh-kb-toolbar' }, h('button', { type: 'button', className: 'dsh-kb-icon dsh-kb-mobile-back', 'aria-label': t('back'), onClick: backToList }, h(Icon, { name: 'back' }), h('span', null, t('back'))),
              h('button', { type: 'button', disabled: !document, className: 'dsh-kb-citation', title: `${t('copyCitation')}: ${citation}`, 'aria-label': `${t('copyCitation')}: ${citation}`, onClick: () => copyText(citation) }, h(Icon, { name: 'link' }), h('span', null, citation)),
              segmented(t('detail'), [['read', t('reading')], ['source', t('original')]], mode, setMode),
              h('button', { type: 'button', disabled: !document, className: 'dsh-kb-button', title: t('copy'), 'aria-label': t('copy'), onClick: () => copyText(`${document.text}\n\n${citation}`) }, h(Icon, { name: 'copy', size: 14 }), h('span', { className: 'dsh-kb-copy-label' }, t('copy'))), button(t('close'), 'close', close)),
            h('div', { className: 'dsh-kb-page' }, h('h2', { className: 'dsh-kb-page-title' }, selected.title || selected.path), h('div', { className: 'dsh-kb-page-meta' }, h('span', { className: 'dsh-kb-badge' }, t(state)), h('button',{className:'dsh-kb-button',type:'button',disabled:!document||!prefix||!selected.uid,'aria-pressed':favorite,onClick:()=>syncMemory(favorite?'unsave':'save',selected)},favorite?'★ '+t('unfavorite'):'☆ '+t('favorite'))), h('p', { className: 'dsh-kb-note' }, t('verifyHint')),
               !currentRead && h('div', { className: 'dsh-kb-progress', role: 'status' }, t('readLoading')),
              currentRead?.error && h('div', { role: 'alert' }, h('p', { className: 'dsh-kb-error' }, t(currentRead.stale ? 'stale' : 'readError')), h('button', { type: 'button', className: 'dsh-kb-button', onClick: () => setReadAttempt(n => n + 1) }, t('retry')), currentRead.stale && h('button', { type: 'button', className: 'dsh-kb-button', onClick: refreshList }, t('refreshList'))),
               document && (mode === 'read' ? h(React.Fragment, null, markdown.sections.length >= 3 && h('nav', { className: 'dsh-kb-anchors', 'aria-label': t('sections') }, h('span', { className: 'dsh-kb-muted' }, t('sections')), markdown.sections.map(section => h('button', { type: 'button', key: section.id, onClick: () => goAnchor(section.id) }, section.label))), h('div', { className: 'dsh-kb-markdown' }, markdown.nodes)) : h(React.Fragment, null,
                h('div', { className: 'dsh-kb-source-head' }, h('span', null, t(endLine === selected.line ? 'line' : 'lineRange').replace('%s', endLine === selected.line ? selected.line : `${selected.line}–${endLine}`)), collapsedSource.length < renderedSource.length && h('button', { type: 'button', className: 'dsh-kb-button', 'aria-expanded': expanded, onClick: () => setExpanded(open => !open) }, t(expanded ? 'collapse' : 'expand'))),
                 h('ol', { className: 'dsh-kb-lines', start: displayLines[0]?.line }, displayLines.map(row => h('li', { key: row.line, className: row.line >= selected.line && row.line <= endLine ? 'dsh-kb-hit' : undefined }, h('span', { className: 'dsh-kb-line-num', 'aria-hidden': true }, row.line), h('code', null, highlightMatches(row.text, query))))))))) : h('div', { className: 'dsh-kb-empty' }, t('choose'))))),
          toast && h('div', { className: `dsh-kb-toast${toast === 'copyError' ? ' is-error' : ''}`, role: 'status' }, t(toast))));
    }
    function PanelIcon({ size = 18 }) { return h(Icon, { name: 'book', size }); }
    return { inject: ['slots', 'remote', 'layout', 'locale'], async apply(ctx) { await ctx.remote.$mount({ package: '@local/dsh-knowledge-base', descriptors: [descriptor] }); const namespace = 'dsh-knowledge-base'; ctx.effect(() => ctx.locale.register(namespace, { 'zh-CN': Object.fromEntries(Object.entries(messages).map(([key, pair]) => [key, pair[0]])), en: Object.fromEntries(Object.entries(messages).map(([key, pair]) => [key, pair[1]])) })); const t = key => messages[key]?.[/^zh(?:-|$)/i.test(ctx.locale.getSnapshot().active) ? 0 : 1] ?? key; ctx.inject(['remote.knowledgeBase'], scoped => { scoped.slots.inject('main', () => scoped.slots.register({ name: 'main', key: panelId }, () => h(KnowledgePanel, { ctx: scoped, t }))); scoped.slots.inject('sidebar.panellist', () => scoped.slots.register({ name: 'sidebar.panellist', id: panelId, order: 32, label: () => t('nav') }, PanelIcon)); }); } };
  },
});
