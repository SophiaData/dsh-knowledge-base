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
    const messages = {
      nav: ['知识库', 'Knowledge base'], title: ['数仓知识库', 'Data warehouse knowledge base'],
      localSource: ['本机数仓知识库', 'Local warehouse knowledge base'], selectionMissing: ['原条目已不可用，请重新选择。', 'The previous entry is unavailable. Select another.'], version: ['版本', 'Version'], versionLoading: ['读取中…', 'Loading…'], versionUnknown: ['暂不可用', 'Unavailable'], source: ['来源', 'Source'], manage: ['前往插件管理', 'Manage plugins'], manageHint: ['通过 DSH 插件管理更新', 'Update through DSH plugin management'], export: ['导出阅读内容', 'Export reading'], share: ['复制分享出处', 'Copy share citation'],
      search: ['搜索', 'Search'], placeholder: ['搜索标题、表名或正文', 'Search titles, tables or text'], clear: ['清空搜索', 'Clear search'], filters: ['按分类筛选', 'Filter by category'], all: ['全部', 'All'], rule: ['规范', 'Standard'], table: ['表口径', 'Table'], incident: ['排障', 'Troubleshooting'], guide: ['导航', 'Guide'],
      formal: ['正式知识', 'Formal'], pending: ['待审核', 'Pending'], archived: ['已归档', 'Archived'], status: ['知识状态', 'Knowledge status'],
      results: ['知识条目', 'Knowledge entries'], browse: ['目录浏览', 'Browse directory'], loading: ['正在加载…', 'Loading…'], searchError: ['加载失败，请重试。', 'Could not load entries. Try again.'], empty: ['暂无匹配条目。', 'No matching entries.'], filteredEmpty: ['此分类下没有匹配条目。', 'No entries in this category.'], loadMore: ['加载更多', 'Load more'], noMore: ['已显示全部条目', 'All entries shown'], close: ['关闭详情', 'Close details'], back: ['返回列表', 'Back to list'], detail: ['原文详情', 'Document detail'], choose: ['选择左侧条目阅读原文', 'Select an entry to read its source'], readLoading: ['正在读取原文…', 'Loading document…'], readError: ['读取原文失败。', 'Could not load document.'], retry: ['重试', 'Retry'], refreshList: ['刷新列表', 'Refresh list'], stale: ['出处已失效，刷新列表后重新读取。', 'This citation is stale. Refresh the list to read again.'], original: ['原文源码', 'Source'], reading: ['阅读视图', 'Reading view'], code: ['代码', 'Code'], plain: ['纯文本', 'Plain text'], line: ['第 %s 行', 'Line %s'], lineRange: ['第 %s 行', 'Lines %s'], expand: ['展开上下文', 'Expand context'], collapse: ['收起上下文', 'Collapse context'], copy: ['复制原文与出处', 'Copy text and citation'], copyCitation: ['复制出处', 'Copy citation'], copyCode: ['复制代码', 'Copy code'], copied: ['已复制', 'Copied'], copyError: ['复制失败，请手动复制。', 'Copy failed. Copy manually.'], verifyHint: ['线上字段与分区仍需另行核验。', 'Verify live columns and partitions separately.'], sections: ['本节目录', 'In this section'], shortcuts: ['搜索 / 或 Ctrl/Cmd+K · 切换阅读 M · 上下选择 ↑ ↓ · 关闭 Esc', 'Search / or Ctrl/Cmd+K · Toggle view M · Navigate ↑ ↓ · Close Esc'],
    };
    const styles = `
.dsh-kb{--kb-bg:var(--dsw-alias-bg-base);--kb-card:var(--dsw-alias-bg-layer-1);--kb-layer:var(--dsw-alias-bg-layer-2);--kb-line:var(--dsw-alias-border-l1);--kb-strong-line:var(--kb-line);--kb-accent:var(--dsw-alias-brand-primary);--kb-text:var(--dsw-alias-label-primary);--kb-muted:var(--dsw-alias-label-secondary);--kb-warn:var(--kb-muted);--kb-error:var(--kb-text);--kb-paper:color-mix(in srgb,var(--kb-bg) 96%,var(--kb-warn));--kb-sidebar:color-mix(in srgb,var(--kb-card) 95%,var(--kb-warn));--kb-code:color-mix(in srgb,var(--kb-layer) 95%,var(--kb-warn));--kb-tint:color-mix(in srgb,var(--kb-accent) 10%,var(--kb-paper));--kb-hit:color-mix(in srgb,var(--kb-warn) 22%,var(--kb-paper));flex:1;display:flex;flex-direction:column;height:100%;width:100%;min-height:0;min-width:0;overflow:hidden;background:var(--kb-paper);color:var(--kb-text);font-size:13px;line-height:1.55;position:relative}
.dsh-kb *{box-sizing:border-box}.dsh-kb button{font:inherit;color:inherit;cursor:pointer}.dsh-kb button:disabled{cursor:default;opacity:.55}.dsh-kb button:focus-visible,.dsh-kb input:focus-visible{outline:2px solid var(--kb-accent);outline-offset:2px}.dsh-kb button:not(:disabled):hover{background:var(--kb-tint)}.dsh-kb h1,.dsh-kb h2,.dsh-kb h3,.dsh-kb p{margin:0}.dsh-kb svg{display:block;flex:none}.dsh-kb-markdown a,.dsh-kb a{color:var(--kb-accent)}.dsh-kb mark{background:var(--kb-hit);color:var(--kb-text);border-radius:2px}.dsh-kb-muted{color:var(--kb-muted)}.dsh-kb-error{color:var(--kb-error);overflow-wrap:anywhere}
.dsh-kb-top{display:flex;align-items:center;gap:12px;flex:none;height:58px;padding:0 24px;border-bottom:0;background:transparent;min-width:0;position:relative}.dsh-kb-top .dsh-kb-search{position:absolute;left:50%;transform:translateX(-50%);width:min(420px,38%)}.dsh-kb-brand{display:flex;align-items:center;gap:8px;white-space:nowrap;color:var(--kb-text);font:650 16px/1.3 inherit}.dsh-kb-brand svg{color:var(--kb-accent)}.dsh-kb-brand h1{font-size:15px;font-weight:650}.dsh-kb-segment{display:flex;align-items:center;gap:2px;padding:2px;border:1px solid var(--kb-line);border-radius:7px;background:var(--kb-card);flex:none}.dsh-kb-segment button{border:0;background:none;padding:3px 8px;border-radius:5px;white-space:nowrap;color:var(--kb-muted);font-size:12px}.dsh-kb-segment button[aria-pressed=true]{background:var(--kb-tint);color:var(--kb-accent);font-weight:650}.dsh-kb-search{display:flex;align-items:center;gap:6px;border:1px solid var(--kb-line);border-radius:16px;background:var(--kb-card);padding:0 14px;min-width:260px;max-width:420px;flex:1;height:38px;box-shadow:0 3px 12px color-mix(in srgb,var(--kb-text) 8%,transparent);color:var(--kb-muted)}.dsh-kb-search input{border:0;outline:none!important;min-width:0;flex:1;background:none;color:var(--kb-text);font:inherit}.dsh-kb-search input::placeholder{color:var(--kb-muted)}.dsh-kb-search:focus-within{border-color:var(--kb-accent)}.dsh-kb-search kbd{font:11px monospace;border:1px solid var(--kb-line);padding:0 4px;border-radius:3px}.dsh-kb-icon,.dsh-kb-button{border:1px solid var(--kb-line);border-radius:6px;background:none;display:inline-flex;align-items:center;justify-content:center;gap:5px;white-space:nowrap;padding:4px 8px;min-height:28px;font-size:12px}.dsh-kb-icon{border:0;padding:5px;min-height:26px}.dsh-kb-version{margin-left:auto;display:flex;align-items:center;gap:5px;white-space:nowrap;color:var(--kb-muted);font-size:11px}.dsh-kb-version .dsh-kb-icon{color:var(--kb-muted)}.dsh-kb-top-actions{display:flex;align-items:center;gap:2px;flex:none;padding:3px;border:1px solid var(--kb-line);border-radius:16px;background:var(--kb-card);box-shadow:0 3px 10px color-mix(in srgb,var(--kb-text) 7%,transparent)}.dsh-kb-floatbar{position:absolute;z-index:5;left:50%;bottom:16px;transform:translateX(-50%);display:flex;align-items:center;gap:10px;max-width:min(720px,calc(100% - 32px));padding:10px 14px;border:1px solid var(--kb-line);border-radius:18px;background:var(--kb-card);box-shadow:0 6px 20px color-mix(in srgb,var(--kb-text) 14%,transparent);color:var(--kb-muted);font-size:12px}.dsh-kb-floatbar-title{max-width:260px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--kb-text);font-weight:650}.dsh-kb-floatbar-meta{font-family:ui-monospace,monospace;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.dsh-kb-floatbar .dsh-kb-icon{flex:none}
.dsh-kb-workspace{display:grid;grid-template-columns:clamp(280px,30vw,360px) minmax(0,1fr);gap:18px;flex:1;min-height:0;min-width:0;overflow:hidden;padding:0 24px 24px}.dsh-kb-list-pane{display:flex;flex-direction:column;min-height:0;min-width:0;background:var(--kb-card);border:1px solid var(--kb-line);border-radius:18px;box-shadow:0 4px 18px color-mix(in srgb,var(--kb-text) 8%,transparent);overflow:hidden}.dsh-kb-list-head{padding:12px 12px 9px;flex:none;border-bottom:1px solid var(--kb-line)}.dsh-kb-pills{display:flex;flex-wrap:wrap;gap:4px;margin-bottom:9px}.dsh-kb-pill{border:1px solid var(--kb-line);border-radius:20px;padding:2px 7px;background:none;color:var(--kb-muted);font-size:11px;line-height:1.5}.dsh-kb-pill[aria-pressed=true]{color:var(--kb-accent);background:var(--kb-tint);border-color:var(--kb-accent);font-weight:600}.dsh-kb-count{display:flex;justify-content:space-between;gap:6px;font-size:11px;color:var(--kb-muted);align-items:center}.dsh-kb-count span:first-child{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}.dsh-kb-list-scroll{overflow:auto;flex:1;min-height:0;scrollbar-width:thin;padding:10px 12px 18px}.dsh-kb-items{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:4px}.dsh-kb-result{background:none;display:block;text-align:left;width:100%;border:1px solid var(--kb-line);border-radius:14px;padding:14px 14px 12px;position:relative;min-width:0}.dsh-kb-result[aria-current=true]{background:var(--kb-tint);border-color:var(--kb-line);box-shadow:inset 3px 0 var(--kb-accent)}.dsh-kb-result-title{font-weight:650;font-size:13px;line-height:1.4;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}.dsh-kb-result-snippet{margin:4px 0;color:var(--kb-muted);font-size:12px;line-height:1.45;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}.dsh-kb-result-meta{color:var(--kb-muted);font-size:10px;display:flex;align-items:center;gap:6px;min-width:0}.dsh-kb-file{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-family:monospace}.dsh-kb-badge{border:1px solid var(--kb-line);padding:0 5px;border-radius:4px;white-space:nowrap;flex:none}.dsh-kb-empty,.dsh-kb-progress{padding:18px 12px;text-align:center;color:var(--kb-muted)}.dsh-kb-empty .dsh-kb-button{margin-top:8px}.dsh-kb-footer{padding:8px;text-align:center;color:var(--kb-muted);font-size:11px}
.dsh-kb-detail{min-width:0;min-height:0;overflow:auto;scrollbar-width:thin;position:relative;background:var(--kb-card);border:1px solid var(--kb-line);border-radius:20px;box-shadow:0 5px 22px color-mix(in srgb,var(--kb-text) 10%,transparent)}.dsh-kb-toolbar{display:flex;align-items:center;gap:8px;position:sticky;top:0;z-index:2;min-height:46px;padding:7px 16px;border-bottom:1px solid var(--kb-line);background:var(--kb-paper)}.dsh-kb-citation{min-width:0;flex:1;display:flex;align-items:center;gap:5px;font-family:monospace;font-size:11px;color:var(--kb-muted);border:0;background:none;text-align:left;padding:5px 0}.dsh-kb-citation span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.dsh-kb-mobile-back{display:none}.dsh-kb-page{max-width:960px;margin:0 auto;padding:28px clamp(20px,4vw,56px) 44px}.dsh-kb-page-title{font-size:29px;line-height:1.28;font-weight:720;overflow-wrap:anywhere;margin-bottom:24px!important}.dsh-kb-page-meta{display:flex;align-items:center;gap:7px;color:var(--kb-muted);font-size:12px;margin-bottom:9px}.dsh-kb-anchors{display:flex;align-items:baseline;flex-wrap:wrap;gap:6px 10px;font-size:12px;padding:10px 0;margin-bottom:16px;border-top:1px solid var(--kb-line);border-bottom:1px solid var(--kb-line)}.dsh-kb-anchors button{border:0;padding:2px 4px;background:none;color:var(--kb-accent);text-align:left;overflow-wrap:anywhere}.dsh-kb-note{margin-top:26px!important;padding-top:12px;border-top:1px solid var(--kb-line);color:var(--kb-muted);font-size:12px}.dsh-kb-source-head{display:flex;justify-content:space-between;align-items:center;gap:10px;color:var(--kb-muted);font-size:12px}.dsh-kb-lines{list-style:none;padding:9px 0;margin:12px 0;background:var(--kb-code);border:1px solid var(--kb-line);border-radius:7px;font:12px/1.65 monospace;overflow:auto}.dsh-kb-lines li{display:flex;align-items:baseline;min-width:100%;width:max-content;padding-right:12px}.dsh-kb-lines li.dsh-kb-hit{background:var(--kb-hit);box-shadow:inset 3px 0 var(--kb-warn)}.dsh-kb-line-num{display:inline-block;min-width:52px;padding:0 12px;color:var(--kb-muted);user-select:none;text-align:right;position:sticky;left:0;background:var(--kb-code)}.dsh-kb-lines li.dsh-kb-hit .dsh-kb-line-num{background:var(--kb-hit)}.dsh-kb-lines code{white-space:pre;min-width:1ch}.dsh-kb-toast{position:absolute;bottom:18px;left:50%;transform:translateX(-50%);z-index:4;padding:8px 14px;border:1px solid var(--kb-line);border-radius:8px;background:var(--kb-card);color:var(--kb-text);box-shadow:0 2px 12px color-mix(in srgb,var(--kb-text) 12%,transparent);white-space:nowrap}.dsh-kb-toast.is-error{color:var(--kb-error)}
.dsh-kb-markdown{font-size:14px;line-height:1.85;overflow-wrap:anywhere}.dsh-kb-markdown p{margin:0 0 14px}.dsh-kb-markdown h1,.dsh-kb-markdown h2,.dsh-kb-markdown h3,.dsh-kb-markdown h4,.dsh-kb-markdown h5,.dsh-kb-markdown h6{font-weight:680;line-height:1.4;margin:24px 0 12px;scroll-margin-top:66px}.dsh-kb-markdown h1{font-size:25px}.dsh-kb-markdown h2{font-size:21px;border-bottom:1px solid var(--kb-line);padding-bottom:7px}.dsh-kb-markdown h3{font-size:17px}.dsh-kb-markdown h4,.dsh-kb-markdown h5,.dsh-kb-markdown h6{font-size:15px}.dsh-kb-markdown > :first-child{margin-top:0}.dsh-kb-markdown ul,.dsh-kb-markdown ol{margin:10px 0 18px;padding-left:25px}.dsh-kb-markdown li{margin:4px 0}.dsh-kb-markdown blockquote{margin:16px 0;padding:5px 14px;border-left:3px solid var(--kb-strong-line);background:var(--kb-code);color:var(--kb-muted)}.dsh-kb-markdown blockquote p:last-child{margin:0}.dsh-kb-markdown code{font:12px/1.6 monospace;background:var(--kb-code);border-radius:4px;padding:1px 4px}.dsh-kb-markdown pre{margin:12px 0;padding:12px 14px;background:var(--kb-code);border:1px solid var(--kb-line);border-radius:7px;overflow:auto;white-space:pre;font:12px/1.65 monospace}.dsh-kb-markdown pre code{background:none;padding:0}.dsh-kb-markdown table{border-collapse:collapse;font-size:13px;max-width:100%}.dsh-kb-markdown th,.dsh-kb-markdown td{border:1px solid var(--kb-line);padding:6px 10px;text-align:left}.dsh-kb-markdown th{background:var(--kb-code)}.dsh-kb-markdown hr{border:0;border-top:1px solid var(--kb-line);margin:20px 0}.dsh-kb-codeblock{margin:12px 0;border:1px solid var(--kb-line);border-radius:7px;background:var(--kb-code);overflow:hidden}.dsh-kb-codeblock pre{margin:0;border:0;border-radius:0}.dsh-kb-codeblock button{border:1px solid var(--kb-line);background:none;border-radius:5px;padding:2px 7px;font-size:11px}.dsh-kb-codebar{display:flex;justify-content:space-between;align-items:center;padding:5px 10px;border-bottom:1px solid var(--kb-line);color:var(--kb-muted);font-size:11px}.dsh-kb-table-wrap{overflow:auto;margin:14px 0}
@container(max-width:820px){.dsh-kb-workspace{grid-template-columns:minmax(0,1fr)}.dsh-kb-list-pane{border-right:0}.dsh-kb-detail{display:none}.dsh-kb-workspace.is-mobile-detail .dsh-kb-list-pane{display:none}.dsh-kb-workspace.is-mobile-detail .dsh-kb-detail{display:block}.dsh-kb-mobile-back{display:inline-flex}.dsh-kb-top{gap:6px;padding:0 8px}.dsh-kb-brand h1{font-size:13px}.dsh-kb-segment button{padding:3px 5px}.dsh-kb-version{gap:2px}.dsh-kb-toolbar{padding:6px 8px;gap:5px}.dsh-kb-page{padding:20px 18px 40px}.dsh-kb-page-title{font-size:23px}}
@container(max-width:560px){.dsh-kb-brand h1,.dsh-kb-search kbd,.dsh-kb-copy-label{display:none}.dsh-kb-version{font-size:10px}.dsh-kb-top{gap:4px;padding-inline:8px}.dsh-kb-top .dsh-kb-segment button{font-size:11px;padding:4px}.dsh-kb-top .dsh-kb-search{position:relative;left:auto;transform:none;width:auto;min-width:0;padding-inline:8px}.dsh-kb-version span[role=status]{max-width:48px;overflow:hidden;text-overflow:ellipsis}.dsh-kb-toolbar .dsh-kb-segment button{padding:3px 5px}}
.dsh-kb{container-type:inline-size;--kb-paper:var(--kb-bg);--kb-sidebar:color-mix(in srgb,var(--kb-layer) 90%,var(--kb-muted));background:var(--kb-sidebar)}
 .dsh-kb-workspace{gap:18px;padding:0 24px 24px}.dsh-kb-list-pane{background:var(--kb-card);border:1px solid var(--kb-line);border-radius:18px;box-shadow:0 4px 18px color-mix(in srgb,var(--kb-text) 8%,transparent);overflow:hidden}.dsh-kb-list-head{padding-inline:14px}.dsh-kb-pills{flex-wrap:nowrap;gap:3px;overflow-x:auto;scrollbar-width:none;scroll-padding:4px}.dsh-kb-pills::-webkit-scrollbar{display:none}.dsh-kb-pill{white-space:nowrap;flex:none;padding-inline:3px;font-size:10px}.dsh-kb-pills:focus-within{outline:1px solid var(--kb-line);outline-offset:2px}
.dsh-kb-file,.dsh-kb-version,.dsh-kb-count span:last-child,.dsh-kb-line-num,.dsh-kb-citation,.dsh-kb-num,.dsh-kb-search kbd{font-family:ui-monospace,monospace;font-variant-numeric:tabular-nums}
.dsh-kb-result{transition:transform 170ms ease,opacity 170ms ease}.dsh-kb-result[aria-current=true]{background:var(--kb-paper);border-color:transparent;box-shadow:0 2px 7px color-mix(in srgb,var(--kb-text) 12%,transparent)}.dsh-kb-result[aria-current=true]::before{content:'';position:absolute;inset-block:8px;left:0;width:2.5px;border-radius:3px;background:var(--kb-accent)}
 .dsh-kb-detail{border:1px solid color-mix(in srgb,var(--kb-line) 75%,var(--kb-muted));border-radius:20px;box-shadow:0 5px 22px color-mix(in srgb,var(--kb-text) 10%,transparent);overscroll-behavior:contain;padding-bottom:54px}.dsh-kb-list-scroll{overscroll-behavior:contain;padding:10px 12px 74px}.dsh-kb-page{max-width:none;padding-inline:clamp(18px,4cqi,48px)}.dsh-kb-page-title{margin-bottom:7px!important}.dsh-kb-page-meta{margin:8px 0}.dsh-kb-note{margin:0 0 20px!important;padding:0;border:0}
.dsh-kb-version{border:0;border-radius:7px;background:transparent;padding:5px 7px}.dsh-kb-dot{width:6px;height:6px;border-radius:50%;background:var(--kb-muted)}.dsh-kb-dot.is-ready{background:var(--kb-accent)}
.dsh-kb-markdown :is(p,ul,ol,blockquote){max-width:70ch}.dsh-kb-markdown .dsh-kb-table-scroll{width:100%;overflow-x:auto;margin:14px 0}.dsh-kb-markdown table{width:100%;min-width:max-content;max-width:none}.dsh-kb-markdown td,.dsh-kb-markdown th{overflow-wrap:normal}.dsh-kb-codeblock{width:100%}.dsh-kb-markdown code{border:0;font-family:ui-monospace,monospace}.dsh-kb-lines,.dsh-kb-source-head{font-family:ui-monospace,monospace;font-variant-numeric:tabular-nums}.dsh-kb-lines li{scroll-margin-top:66px}
.dsh-kb-anchors{flex-wrap:nowrap;overflow-x:auto;scrollbar-width:thin}.dsh-kb-anchors>*{flex:none;white-space:nowrap}.dsh-kb-sql-keyword{color:var(--kb-accent);font-weight:650}.dsh-kb-sql-comment{color:var(--kb-muted);font-style:italic}.dsh-kb-sql-string{color:color-mix(in srgb,var(--kb-text) 70%,var(--kb-accent));font-weight:550}.dsh-kb-sql-number{text-decoration:underline;text-decoration-color:var(--kb-muted)}
@container(max-width:820px){.dsh-kb-workspace{gap:10px;padding:0 10px 10px}.dsh-kb-detail{border-radius:16px}.dsh-kb-floatbar{bottom:10px}}
@media(prefers-reduced-motion:reduce){.dsh-kb-result{transition:none}}
`;
    function Icon({ name, size = 16 }) {
      const paths = {
        book: 'M4 3h13a2 2 0 0 1 2 2v15H6a3 3 0 0 1 0-6h13M7 3v11M10 7h6M10 10h6',
        search: 'M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14M15 15l5 5', close: 'M6 6l12 12M18 6L6 18',
        copy: 'M9 8h11v13H9zM16 8V3H4v13h5', link: 'M10 13l4-4M8 16H6a4 4 0 0 1 0-8h4M14 8h4a4 4 0 0 1 0 8h-4',
        settings: 'M4 4h16v16H4zM8 4v16M11 8h6M11 12h6M11 16h4', back: 'M14 5l-7 7 7 7M7 12h13', refresh: 'M20 7v6h-6M20 13a8 8 0 1 1-2-7', export: 'M12 3v12M7 10l5 5 5-5M4 20h16', share: 'M18 8a3 3 0 1 0-2.83-4M6 14a3 3 0 1 0 2.83 4M8.5 15.5l7-4M8.5 8.5l7 4',
      };
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.65, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }, h('path', { d: paths[name] || paths.book }));
    }
    function loadView() { try { const saved = JSON.parse(window.sessionStorage.getItem(storageKey)); return { state: states.includes(saved?.state) ? saved.state : 'formal', query: typeof saved?.query === 'string' ? saved.query : '', selected: typeof saved?.selected === 'string' ? saved.selected : '', filter: types.includes(saved?.filter) ? saved.filter : 'all', loaded: Number.isSafeInteger(saved?.loaded) && saved.loaded > 0 ? saved.loaded : 20 }; } catch { return { state: 'formal', query: '', selected: '', filter: 'all', loaded: 20 }; } }
    function resultKey(result) { return JSON.stringify([result.path, result.line]); }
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
    function KnowledgePanel({ ctx, t }) {
      const locale = React.useSyncExternalStore(fn => ctx.locale.subscribe(fn), () => ctx.locale.getSnapshot());
      const saved = useMemo(loadView, []); const root = useRef(null); const detailRef = useRef(null); const searchRef = useRef(null); const resultRefs = useRef(new Map());
      const generation = useRef(0); const activeMore = useRef(false); const preferred = useRef(saved.selected); const restoreLimit = useRef(saved.loaded); const copyTimer = useRef(); const selectionRef = useRef(saved.selected);
      const [draft, setDraft] = useState(saved.query); const [state, setState] = useState(saved.state); const [query, setQuery] = useState(saved.query); const [filter, setFilter] = useState(saved.filter); const [items, setItems] = useState([]); const [total, setTotal] = useState(0); const [counts, setCounts] = useState({}); const [nextOffset, setNextOffset] = useState(null); const [loading, setLoading] = useState(true); const [error, setError] = useState(false); const [selection, setSelection] = useState(saved.selected); const [readResult, setReadResult] = useState(null); const [readAttempt, setReadAttempt] = useState(0); const [listAttempt, setListAttempt] = useState(0); const [expanded, setExpanded] = useState(false); const [mode, setMode] = useState('read'); const [mobileDetail, setMobileDetail] = useState(false); const [version, setVersion] = useState(null); const [versionSource, setVersionSource] = useState(''); const [toast, setToast] = useState(null);
      useEffect(() => { let active = true; request(ctx, 'status', {}).then(value => { if (active) { setVersion(typeof value.version === 'string' ? value.version : ''); setVersionSource(typeof value.source === 'string' ? value.source : ''); } }).catch(() => { if (active) setVersion(''); }); return () => { active = false; }; }, [ctx]);
      useEffect(() => { const timer = setTimeout(() => { const clean = draft.trim(); if (clean !== query) { preferred.current = ''; setFilter('all'); setQuery(clean); setMobileDetail(false); } }, 275); return () => clearTimeout(timer); }, [draft, query]);
      useEffect(() => {
        let active = true; const token = ++generation.current; activeMore.current = false;
        setLoading(true); setError(false); setNextOffset(null); setItems([]); setReadResult(null); setTotal(0); setCounts({});
        const input = { state, query, offset: 0, ...(state === 'formal' ? { type: filter } : {}) };
        request(ctx, 'list', input).then(async value => {
          if (!active || token !== generation.current) return;
          const valid = validResults(value);
          const wanted = preferred.current;
          // Follow the saved selection across pages, without exposing stale results.
          while (wanted && !valid.some(result => resultKey(result) === wanted) && value.nextOffset != null && value.nextOffset < restoreLimit.current) {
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
      }, [ctx, state, query, filter, listAttempt]);
      useEffect(() => { try { window.sessionStorage.setItem(storageKey, JSON.stringify({ state, query, filter, selected: selection, loaded: items.length })); } catch { /* best effort */ } }, [state, query, filter, selection, items.length]);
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
      const documentText = document?.text;
      const markdown = useMemo(() => documentText === undefined ? null : renderMarkdown(h, documentText, query, {
        copyCode: copyText, codeLabel: t('copyCode'), plainLabel: t('plain'),
        kindLabel: kind => t(({ table: 'table', preference: 'rule', env: 'guide', pitfall: 'incident' })[kind]),
        documentTitle: selected?.title,
      }), [documentText, query, copyText, locale, t, selected?.title]);
      useEffect(() => {
        if (mode === 'source' && document) detailRef.current?.querySelector('.dsh-kb-lines .dsh-kb-hit')?.scrollIntoView({ block: 'start' });
      }, [mode, document, expanded]);
      function select(next, open = true) { if (next !== selectionRef.current) { selectionRef.current = next; preferred.current = next; setSelection(next); setReadResult(null); setReadAttempt(n => n + 1); } if (open) setMobileDetail(true); }
      function backToList() { const previous = selectionRef.current; setMobileDetail(false); window.requestAnimationFrame(() => resultRefs.current.get(previous)?.focus()); }
      function close() { backToList(); select('', false); }
      useEffect(() => { if (mobileDetail && selected && root.current?.clientWidth <= 820) detailRef.current?.querySelector('.dsh-kb-mobile-back')?.focus(); }, [mobileDetail, selectedPath, selectedLine]);
      function submit(value) { const clean = value.trim(); setDraft(clean); if (clean !== query) { preferred.current = ''; setQuery(clean); setFilter('all'); setMobileDetail(false); } }
      function switchState(next) { if (next === state) return; setState(next); setDraft(''); setQuery(''); setFilter('all'); preferred.current = ''; setMobileDetail(false); setReadAttempt(n => n + 1); }
      function filterBy(next) { if (next !== filter) { preferred.current = ''; setFilter(next); setMobileDetail(false); } }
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
          if (!root.current?.getClientRects().length || event.defaultPrevented || event.isComposing || (editable && !root.current.contains(editable))) return;
          if (event.target !== window.document?.body && event.target !== window.document?.documentElement && !root.current.contains(event.target)) return;
          if (((event.ctrlKey || event.metaKey) && key === 'k') || (!editable && !event.ctrlKey && !event.metaKey && key === '/')) { event.preventDefault(); setMobileDetail(false); searchRef.current?.focus(); return; }
          if (key === 'escape' && (editable === searchRef.current || !editable)) {
             if (draft || query) { event.preventDefault(); submit(''); return; }
             if (selected) { event.preventDefault(); close(); return; }
           }
           if (editable || event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) return;
          if (key === 'm' && selected) { event.preventDefault(); setMode(old => old === 'read' ? 'source' : 'read'); return; }
          if (key === 'arrowup' || key === 'arrowdown') { if (!items.length || detailRef.current?.contains(event.target)) return; event.preventDefault(); const index = items.findIndex(item => resultKey(item) === selection); const next = items[Math.min(items.length-1, Math.max(0, index + (key === 'arrowdown' ? 1 : -1)))]; const id = resultKey(next); select(id, mobileDetail); const node = resultRefs.current.get(id); node?.scrollIntoView({ block: 'nearest' }); if (event.target?.closest?.('.dsh-kb-result')) node?.focus({ preventScroll: true }); }
        }
        window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey);
      }, [items, selection, selected, mobileDetail, draft, query]);
      const button = (label, icon, onClick, props = {}) => h('button', { type: 'button', title: label, 'aria-label': label, className: 'dsh-kb-icon', onClick, ...props }, h(Icon, { name: icon }));
      const segmented = (label, values, active, action) => h('div', { className: 'dsh-kb-segment', role: 'group', 'aria-label': label }, values.map(([value, caption]) => h('button', { type: 'button', key: value, 'aria-pressed': active === value, onClick: () => action(value) }, caption)));
      const goAnchor = id => { const target = [...(detailRef.current?.querySelectorAll('[id]') || [])].find(node => node.id === id); target?.scrollIntoView({ block: 'start', behavior: 'smooth' }); };
      return h('section', { className: 'dsh-kb', ref: root, 'aria-label': t('title') },
        h('style', null, styles),
        h('header', { className: 'dsh-kb-top' },
          h('div', { className: 'dsh-kb-brand', title: t('title') }, h(Icon, { name: 'book', size: 20 }), h('h1', null, t('title'))),
          segmented(t('status'), states.map(s => [s,t(s)]), state, switchState),
          h('form', { className: 'dsh-kb-search', role: 'search', onSubmit: event => { event.preventDefault(); submit(draft); } }, h(Icon, { name: 'search' }), h('input', { ref: searchRef, type: 'text', maxLength: 300, placeholder: t('placeholder'), 'aria-label': t('search'), value: draft, onChange: event => setDraft(event.target.value) }), draft ? button(t('clear'), 'close', () => submit('')) : h('kbd', { title: t('shortcuts') }, '/ · Ctrl/Cmd+K')),
           h('button', { type: 'button', className: 'dsh-kb-version', onClick: () => ctx.layout.selectPanel('plugins'),
             title: versionSource ? `${t('localSource')}: ${versionSource}` : t('manage'), 'aria-label': t('manage') },
             h('span', { className: `dsh-kb-dot${version ? ' is-ready' : ''}`, 'aria-hidden': true }),
              h('span', { role: 'status' }, version === null ? t('versionLoading') : version ? `v${version}` : t('versionUnknown'))),
            h('div', { className: 'dsh-kb-top-actions' },
              button(t('export'), 'export', () => document && copyText(`${document.text}\n\n${citation}`), { disabled: !document }),
              button(t('share'), 'share', () => citation && copyText(citation), { disabled: !citation }),
              button(t('close'), 'close', close))),
        h('div', { className: `dsh-kb-workspace${mobileDetail && selected ? ' is-mobile-detail' : ''}` },
          h('section', { className: 'dsh-kb-list-pane', 'aria-label': t('results') },
            h('div', { className: 'dsh-kb-list-head' },
              state === 'formal' && h('div', { className: 'dsh-kb-pills', role: 'group', 'aria-label': t('filters') }, ['all', ...types].map(type => h('button', { key: type, type: 'button', className: 'dsh-kb-pill', 'aria-pressed': filter === type, onClick: () => filterBy(type) }, t(type), ' ', h('span', { className: 'dsh-kb-num' }, type === 'all' && types.every(key => Number.isInteger(counts[key])) ? types.reduce((sum, key) => sum + counts[key], 0) : Number.isInteger(counts[type]) ? counts[type] : '–')))),
              h('div', { className: 'dsh-kb-count' }, h('span', { title: query || t('browse') }, query ? `“${query}”` : t('browse')), h('span', null, `${items.length} / ${total}`))),
            h('div', { className: 'dsh-kb-list-scroll' },
              items.length > 0 && h('ul', { className: 'dsh-kb-items' }, items.map(result => {
                const id = resultKey(result); const filename = result.path.split(/[\\/]/).pop();
                return h('li', { key: id }, h('button', { type: 'button', className: 'dsh-kb-result', ref: node => { if (node) resultRefs.current.set(id, node); else resultRefs.current.delete(id); }, 'aria-current': selection === id ? 'true' : undefined, onClick: () => select(id) }, h('div', { className: 'dsh-kb-result-title' }, highlightMatches(result.title || filename, query)), result.snippet && h('div', { className: 'dsh-kb-result-snippet' }, highlightMatches(result.snippet.replace(/\s+/g, ' '), query)), h('div', { className: 'dsh-kb-result-meta' }, state === 'formal' && types.includes(result.type) && h('span', { className: 'dsh-kb-badge' }, t(result.type)), h('span', { title: sourceLabel(result.path, result.line, result.endLine), className: 'dsh-kb-file' }, sourceLabel(filename, result.line, result.endLine)))));
              })),
              loading && h('div', { className: 'dsh-kb-progress', role: 'status' }, t('loading')),
              error && h('div', { className: 'dsh-kb-empty', role: 'alert' }, h('p', { className: 'dsh-kb-error' }, t('searchError')), h('button', { className: 'dsh-kb-button', type: 'button', onClick: refreshList }, t('refreshList'))),
              !loading && !error && !items.length && h('div', { className: 'dsh-kb-empty', role: 'status' }, t(filter === 'all' ? 'empty' : 'filteredEmpty')),
              !loading && !error && items.length > 0 && h('div', { className: 'dsh-kb-footer' }, nextOffset != null ? h('button', { type: 'button', className: 'dsh-kb-button', onClick: loadMore }, t('loadMore')) : t('noMore')))),
           h('article', { ref: detailRef, tabIndex: 0, className: 'dsh-kb-detail', 'aria-label': t('detail') }, selected ? h(React.Fragment, null,
            h('header', { className: 'dsh-kb-toolbar' }, h('button', { type: 'button', className: 'dsh-kb-icon dsh-kb-mobile-back', onClick: backToList }, h(Icon, { name: 'back' }), t('back')),
              h('button', { type: 'button', disabled: !document, className: 'dsh-kb-citation', title: `${t('copyCitation')}: ${citation}`, 'aria-label': `${t('copyCitation')}: ${citation}`, onClick: () => copyText(citation) }, h(Icon, { name: 'link' }), h('span', null, citation)),
              segmented(t('detail'), [['read', t('reading')], ['source', t('original')]], mode, setMode),
              h('button', { type: 'button', disabled: !document, className: 'dsh-kb-button', title: t('copy'), 'aria-label': t('copy'), onClick: () => copyText(`${document.text}\n\n${citation}`) }, h(Icon, { name: 'copy', size: 14 }), h('span', { className: 'dsh-kb-copy-label' }, t('copy'))), button(t('close'), 'close', close)),
            h('div', { className: 'dsh-kb-page' }, h('h2', { className: 'dsh-kb-page-title' }, selected.title || selected.path), h('div', { className: 'dsh-kb-page-meta' }, h('span', { className: 'dsh-kb-badge' }, t(state))), h('p', { className: 'dsh-kb-note' }, t('verifyHint')),
               !currentRead && h('div', { className: 'dsh-kb-progress', role: 'status' }, t('readLoading')),
              currentRead?.error && h('div', { role: 'alert' }, h('p', { className: 'dsh-kb-error' }, t(currentRead.stale ? 'stale' : 'readError')), h('button', { type: 'button', className: 'dsh-kb-button', onClick: () => setReadAttempt(n => n + 1) }, t('retry')), currentRead.stale && h('button', { type: 'button', className: 'dsh-kb-button', onClick: refreshList }, t('refreshList'))),
               document && (mode === 'read' ? h(React.Fragment, null, markdown.sections.length >= 3 && h('nav', { className: 'dsh-kb-anchors', 'aria-label': t('sections') }, h('span', { className: 'dsh-kb-muted' }, t('sections')), markdown.sections.map(section => h('button', { type: 'button', key: section.id, onClick: () => goAnchor(section.id) }, section.label))), h('div', { className: 'dsh-kb-markdown' }, markdown.nodes)) : h(React.Fragment, null,
                h('div', { className: 'dsh-kb-source-head' }, h('span', null, t(endLine === selected.line ? 'line' : 'lineRange').replace('%s', endLine === selected.line ? selected.line : `${selected.line}–${endLine}`)), collapsedSource.length < renderedSource.length && h('button', { type: 'button', className: 'dsh-kb-button', 'aria-expanded': expanded, onClick: () => setExpanded(open => !open) }, t(expanded ? 'collapse' : 'expand'))),
                h('ol', { className: 'dsh-kb-lines', start: displayLines[0]?.line }, displayLines.map(row => h('li', { key: row.line, className: row.line >= selected.line && row.line <= endLine ? 'dsh-kb-hit' : undefined }, h('span', { className: 'dsh-kb-line-num', 'aria-hidden': true }, row.line), h('code', null, highlightMatches(row.text, query))))))))) : h('div', { className: 'dsh-kb-empty' }, t('choose')))),
         h('div', { className: 'dsh-kb-floatbar' }, selected ? h('span', { className: 'dsh-kb-floatbar-title' }, selected.title || selected.path) : t('browse'), selected && h('span', { className: 'dsh-kb-floatbar-meta' }, citation || t('readLoading')), selected && button(t('copyCitation'), 'link', () => copyText(citation))),
         toast && h('div', { className: `dsh-kb-toast${toast === 'copyError' ? ' is-error' : ''}`, role: 'status' }, t(toast)));
    }
    function PanelIcon({ size = 18 }) { return h(Icon, { name: 'book', size }); }
    return { inject: ['slots', 'remote', 'layout', 'locale'], async apply(ctx) { await ctx.remote.$mount({ package: '@local/dsh-knowledge-base', descriptors: [descriptor] }); const namespace = 'dsh-knowledge-base'; ctx.effect(() => ctx.locale.register(namespace, { 'zh-CN': Object.fromEntries(Object.entries(messages).map(([key, pair]) => [key, pair[0]])), en: Object.fromEntries(Object.entries(messages).map(([key, pair]) => [key, pair[1]])) })); const t = key => messages[key]?.[/^zh(?:-|$)/i.test(ctx.locale.getSnapshot().active) ? 0 : 1] ?? key; ctx.inject(['remote.knowledgeBase'], scoped => { scoped.slots.inject('main', () => scoped.slots.register({ name: 'main', key: panelId }, () => h(KnowledgePanel, { ctx: scoped, t }))); scoped.slots.inject('sidebar.panellist', () => scoped.slots.register({ name: 'sidebar.panellist', id: panelId, order: 32, label: () => t('nav') }, PanelIcon)); }); } };
  },
});
