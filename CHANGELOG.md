# 改动记录

版本号以 `package.json` 为准。本文件记录 **0.6.0 之后**的改动。

## 0.7.0 · 2026-12-03

把 0.6.0 的「辩证法检验」（`@local/dialectic-audit`）重写为「Transformer in Transformer」。
插件不再是拿一张表去检验回答，而是在提问进入模型之前，用纯数学算出 27 项结构表，
必要时请人裁决，再把表接在提问末尾。

### 发行与元数据

- 包名 `@local/dialectic-audit` → `transformer-in-transformer`；版本 0.6.0 → 0.7.0。
- 描述、关键词（dsh-plugin / deepseek-harness / dialectic / hegel / attention / transformer / memory）、MIT 许可、仓库地址、Node ≥ 22。
- 新增 `exports`：`.`、`./client`、`./locale/*.json`、`./icon`；`dsh.client` 声明 web 平台与客户端依赖包。
- `index.js` 只导出 `apply`、`name`、`inject = []`：不注册工具，不注册提示词段。
- 目录重排为 `src/core`、`src/host`、`src/semantic`、`src/store` 四层。

### 计算内核

- 新增 `core/gate.js`：先判断是不是真问题——去掉指令、代码、路径、链接、旧表与元提问。
- 新增 `core/clause.js`、`core/terms.js`、`core/labels.js`：分句、概念归一、27 项标签。
- 新增 `core/space.js`：TF-IDF 行向量、一阶/二阶余弦、中心性；语料只修正相似度，不成为节点。
- 新增 `core/topic.js`：真主题 = λ·中心性 + (1−λ)·论元图平稳分布，λ = n/(n+6)；
  关系分为 identity / attribute-of / predicate-of / bearer-of / coordinate / associated 并给出置信。
- 新增句法层 `core/syntax.js`、`syntax-zh.js`、`syntax-latin.js`、`syntax-builtin.js`、`syntax-provider.js`：
  N-LTP（中）、Stanza（英/德）与内置封闭词类三条来源归一为同一种从句记录；
  引擎 4 秒超时，失败后该语言休息 60 秒，改由内置句法接手。
- 新增 `core/memory.js`：按（真主题, 声称主题, 关系）形成稳定键，已裁决的一组不再询问。
- `core/table.js`、`core/pipeline.js`、`core/lexicon.js`、`core/text.js` 重写：
  27 项全部由计算值加权重，P = ρ·Attn(Q,M,M) + (1−ρ)·Q。

### 裁决与注入

- 新增 `host/confirm.js`：裁决走宿主提问通道（不是浏览器弹窗），两项——采纳修正 / 保持原样；
  跳过、关闭与「没有通道」分别处理。
- 弹出条件收敛为两种：首次建表；检出颠倒且核心字段（真主题 / 声称主题 / 关系）改变。
  颠倒判定：声称 ≠ 真、关系为 attribute-of、主位占比 ≥ 0.60、置信 ≥ 0.70，且主语短语没有点明承载者。
- 注入改为 `<table27 v="n">` 的 27 行，整张接在本轮输入末尾；聊天里只显示一行。
- `host/pre-step.js` 重写为最外层监听器，表在其余上下文之后闭合并追加。

### 存储与回退

- `store/store.js` 重写为只追加日志：turn、ruling、log 分离，表由日志折叠得到。
- 回退按会话 / 文件 / 版本恢复 27 项与记忆，逐位一致；回退后再提问的计算结果与从未发生一致。
- 启动时把 0.6 的数据移到 `legacy-0.6`，已上传文本保留；文本按内容去重存储。
- 会话被彻底删除后自动回退其记忆：`session/disposed` 后延时复查两条独立探针，
  仅卸载（未删除）不会清空记忆；没有可读索引时宁可不猜。
- 初始化只清空表、记忆与历史。

### 面板、路由与文件读取

- 新增 `host/routes.js`：`/api/transformer-in-transformer/*`；路由跟随 `connection` 服务挂载与卸载，
  未挂载时内核照常运行。
