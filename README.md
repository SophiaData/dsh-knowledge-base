# DSH 数仓知识库

「我的收藏」和「最近阅读」由本机知识库服务 `kb-server` 统一保存在 `<知识库根>/runtime/user-state.json`，同一知识库的 DSH 插件、MCP 等客户端共享记录（默认 `http://127.0.0.1:17890`，可用插件配置 `kbServerUrl` 或环境变量 `KB_SERVER_URL` 覆盖）。每个状态最多收藏 500 条，保留最近 50 条。只存章节标识与版本摘要，不保存正文。章节改名、文件移动或同名标题顺序变化可能使引用失效或需要复核；`kb-server` 不可用时收藏/最近阅读显示存储不可用。

「业务域图谱」只索引正式知识，按域代码、表名和中文主题域提及定位原文章节。图中每条关系取该章节首个命中行，点击查看原文。未限定项目的名称单独计算；表名引用不是线上表清单或生产血缘。

回归：知识库 Node：`node --test --test-concurrency=1 scripts/memory.test.mjs`；视图 DDL：`node --test --test-concurrency=1 scripts/test_lineage_collect.mjs`。设置 `KB_TEST_ROOT` 为本机知识库根路径后增加订单与营销全页证据测试。

从 DSH 左侧打开「知识库」，浏览或检索规范、表口径和排障记录。选择结果后可以阅读完整章节，并复制原文和文件出处。插件从本机数仓知识库读取内容，默认使用 `E:/agent-memory`。

待审核和归档分别读取收件箱中的 `new` 与 `merged`/`rejected` 草案状态；它们与正式知识隔离。插件不提交、合并、拒绝或编辑草案，正式知识仍通过现有知识治理流程更新。

顶栏搜索随输入更新，按 `Enter` 立即检索；`/` 或 `Ctrl/Cmd+K` 聚焦搜索框。离开输入框后用 `↑` / `↓` 切换条目、`M` 切换阅读与源码，`Esc` 退出搜索或关闭详情。阅读视图展示完整章节，可单独复制代码，也可从工具条复制原文及出处。窄面板一次显示列表或详情；点「返回列表」继续浏览。

在 DSH 的插件管理页添加本地插件目录可安装此开发版本。发布版本的升级由 DSH 插件管理执行。发布包内置共享核心 `core/kb-core.mjs` 等文件（用 `node scripts/sync-core.mjs` 从 agent-memory 同步，`--check` 可校验一致性）；本地开发优先加载同级 `agent-memory/scripts/kb-core.mjs`，发布/安装环境回退到包内 `core/` 副本。

「表结构血缘」读取 `metadata-graph.json` 扫描快照：表与字段来自 DataWorks 目录、`get_table_ddl` 和 Hologres 系统目录；表依赖与字段来源由生产节点 SQL 解析推导（含临时表、UNION、别名展开、LATERAL VIEW 和半连接），不等同于平台原生血缘。

当前本机候选快照覆盖 3,166 个已取得结构的对象和 93,488 个字段：营销域 1,043 张表、29,688 个字段；订单域 1,202 张表、43,149 个字段；另有 921 个直接关联对象。1,153 个生产 SQL/脚本节点已读取；`metadata-graph.json.stats.failedReads` 为 151，`metadata-graph.json.stats.nodesWithParseErrors` 为 0，`metadata-graph.json.stats.scriptControlFragments` 为 47；其中 47 个不含数据语句的 ODPS Script 控制片段（FUNCTION/IF/END/ELSEIF/ELSIF/ELSE/BEGIN/EXCEPTION/WHILE/FOR/DECLARE/SET/DO/THEN/LOOP/RETURN）记为 `script-control` 并跳过，未推导其控制流。快照包含 3,939 条非自映射表依赖和 62,225 条非自映射字段血缘。旧仓仍有 151 个候选或直接引用没有可读 DDL，另有 242 个引用/候选未完全核实；36 个视图的 2,392 个列只有列名，类型保持“未提供”，没有猜填。

刷新工具在 `scripts/lineage-collect.mjs`，解析器在 `scripts/lineage_build.py`。视图 DDL 按已回归的 `CREATE [OR REPLACE] [EXTERNAL] VIEW [IF NOT EXISTS] ... (标识符列清单) [COMMENT '文本'] AS <非空查询>` 形式提取列；反引号列名可含逗号或括号，加倍反引号转义暂不支持并记录为缺口。视图缺少列清单、列清单含表达式、AS 后无查询体，以及无法可靠解析的列定义，都会记为失败缺口并继续处理后续对象，不从 SELECT 表达式猜列。在 DSH 的 `run_code` 中导入采集器并传入当前 `tools`，按同一日期重复调用 `refresh(tools, { dir, date, previous })` 即可续跑；每批写入 `run-*.b64` 断点，完成前只生成候选和覆盖报告，不覆盖在用快照。随后运行 `python scripts/lineage_build.py <采集目录>`，确认 `coverage.json` 后再由人员明确替换 `metadata-graph.json`。对旧仓或副本表的 DDL 读取，刷新时先尝试 `mc_admin.table_schema`，失败再回退 `get_table_ddl`；视图和两种入口都无法确认的对象继续记为失败缺口。当前在用图谱保留 `failedReads=151`；隔离只读刷新新发现 157 个未能取得结构的对象，其中 132 个由 `mc_admin.table_schema` 明确返回对象不存在，25 个返回权限错误，没有其他错误。新分类写入 `backups/fallback-refresh-20261231/failure-diagnostics.json`；未重采生产前不改写在用图谱统计。工具只读取 DataWorks/Hologres 元数据和生产脚本，不发布节点、不改生产数据，也不把生产 SQL 原文写入插件。
