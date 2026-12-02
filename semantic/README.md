# 句法服务（可选）

SRL 是插件设置里的可选项。开启后宿主自动创建 `~/.dsh-dialectic/venv`、安装本目录的 `requirements.txt` 并启动服务；中文用 N-LTP（分词、依存、SRL），德文与英文用 Stanza。服务没有启动时，插件改用内置句法，不影响提问。

## 启动

```bash
# macOS / Linux
sh semantic/start.sh
```

```powershell
# Windows
powershell -ExecutionPolicy Bypass -File semantic\start.ps1
```

`start.ps1` / `start.sh` 首次运行会建立 `~/.dsh-dialectic/venv` 并安装依赖。优先使用 PATH 中的 Python 3.11+，找不到时使用 DSH 自带的 Python；也可用 `DIALECTIC_PYTHON` 指定。模型在第一次提问时下载到 `~/.dsh-dialectic/models`，之后离线可用。

| 环境变量 | 作用 |
| --- | --- |
| `DIALECTIC_SRL_PORT` | 服务端口，默认 8002 |
| `DIALECTIC_SRL_URL` | 插件访问的地址，默认 `http://127.0.0.1:8002` |
| `DIALECTIC_CACHE_DIR` | 模型目录 |
| `DIALECTIC_LTP_MODEL` | LTP 模型，默认 `LTP/small` |
| `DIALECTIC_STANZA_PACKAGE` | Stanza 模型包，默认 `default`；`default_fast` 体积更小 |
| `HF_ENDPOINT` | Hugging Face 镜像，如 `https://hf-mirror.com` |
| `DIALECTIC_VENV` | Python 环境目录 |
| `DIALECTIC_PYTHON` | 用来创建 venv 的 Python；默认自动找 DSH 自带 Python |

## 接口

```text
GET  /health
POST /warm     {"lang": "zh" | "de" | "en"}
POST /analyze  {"text", "engine": "nltp" | "stanza", "lang": "zh" | "de" | "en"}
  → {"engine", "sentences": [{"text", "tokens": [{id, text, upos, head, deprel, start, end}], "srl": [{predicate, arguments: [{type, beg, end}]}]}]}
```

只监听 127.0.0.1，拒绝带 `Origin` 的请求和非本机 `Host`。N-LTP 与 Stanza 各用一把锁、各自加载，互不等待。

已用 Python 3.11、ltp 4.2.13（`LTP/small`）、transformers 4.36.2、torch 2.15、stanza 1.15（`default_fast`，德、英）验证；`test/fixtures/engine-payloads.json` 是当时录下的输出。

## 替换引擎

流程固定，引擎可换：

```js
import { registerSrlProvider } from 'transformer-in-transformer'

registerSrlProvider('my-engine', {
  async analyze({ text, lang, signal }) {
    return { engine: 'my-engine', sentences: [/* 同上 */] }
  }
})
```

在数据目录的 `settings.json` 里写 `"srl": "my-engine"` 选用；写 `"srl": null` 则只用内置句法。


## 语料解析（上传 DOC / DOCX）

`extract-doc.ps1` 不参与句法服务，只在面板上传 `.doc` 时由宿主临时调用；文件不离开本机。

- `.doc`：Microsoft Word COM，读取 `Document.Content.Text`；需安装 Word。
- `.docx`：插件直接解包 `word/document.xml`。
- 非 Windows 只支持 `.txt` / `.md` / `.docx`。
- 不支持 PDF：上传 `.pdf` 会按不支持的格式拒绝（`UNSUPPORTED_FILE`）。

## 排查

- 支持 Python 3.9–3.12（DSH 自带 3.12）；换版本或重装时删掉 `~/.dsh-dialectic/venv` 即可。
- pip 可能提示 `Package 'ltp' has an invalid Requires-Python`：这是 ltp 4.2.13 自身的元数据问题，pip 只告警，可以忽略。
- 启动失败时设置页会给出退出码与 `srl.log` 末尾；完整日志在 `~/.dsh-dialectic/srl.log`，上一次运行在 `srl.log.1`。
- 依赖装坏了：删掉 `~/.dsh-dialectic/venv/.requirements-ready`（或整个 `venv`）后重新打开开关，会重新安装。