- 新增 `host/sessions.js`：下拉只列当前/历史会话，默认勾选最近的对话。
- 新增 `host/extract.js`：本机解析 `.txt` / `.md`（UTF-8、UTF-16、GB18030）、
  `.docx`（直接解包 `word/document.xml`）、`.doc`（本机 Word COM）；
  文件与文本都不保存，大小上限 32 MB。不支持 PDF。
- `client.js` 重写：设置页与插件详情页共用同一份面板；只用宿主主题变量，不写死颜色；
  请求先试源站根路径，失败再退到挂载路径。

### 本地 SRL 服务

- 新增 `host/srl-service.js`：首次开启时自动找 Python、建 `~/.dsh-dialectic/venv`、
  装 `semantic/requirements.txt`、起 N-LTP/Stanza（8002）；已在运行则复用，
  关闭时只停由插件启动的那个。
- `semantic/srl_server.py` 重写；新增 `semantic/start.sh`、`start.ps1`、`extract-doc.ps1`、`requirements.txt`。

### 文档与测试

- 新增 `docs/DESIGN.md`；README、`docs/DETAIL.md`、`semantic/README.md` 按新内核重写。
- 测试补齐为 11 个 `test/*.test.js`，共 161 项，全部通过；`test/self-check.js` 校验规则 manifest。

### 检查后的收尾改动（同日）

- 文档：`semantic/README.md` 去掉 PDF 支持的说法（PDF.js、`PDF_NO_TEXT`、非 Windows 支持 PDF），
  改为 `.txt` / `.md` / `.docx` / `.doc`，并写明上传 `.pdf` 会按不支持的格式拒绝（`UNSUPPORTED_FILE`）。
- 版本：`VERSIONS.md` 表格统一到 0.7.0；未落在本仓库代码里的 0.7.1 / 0.7.2 两行移除。
- 清理：删除 13 个 0.6 遗留模块（`core/cosine`、`inversion`、`matrix`、`meta`、`retrieval`、`segment`、
  `topic-role`，`host/commit`、`pending`、`table-service`、`ui-routes`，`semantic/http-providers`、`lexical`），
  以及只服务于它们的 10 个手动脚本（`test/confirmation.js`、`inversion.js`、`matrix27.js`、`meta-gate.js`、
  `pre-step.js`、`repro-kb.js`、`settings-providers.js`、`ui-routes.js`、`srl-mock.js`、`table-questions.js`）；
  发布包里不再包含死代码。
- 修掉 `src/host/extract.js` 重复的注释行。

### SRL 启动修复（同日）

Windows 上开启「本地 SRL 句法服务」必然失败：`semantic/start.ps1` 用
`$ErrorActionPreference = 'Stop'` 又对 pip 用 `2>&1`，pip 的第一条 stderr
警告（`ltp` 的 Requires-Python 元数据不合法）被 PowerShell 当成终止错误，
脚本在下载中途退出 1。

- `start.ps1`：不再让 stderr 中止引导，失败判定改用 `$LASTEXITCODE`；
  所有失败以 `@@p 0 failed <原因>` 加一行说明和退出码结束，不再抛异常。
- `start.ps1` / `start.sh`：设置 `PYTHONIOENCODING=utf-8` 与控制台 UTF-8，
  `srl.log` 不再是 GBK 乱码；记录选中的 Python 版本。
- `start.sh`：`set -e` 对管道无效，pip 失败后仍会写 `.requirements-ready`；
  改为把 pip 退出码写入文件再判断，只有成功才写就绪标记。
- 新增 `src/host/srl-log.js`：日志按 UTF-8 读取、必要时回退 GBK；
  取最后一条进度标记；尾部过滤 `@@p` 噪声。
- `srl-service`：每次启动轮转日志（`srl.log.1`）；失败时 `detail` 只放有效尾部，
  状态新增 `reason` / `exitCode` / `logPath`；安装阶段等待上限放宽到 45 分钟。
- 面板失败对话框显示退出码与日志路径，网络失败仍给单独提示。
- 测试：新增 `test/srl-log.test.js`；`test/srl-service.test.js` 校验新状态字段。
