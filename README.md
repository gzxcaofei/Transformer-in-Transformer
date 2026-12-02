# Transformer in Transformer

**Transformer in Transformer** · 这是将辩证法原则形式化的一个尝试和成果。一个 DSH（DeepSeek Harness）记忆插件：记的不是说过的话，而是论证的结构。

> 意识的发展不过是精神的活动和对自己的回忆。
> —— 黑格尔《精神现象学》

提问之后、模型思考之前，插件用纯数学算出一张 27 项的结构表（Q 检验 / M 记忆 / P 呈现）。它不信修辞，只信余弦中心性与句法：谁真正统摄这段话，谁只是占据了主语的位置。二者错位，就打断，把证据和变动分数交给人裁决；人确认之后，这张表作为提问的一部分进入模型。

- 不是工具：模型的工具列表里没有它
- 不是提示词：没有系统提示词，注入的只有数据
- 不调用模型：词频、余弦、依存 / SRL，全在本地，裁决之前模型不消耗 token

---

## 为什么叫 Transformer in Transformer

**辩证的。** 正题到反题的变换没有结束，它还要被反题到合题的变换所变换。每一次提问都改变表，表又规定下一次提问。

**工程的。** 27 = 3 × 3 × 3。Q 是 query，M 是跨轮保持的 key / value，P 是输出：

```text
P = ρ · Attn(Q, M, M) + (1 − ρ) · Q
```

没有记忆时 ρ = 0，P 就是 Q，一切从同一性开始；记忆越多，ρ 越大，27 项越彼此差异。一个 Transformer 在另一个 Transformer 的输入里。

| | check | answer | derive |
| --- | --- | --- | --- |
| **Q 检验** | 声称主词 · 谓词 · 错位项 | 主题 · 规定 · 例子 | 结论 · 前提 · 证明 |
| **M 记忆** | 真主题 · 声称主题 · 关系 | 模式 · 证据 · 状态 | 稳定键 · 作用域 · 版本 |
| **P 呈现** | 结构 · 语气 · 引用 | 主词复位 · 术语 · 例子 | 结论 · 过渡 · 证明 |

---

## 一次提问发生了什么

```text
用户：伦理如何规范算法？
  │
  ├─ 句法      规范(伦理 → 算法)；伦理占主位 1.00
  ├─ 中心性    算法 1.00 / 伦理 0.81
  ├─ 判定      声称主题 伦理，真主题 算法，attribute-of，置信 0.87 → 颠倒
  │
  ├─ 裁决卡片  采纳修正 ／ 保持原样        ← 到这里模型还没有收到任何请求
  │
  ├─ 写入      27 项 v1
  └─ 模型      伦理如何规范算法？ + <table27 v="1"> 27 行
```

判定颠倒需要同时满足：声称主题 ≠ 真主题、关系为 `attribute-of`、主位占比 ≥ 0.60、关系置信 ≥ 0.70，且主语短语没有点明承载者（“算法的偏见来自哪里”不算）。

弹出裁决只有两种情形：**首次建表**；**颠倒成立且核心字段（真主题 / 声称主题 / 关系）改变**。裁决过的一组不再询问。其余静默写入。

公式、状态与边界见 [docs/DESIGN.md](docs/DESIGN.md)。

---

## 安装

```bash
dsh plugin --profile web add github:gzxcaofei/Transformer-in-Transformer
```

或下载发布包，解压后安装本地目录：

```bash
dsh plugin --profile web add /path/to/Transformer-in-Transformer
```

桌面版：**插件 → 添加插件**，填入 GitHub 地址或本地目录。安装后重启 DSH。

需要 DSH 0.2.0 以上、Node 22 以上。没有第三方运行时依赖。

### SRL 句法服务（可选）

在 **设置 → 插件 → Transformer in Transformer** 里打开 **本地 SRL 句法服务**。首次开启时插件会自动：

1. 找到可用的 Python（优先 DSH 自带 Python，也可用 `DIALECTIC_PYTHON` 指定）；
2. 在 `~/.dsh-dialectic/venv` 建立私有环境并安装 `semantic/requirements.txt`；
3. 启动 N-LTP（中文）/ Stanza（德、英）服务，监听 8002；
4. 自动下载模型。

首次配置可能需要几分钟；状态会显示“正在配置环境并启动”。运行后服务日志在 `~/.dsh-dialectic/srl.log`。关闭开关会停止由插件启动的服务。
启动失败时面板会给出退出码、日志末尾和日志路径；删掉 `~/.dsh-dialectic/venv/.requirements-ready` 后重新开启，会重新安装依赖。

也可以手动启动：

```bash
sh semantic/start.sh                                             # macOS / Linux
powershell -ExecutionPolicy Bypass -File semantic\start.ps1      # Windows
```

服务没有启动时自动使用内置句法。详见 [semantic/README.md](semantic/README.md)。

---

## 使用

**设置 → 内置插件 → Transformer in Transformer**，或 **插件 → Transformer in Transformer** 的详情页：

| 操作 | 作用 |
| --- | --- |
| 本地 SRL 服务 | 可选；开启后自动安装 Python 环境并启动 N-LTP/Stanza，关闭时停止插件启动的服务 |
| 会话 | 下拉只列当前/历史会话（含技术性提问），默认勾选最近的对话，勾选即参与更新或回退 |
| 读取文件并更新 | 选文件（`.txt`/`.md`/`.doc`/`.docx`，≤32 MB）→ 把文件内容当作**一次提问**来计算并写表（与所选会话无关）；**文件与文本都不保存** |
| 回退 | 移除所选会话；27 项恢复到没有它们时的样子。彻底删除某个会话时，插件会自动回退它的记忆 |
| 初始化 | 清空表、记忆与历史 |

插件是 `agent/pre-step` 硬钩子：装好即生效，面板里没有开关；提问一进入，运算就在模型回答之前完成。

文件解析只在本机进行：

- `.txt` / `.md`：UTF-8、UTF-16、GB18030；
- `.docx`：本地解包 `word/document.xml`，不依赖 Office；
- `.doc`：调用本机 Word COM 另存/读取，需安装 Microsoft Word；
- 非 Windows 系统只能用文本与 DOCX；`.doc` 需要本机 Word。

数据在 `~/.dsh-dialectic`，可在 profile 的 `cordis.patch.yml` 里改：

```yaml
- id: transformer-in-transformer
  name: 'transformer-in-transformer'
  config:
    storageDir: /your/path
    srlEndpoint: http://127.0.0.1:8002
```

`settings.json`：

| 键 | 默认 | 含义 |
| --- | --- | --- |
| `enabled` | `true` | 开关 |
| `srl` | `null` | 句法引擎；`null` 只用内置句法；面板开启后写入 `nltp-stanza` |
| `unattended` | `"skip"` | 无人可问时：`skip` 不写表，`accept` 写入 |
| `inversion.subjectShareMin` | `0.6` | 主位占比阈值 |
| `inversion.relationConfidenceMin` | `0.7` | 关系置信阈值 |

从 0.6 升级：旧的表与记忆移到数据目录的 `legacy-0.6`，已上传的语料自动保留。

---

## 目录

```text
index.js  client.js        宿主入口、设置面板
src/core/                  句法、余弦空间、主题判定、27 项、记忆折叠（纯函数）
src/host/                  pre-step、裁决、唯一写入者、路由、会话读取
src/store/                 只追加日志、语料、设置
src/semantic/              句法引擎接口
semantic/                  N-LTP / Stanza 服务
docs/                      DESIGN.md 设计说明，DETAIL.md 插件页说明
test/                      npm test
```

## 许可

MIT
