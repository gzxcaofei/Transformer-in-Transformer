# Transformer in Transformer

**辩证检验（Dialectic Audit）** · 把「必须在每个环节那里逗留」写成可执行的上下文结构。

> 意识的发展不过是精神的活动和对自己的回忆。
> —— 黑格尔《精神现象学》

一个 DSH（DeepSeek Harness）插件：在模型作答之前的 `agent/pre-step` 环节，用纯数学计算出一张 27 项的结构表（Q 检验 / M 记忆 / P 呈现），判定主谓颠倒，必要时请求人工确认，然后把整张表作为隐藏的上下文通知注入——模型不必被要求「辩证地思考」，它被放进一个辩证地组织过的上下文里。

- 不是工具：不在模型工具列表中注册任何 tool
- 不是提示词：没有系统提示词，表由计算产出、由人确认
- 不调用 LLM：词法余弦 + 句法角色（SRL），全程本地纯数学

---

## 为什么叫 Transformer in Transformer

两层意思，一层是辩证法的，一层是注意力机制的。

**辩证的**：否定之否定。第一次变换（正题→反题）并没有结束，它还要被第二次变换（反题→合题）所变换；每一次「变形」都被下一次变形所规定。表在每一轮对话里被重算、被比较、被确认或回退——变换套着变换。

**工程的**：注意力是嵌套的。外层是会话的记忆（M 表跨轮累积），内层是这个会话里 27 格结构自身的注意力（Q 在 M 上取用，结果投影为 P）。内层的输出成为外层上下文的偏置——一个 Transformer 在另一个 Transformer 里面。

---

## 辩证法的四个环节，落成了四段代码

| 黑格尔的环节 | 插件里的实现 |
| --- | --- |
| **在每个环节那里逗留** | 27 项全量表，不压缩、不摘要、不截断；pre-step 静默注入 |
| **颠倒（Verkehrung）** | 真主题与声称主题错位时判定 inversion：主位占比 ≥ 0.60 且关系置信 ≥ 0.70 |
| **否定与扬弃** | 首次建表或核心字段大变动 → 人工确认；否则静默落库；确认/取消都可回退 |
| **相互承认** | 模型不能改表；表只由计算产生、由人确认——双方的确定性互相被承认，才成为真理 |

「颠倒」不是修辞。它是可判定的：SRL 给出的 A0（施事）/A1（受事）与依存句法的 `nsubj/obj/attr` 决定「谁在说谁」；当被谈论的主题实际占据了谓词位置，主位与述位就互换了。没有 SRL 时，退回结构回退——表内 `check.X` 是否先于 `check.E`、真主题落在 `middle/predicate/background` 的哪一层、主题中心性差距。

---

## 注意力机制：Q / M / P

27 项 = 3 × 9。三张表对应注意力里的三个角色：

| 表 | 9 项 | 注意力中的对应 |
| --- | --- | --- |
| **Q（检验）** | check / answer / derive × X / E / M 的概念与角色 | query：这一轮到底在问什么 |
| **M（记忆）** | 真主题、声称主题、关系、模式、证据、状态、`stable_key`、`scope`、`version` | key-value memory：跨轮保持的结构 |
| **P（呈现）** | 结构、语气、引用、主题复位、术语、例子、结论、过渡、证明 | output：以什么形式说出去 |

三层选择-绑定：

1. **结构注意力**——27 格内部的 select-and-bind；内层 block。
2. **会话注意力**——M 表跨轮检索，记忆更新与回退；外层 block。
3. **角色注意力**——SRL 的 A0/A1 与依存角色，决定主谓是否颠倒；这是判定层。

注入方式是**注意力偏置**，不是用户消息正文：表以 `source.kind = 'dialectic-audit'`、`form = 'notice'` 的隐藏上下文消息进入，UI 默认只显示一行摘要，展开才看到全表。

---

## 运行链路

```text
用户提问
  -> agent/pre-step 截获
  -> 纯数学计算 Q/M/P 27 项
  -> 颠倒判定 + 核心字段变化判定
  -> needPopup = true（首次建表 / 大变动）? 人工确认 : 静默落库
  -> 插入一条隐藏的 dialectic-audit notice（内含全量 table27）
  -> 模型开始思考 / 回答
```

判定的阈值不是散落在代码里的魔法数，而是设置项：

```text
inversion.subjectShareMin      = 0.60
inversion.relationConfidenceMin = 0.70
```

`needPopup` 的规则只有一条：**首次建表**，或**检出颠倒且三个核心字段相对上一版发生变化**。其余情况静默落库。

---

## 安装

一条命令装进 profile，不需要克隆仓库：

```bash
dsh plugin --profile web add github:gzxcaofei/Transformer-in-Transformer
```

> 仓库已带 `dsh-plugin` topic、根目录 `package.json`，并按 DeepSeek Harness Plugin 规范导出 `apply(ctx)`。
> DSH 内置「插件中心」只展示已发布到 npm 的包（`dsh plugin --profile web add <包名>`）；本仓库当前走上面的 `github:` 源码安装，发布 npm 后命令会换成包名。

开发时可以手动以 `link:` 方式挂载本目录：

```json
{
  "dependencies": { "@local/dialectic-audit": "link:C:/path/to/dsh-dialectic" },
  "dsh": { "profile": { "bundles": ["@local/dialectic-audit"] } }
}
```

然后启动 SRL 服务（中文 N-LTP，德/英 Stanza；不引入 embedding）：

```powershell
dsh-dialectic\.venv\Scripts\python.exe semantic\srl_server.py   # 127.0.0.1:8002
```

重启 DSH，入口在 **设置 → 插件 → 辩证检验**：插件开关、上传语料、更新、回退、一键初始化。
数据目录默认 `~/.dsh-dialectic`，可在 profile 的 `cordis.patch.yml` 里按 id 覆盖 `storageDir`。

SRL 不可用时会自动退回结构与中心性判定，不会调用 LLM。

---

## 目录

```text
dsh-dialectic/
  index.js             宿主入口
  client.js            设置页 UI
  src/core/            matrix27、inversion、lexicon、cosine、rules、topic-role…
  src/host/            pre-step、pending、commit、table-service、ui-routes
  src/store/           settings、store
  src/semantic/        lexical、srl、http-providers
  semantic/            srl_server.py + 说明
  docs/DETAIL.md       结构与计算链路的完整说明
  test/                self-check
  locale/              zh / en
```

---

## 状态

- 版本 0.6.0（M2）：pre-step 静默注入、纯数学颠倒判定、人工确认、记忆更新/回退
- 工作流已冻结；可替换的只有词法层与 SRL provider
- 自检：`node test/self-check.js`

## 许可

MIT
