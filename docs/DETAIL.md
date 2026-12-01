# 辩证检验（Dialectic Audit）

当前版本：M2（pre-step 静默注入、纯数学颠倒判定、记忆更新或回退）。

## 总体结构

插件不是模型可调用的工具。它在 `agent/pre-step` 钩子中运行：

```text
用户提问
  -> agent/pre-step 截获
  -> 纯数学计算 Q/M/P 27 项
  -> 颠倒判定 + 核心字段变化判定
  -> needPopup=true（首次建表或大变动）时等待人工确认；否则直接落库
  -> 插入一条隐藏的 dialectic-audit notice 上下文，内含全量 table27
  -> 模型开始思考/回答
```

没有系统提示词，没有 `ctx.tools.register`，模型工具列表里不存在本插件。模型不能调用工具改表，也不能在回答里直接改 27 项；表只能由插件计算、由人工确认。

## 27 项

| 表 | 9 项内容 |
|---|---|
| Q（检验） | check/answer/derive × X/E/M 的当前概念与角色 |
| M（记忆） | 真主题、声称主题、关系、模式、证据、状态、stable_key、scope、version |
| P（呈现） | 结构、语气、引用、主题复位、术语、例子、结论、过渡、证明 |

27 项是结构记录，不是对话摘要/事实/相似向量。注入时使用全量值，不压缩、不截断。

## 核心计算链路

`buildMatrix27` 一次性完成：

1. 由 `detectInversion` 计算结构性主谓颠倒；
2. 比较 M 表 `true_topic / claimed_topic / relation` 与上一版；
3. 直接输出唯一决断：`needPopup: boolean` 与 `reason: string`。

颠倒判定不再使用 P/Q 字符串截断或 0.1 阈值，也不使用动词触发词表。输入是：

- SRL 的 A0（施事）/A1（受事）span；
- dependency 的 `nsubj/obj/attr/...`；
- 没有 SRL 时的结构回退：表内 `check.X` 是否位于 `check.E` 之前、真主题落在 `middle/predicate/background` 的哪一层；
- 主题中心性差距。

判定条件：

```text
subjectShare >= 0.60
relationConfidence >= 0.70
```

两个阈值可在设置里改（`inversion.subjectShareMin / relationConfidenceMin`），默认值不是散落在代码里的魔法数。

`needPopup` 的规则：

```text
首次建表（没有上一版核心字段）
或
isInversionDetected && 三个核心字段相对上一版发生变化
```

首次 0→27 写入也弹窗；后续无颠倒或核心字段没变时静默落库。

## 确认与回退

- 触发后写 pending，client 的 `shell.overlay` watcher 轮询 `/state`，弹出浏览器原生 `window.confirm`；
- 确认：写入 matrix、M record、历史快照；
- 取消：有上一张表则恢复；首次建表则删除表并写回空 matrix；
- pre-step 等待 pending 最多 30 秒；超时按取消处理，不阻塞模型；
- 历史按会话条目保存 `sessionId + question + version`；
- table27 不再拼进用户消息正文，而是插入一条 `source.kind='dialectic-audit'`、`form='notice'` 的上下文消息；UI 默认只显示一行摘要，展开才看到表。

## 记忆更新或回退

一个复选下拉面板，合并会话、表记录、文件：

- 会话：live session + `sessionQuery.listSessions()` 的持久化会话（10 秒缓存）；显示 id、标题或最后一条非 meta 用户问题；
- 表记录：历史表快照；
- 文件：已上传语料版本；
- 「更新」：把所选会话问题拼成一次计算，所选文件作为这次计算的 KB；一次写表；
- 「回退」：所选表记录/会话恢复到对应 27 项，所选文件恢复对应 KB；
- 「一键初始化」：清空表、记忆、历史、pending，保留已上传文件；
- 操作完成后，按钮旁显示最近一次操作的时间。

自动更新模块和 scheduler 已删除。

## UI

Settings → Plugins → **辩证检验**：

- 插件开关；
- 记忆更新或回退：复选下拉面板、上传文本语料、更新、回退、一键初始化、最近操作时间。

UI 不展示 Q/M/P 三表 27 项，也不显示状态卡和说明文字。

UI 的 `/api/dialectic-audit/*` 路由通过 `ctx.inject(['webServer'])` 等待 webServer 挂载，避免插件先于 webServer 加载时出现 404（client 把 404 文本 `not found` 当 JSON 解析，就是 `Unexpected token 'o'`）。

pre-step 会跳过明显的 UI/技术消息（Settings、Plugins、JSON、API 报错、插件/ui/功能/改等），不会把一条报错或 UI 需求当成哲学问题建表。

## SRL 层

不引入 embedding/BGE-M3。词法层算余弦，3 个候选交给合并的 SRL：

- 中文 N-LTP `LTP/small`；
- 德/英 Stanza `tokenize,pos,lemma,depparse`；
- 服务：`semantic/srl_server.py`，默认 `http://127.0.0.1:8002`；
- 设置：`.dsh-dialectic/settings.json` 的 `"srl": "nltp-stanza"`；
- N-LTP 返回 A0/A1 span 和 dependency；`analyzeTopicRole` 优先用 A1 选择真主题，`detectInversion` 用 A0/A1 + dependency 计算主位占比；
- SRL 不可用时回退到结构/中心性判定，不调用 LLM；
- provider 仍可替换，工作流固定。

启动：

```powershell
dsh-dialectic\.venv\Scripts\python.exe semantic\srl_server.py
```

模型缓存在 `.dsh-dialectic/hf-cache` 和 `.dsh-dialectic/stanza-cache`。当前 `.venv` 为兼容 N-LTP 固定了 `transformers==4.36.2`、`huggingface_hub==0.19.4`、`tokenizers==0.15.2`；`sentence-transformers` 会报依赖冲突，但本插件不使用它。

## Token

`table27` 以 27 行结构数据追加到用户消息，输入 token 增加量由 `ctx.tokenMeter.estimateMessage` 记录到 `telemetry.jsonl`。这是一次性输入增量，不增加输出 token；插件本身不调用模型，不消耗模型 token。

## 限制

- true_topic 是词法中心性 + 表结构启发式；这是期望的“表影响回答”效果；
- P 表是结构策略，不是文风生成器，不加单独硬校验；
- 结构回退的 subjectShare 依赖表内 `check.E` 作为谓词锚点；
- N-LTP 的 A2 + dependency SBV 会按主语处理；Stanza 没有 SRL frame 时只依赖 dependency；
- pre-step 注入会改变模型看到的用户消息，历史里也能看到追加的 table27 文本。
