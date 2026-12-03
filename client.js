window.__ModuleLoader__.load({
  id: 'transformer-in-transformer',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useMemo, useRef, useState } = React

    const ID = 'transformer-in-transformer'
    const PACKAGE = 'transformer-in-transformer'
    const NS = 'dialecticAudit'
    // Document-relative, so the panel also works behind a mounted path.
    const API = 'api/transformer-in-transformer/'
    const API_ROOT = '/api/transformer-in-transformer/'
    const POLL_MS = 5000
    const MAX_FILE = 32 * 1024 * 1024

    const zh = {
      title: 'Transformer in Transformer',
      srl: '本地 SRL 句法服务',
      srlHint: '开启后自动安装 Python 环境并启动 N-LTP/Stanza；首次会下载模型。',
      srlStopped: '未启用',
      srlStarting: '正在配置环境并启动…',
      srlRunning: '运行中',
      srlFailed: '启动失败；请查看数据目录中的 srl.log',
      srlInstalling: '正在准备本地环境…',
      srlInstallingHint: '首次启用会下载依赖（torch 等），可能需要几分钟；关闭面板也会继续安装。',
      srlPhaseCheck: '检查 Python',
      srlPhaseVenv: '创建虚拟环境',
      srlPhasePip: '升级 pip',
      srlPhaseInstall: '下载依赖',
      srlPhaseServer: '启动服务',
      srlPercent: '已完成 {percent}%',
      srlFailTitle: '本地 SRL 服务启动失败',
      srlNetworkError: '网络错误：Python 依赖下载失败，请检查网络或代理后重试。',
      srlFailBody: '原因（srl.log 末尾）：',
      srlExit: '退出码 {code}',
      srlLogPath: '日志：{path}',
      srlClose: '关闭',
      srlRetry: '重试',
      SRL_UNAVAILABLE: '当前环境不支持启动 SRL 服务。',
      loading: '加载中…',
      retry: '重试',
      memory: '记忆更新或回退',
      choose: '选择会话或语料',
      chosen: '已选 {count} 项',
      none: '暂无会话或语料',
      clear: '清空选择',
      groupSessions: '会话',
      untitled: '未命名会话',
      stored: '历史',
      missing: '已删除',
      turns: '已写入 {count} 问',
      notWritten: '未写入',
      on: '已启用',
      off: '未启用',
      upload: '读取文件并更新',
      uploadHint: '选中文件后读取一次，用它和所选会话更新记忆；文件不会被保存。也可以只更新所选。',
      update: '仅更新所选',
      rollback: '回退',
      reset: '初始化',
      updateHint: '按所选会话与语料重新计算并写表',
      rollbackHint: '移除所选会话与语料的影响，或回到所选版本',
      resetHint: '清空 27 项、记忆与历史，保留已上传语料',
      cancel: '取消',
      confirmRollback: '将移除 {turns} 问，表恢复到移除之前的状态。',
      confirmReset: '是否清空记忆？',
      busy: '处理中…',
      lastUpdate: '更新 {sessions} 个会话、{files} 份语料',
      lastRollback: '回退 {turns} 问、{files} 份语料',
      lastUpload: '上传 {name}',
      lastReset: '初始化',
      lastKeep: '保持原样，未写入',
      last: '上次：{label} · {time}',
      doneUpdate: '已更新，当前 v{version}',
      doneRollback: '已回退，当前 v{version}',
      doneReset: '已初始化',
      doneUpload: '已上传并启用：{name}',
      doneUploadUpdate: '已上传并更新：{name}，当前 v{version}',
      duplicateUpload: '内容相同的语料已存在，已启用：{name}',
      doneKeep: '已保持原样，表未改动',
      errorNetwork: '无法连接到 DSH，请确认服务仍在运行。',
      errorAuth: '登录状态已失效，请刷新页面。',
      errorFile: '支持 .txt/.md/.doc/.docx，且不超过 32 MB。',
      errorDecode: '无法识别文件编码，请另存为 UTF-8。',
      UNSUPPORTED_FILE: '不支持这个文件类型。',
      EXTRACT_UNAVAILABLE: '旧版 .doc 需要 Windows 与本机 Word。',
      EXTRACT_FAILED: '文件解析失败；请确认文件没有损坏。',
      DOC_FAILED: '旧版 .doc 解析失败；请先用 Word 另存为 .docx。',
      DOCX_EMPTY: '这个 Word 文件没有可提取的文字。',
      DOCX_BROKEN: '这个 .docx 文件结构损坏，无法读取。',
      NO_SELECTION: '请先选择会话或语料。',
      NO_QUESTION: '所选会话里没有可计算的提问。',
      NO_CONCEPT: '所选内容里没有识别到可建表的概念。',
      NOTHING_TO_ROLL_BACK: '所选项没有写入过记忆，无需回退。',
      EMPTY_TEXT: '文件没有文本内容。',
      TOO_LARGE: '内容过大。',
      EXPIRED: '这次确认已失效，请重新更新。',
      STALE: '等待确认期间记忆已变化，请重新更新。',
      BAD_REQUEST: '请求无效。',
      INTERNAL: '插件内部出错，详见数据目录中的 log.jsonl。'
    }
    const en = {
      title: 'Transformer in Transformer',
      srl: 'Local SRL syntax service',
      srlHint: 'Starts the bundled N-LTP/Stanza service and installs its Python environment on first use.',
      srlStopped: 'off',
      srlStarting: 'installing and starting…',
      srlRunning: 'running',
      srlFailed: 'failed to start; see srl.log in the data directory',
      srlInstalling: 'preparing the local environment…',
      srlInstallingHint: 'The first run downloads torch and other dependencies; this can take minutes. Closing the panel does not cancel it.',
      srlPhaseCheck: 'checking Python',
      srlPhaseVenv: 'creating virtual environment',
      srlPhasePip: 'upgrading pip',
      srlPhaseInstall: 'downloading dependencies',
      srlPhaseServer: 'starting service',
      srlPercent: '{percent}% done',
      srlFailTitle: 'Local SRL service failed to start',
      srlNetworkError: 'Network error: the Python dependencies could not be downloaded. Check the network or proxy, then retry.',
      srlFailBody: 'Reason (tail of srl.log):',
      srlExit: 'exit code {code}',
      srlLogPath: 'Log: {path}',
      srlClose: 'Close',
      srlRetry: 'Retry',
      SRL_UNAVAILABLE: 'This environment cannot start the SRL service.',
      loading: 'Loading…',
      retry: 'Retry',
      memory: 'Update or roll back memory',
      choose: 'Choose sessions or texts',
      chosen: '{count} selected',
      none: 'No sessions or texts yet',
      clear: 'Clear selection',
      groupSessions: 'Sessions',
      untitled: 'Untitled session',
      stored: 'stored',
      missing: 'deleted',
      turns: '{count} questions written',
      notWritten: 'not written',
      on: 'enabled',
      off: 'disabled',
      upload: 'Read file and update',
      uploadHint: 'Choose a file: it is read once and used with the current selection. The file is not stored. Use “Update selection” to update without a file.',
      update: 'Update selection',
      rollback: 'Roll back',
      reset: 'Initialize',
      updateHint: 'Compute again from the chosen sessions and texts and write the table',
      rollbackHint: 'Remove the influence of the chosen sessions and texts, or go back to the chosen version',
      resetHint: 'Clear the 27 cells, memory and history; uploaded texts stay',
      cancel: 'Cancel',
      confirmRollback: 'Removes {turns} questions; the table returns to its state without them.',
      confirmReset: 'Clear the memory?',
      busy: 'Working…',
      lastUpdate: 'updated {sessions} sessions, {files} texts',
      lastRollback: 'rolled back {turns} questions, {files} texts',
      lastUpload: 'uploaded {name}',
      lastReset: 'initialized',
      lastKeep: 'kept, nothing written',
      last: 'Last: {label} · {time}',
      doneUpdate: 'Updated, now v{version}',
      doneRollback: 'Rolled back, now v{version}',
      doneReset: 'Initialized',
      doneUpload: 'Uploaded and enabled: {name}',
      doneUploadUpdate: 'Uploaded and updated: {name}, now v{version}',
      duplicateUpload: 'The same text exists already and is enabled: {name}',
      doneKeep: 'Kept; the table is unchanged',
      errorNetwork: 'DSH cannot be reached. Check that it is still running.',
      errorAuth: 'The browser session expired. Reload the page.',
      errorFile: 'Supported: .txt/.md/.doc/.docx, up to 32 MB.',
      errorDecode: 'The file encoding is not recognized. Save it as UTF-8.',
      UNSUPPORTED_FILE: 'This file type is not supported.',
      EXTRACT_UNAVAILABLE: 'Legacy .doc needs Windows and local Word.',
      EXTRACT_FAILED: 'The file could not be parsed.',
      DOC_FAILED: 'The legacy .doc could not be parsed. Save it as .docx in Word.',
      DOCX_EMPTY: 'This Word file has no extractable text.',
      DOCX_BROKEN: 'This .docx file is structurally damaged.',
      NO_SELECTION: 'Choose sessions or texts first.',
      NO_QUESTION: 'The chosen sessions contain no question to compute.',
      NO_CONCEPT: 'No concept for a table was found in the selection.',
      NOTHING_TO_ROLL_BACK: 'The selection was never written, nothing to roll back.',
      EMPTY_TEXT: 'The file contains no text.',
      TOO_LARGE: 'The content is too large.',
      EXPIRED: 'This confirmation expired. Update again.',
      STALE: 'Memory changed while waiting. Update again.',
      BAD_REQUEST: 'Invalid request.',
      INTERNAL: 'The plugin failed. See log.jsonl in its data directory.'
    }

    const CSS = `
.dlx{max-width:760px;display:flex;flex-direction:column;gap:16px;color:var(--dsw-alias-label-primary);font-size:13px;line-height:20px}
.dlx-card{display:flex;flex-direction:column;gap:12px;padding:14px 16px;border:.5px solid var(--dsw-alias-settings-card-stroke,var(--dsw-alias-border-l2));border-radius:var(--dsw-radius-lg,12px);background:var(--dsw-alias-settings-card-fill,transparent)}
.dlx-line{display:flex;align-items:center;justify-content:space-between;gap:12px}
.dlx-name{font-size:14px;line-height:22px}
.dlx-muted{color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:18px}
.dlx-actions{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.dlx-btn{box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;height:28px;padding:0 10px;border:.5px solid var(--dsw-alias-border-l3);border-radius:var(--dsw-radius-sm,6px);background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;line-height:18px;cursor:pointer}
.dlx-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}
.dlx-btn:disabled{cursor:not-allowed;opacity:.4}
.dlx-primary{border-color:transparent;background:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-primary-foreground)}
.dlx-primary:hover:not(:disabled){background:var(--dsw-alias-button-primary-hover)}
.dlx-danger{color:var(--dsw-alias-state-error-primary)}
.dlx-btn:focus-visible,.dlx-pick:focus-visible,.dlx-link:focus-visible,.dlx-switch:focus-visible,.dlx-row input:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:2px}
.dlx-switch{box-sizing:border-box;position:relative;flex:0 0 auto;width:36px;height:20px;padding:2px;border:0;border-radius:999px;background:var(--dsw-alias-border-l3);cursor:pointer}
.dlx-switch[aria-checked=true]{background:var(--dsw-alias-brand-primary)}
.dlx-switch:disabled{cursor:default;opacity:.5}
.dlx-thumb{display:block;width:16px;height:16px;border-radius:50%;background:var(--dsw-alias-switch-thumb,var(--dsw-alias-label-primary-foreground));transition:transform 120ms ease}
.dlx-switch[aria-checked=true] .dlx-thumb{background:var(--dsw-alias-label-primary-foreground);transform:translateX(16px)}
.dlx-pickwrap{position:relative}
.dlx-pick{box-sizing:border-box;width:100%;height:36px;padding:0 12px;display:flex;align-items:center;justify-content:space-between;gap:8px;border:.5px solid var(--dsw-alias-border-l3);border-radius:var(--dsw-radius-md,8px);background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer}
.dlx-pick:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}
.dlx-pick:disabled{cursor:default;opacity:.5}
.dlx-chevron{flex:none;width:8px;height:8px;border-right:1.5px solid currentColor;border-bottom:1.5px solid currentColor;transform:translateY(-2px) rotate(45deg);opacity:.6}
.dlx-list{position:absolute;z-index:30;left:0;right:0;top:calc(100% + 4px);max-height:340px;overflow:auto;padding:6px;border:.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-lg,12px);background:var(--dsw-alias-bg-layer-2);box-shadow:var(--dsw-elevation-prominent,0 8px 24px rgba(0,0,0,.16))}
.dlx-group{position:sticky;top:-6px;padding:8px 8px 4px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:18px}
.dlx-row{display:flex;align-items:center;gap:8px;padding:6px 8px;border-radius:var(--dsw-radius-sm,6px);cursor:pointer}
.dlx-row:hover{background:var(--dsw-alias-interactive-bg-hover)}
.dlx-row input{flex:0 0 auto;width:16px;height:16px;margin:0;accent-color:var(--dsw-alias-brand-primary);cursor:inherit}
.dlx-text{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dlx-side{flex:none;color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:18px}
.dlx-link{border:0;padding:0;background:none;color:var(--dsw-alias-link,var(--dsw-alias-state-business-primary));font:inherit;font-size:12px;cursor:pointer}
.dlx-foot{display:flex;justify-content:flex-end;padding:6px 8px 2px}
.dlx-box{display:flex;flex-direction:column;gap:10px;padding:12px;border:.5px solid var(--dsw-alias-border-l3);border-radius:var(--dsw-radius-md,8px);background:var(--dsw-alias-bg-layer-1,transparent)}
.dlx-facts{display:grid;grid-template-columns:max-content 1fr;gap:4px 12px;margin:0}
.dlx-facts dt{color:var(--dsw-alias-label-tertiary)}
.dlx-facts dd{margin:0;min-width:0;overflow-wrap:anywhere}
.dlx-error{color:var(--dsw-alias-state-error-primary)}
.dlx-progress{display:flex;flex-direction:column;gap:6px}
.dlx-bar{position:relative;height:6px;border-radius:999px;background:var(--dsw-alias-border-l2);overflow:hidden}
.dlx-bar>span{display:block;height:100%;border-radius:999px;background:var(--dsw-alias-brand-primary);transition:width 300ms ease}
.dlx-overlay{position:fixed;inset:0;z-index:60;display:flex;align-items:center;justify-content:center;padding:24px;background:rgba(0,0,0,.35)}
.dlx-dialog{display:flex;flex-direction:column;gap:10px;width:min(560px,100%);max-height:70vh;padding:16px;border:.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-lg,12px);background:var(--dsw-alias-bg-layer-2);box-shadow:var(--dsw-elevation-prominent,0 8px 24px rgba(0,0,0,.16))}
.dlx-log{margin:0;max-height:40vh;overflow:auto;padding:8px;border-radius:var(--dsw-radius-sm,6px);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;white-space:pre-wrap;overflow-wrap:anywhere}
`

    const fill = (text, values) => String(text).replace(/\{(\w+)\}/g, (_, key) => String(values?.[key] ?? ''))

    class ApiError extends Error {
      constructor(code, detail = '') {
        super(code)
        this.code = code
        this.detail = detail
      }
    }

    async function send(base, path, body, signal) {
      let response
      try {
        response = await fetch(base + path, body === undefined
          ? { signal, headers: { accept: 'application/json' } }
          : { method: 'POST', signal, headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(body) })
      } catch (error) {
        if (signal?.aborted) throw error
        throw new ApiError('errorNetwork', base + path)
      }
      if (response.status === 401 || response.status === 403) throw new ApiError('errorAuth', `${response.status} ${base + path}`)
      // The host answers unmounted routes with plain text; never parse that.
      const type = response.headers.get('content-type') || ''
      if (!type.includes('application/json')) throw new ApiError('errorNetwork', `${response.status} ${base + path}`)
      const value = await response.json()
      if (!response.ok || value.ok === false) throw new ApiError(value.code || 'INTERNAL')
      return value
    }

    // The panel can sit on a deep settings route (e.g. /settings/plugins/x), where a
    // document-relative path resolves below the API root. Try the origin root first,
    // then the mounted-relative form used when DSH itself runs under a sub-path.
    async function call(path, body, signal) {
      try {
        return await send(API_ROOT, path, body, signal)
      } catch (error) {
        if (signal?.aborted || error.code !== 'errorNetwork') throw error
        return send(API, path, body, signal)
      }
    }

    // UTF-8 (with or without BOM), UTF-16, then GB18030 for older Chinese texts.
    async function readText(file) {
      const bytes = new Uint8Array(await file.arrayBuffer())
      const tryDecode = encoding => {
        try { return new TextDecoder(encoding, { fatal: true }).decode(bytes) } catch { return null }
      }
      if (bytes[0] === 0xff && bytes[1] === 0xfe) return tryDecode('utf-16le')
      if (bytes[0] === 0xfe && bytes[1] === 0xff) return tryDecode('utf-16be')
      return tryDecode('utf-8') ?? tryDecode('gb18030')
    }

    // Binary files go to the host as base64; extraction never leaves this machine.
    async function readBase64(file) {
      const bytes = new Uint8Array(await file.arrayBuffer())
      let binary = ''
      for (let i = 0; i < bytes.length; i += 0x8000) {
        binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
      }
      return btoa(binary)
    }

    function Panel({ t, locale }) {
      const text = useCallback((key, values) => {
        const value = t ? t(key, values) : zh[key]
        return fill(value === undefined || value === key ? (zh[key] ?? key) : value, values)
      }, [t])
      const lang = typeof document !== 'undefined' && /^zh/i.test(document.documentElement.lang || 'zh') ? 'zh' : 'en'
      const [data, setData] = useState(null)
      const [failed, setFailed] = useState('')
      const [busy, setBusy] = useState('')
      const [note, setNote] = useState(null)
      const [open, setOpen] = useState(false)
      const [picked, setPicked] = useState({ sessions: [] })
      const [ask, setAsk] = useState(null)
      const [srlError, setSrlError] = useState(null)
      const [failedDetail, setFailedDetail] = useState('')
      const srlPhaseRef = useRef('')
      const wrap = useRef(null)
      const picker = useRef(null)
      const fileInput = useRef(null)
      const sequence = useRef(0)
      const alive = useRef(true)

      const refresh = useCallback(async (fresh = false) => {
        const mine = ++sequence.current
        try {
          const next = await call(fresh ? 'state?fresh=1' : 'state')
          // A slower, older answer must not overwrite a newer one.
          if (!alive.current || mine !== sequence.current) return
          setData(next)
          setFailed('')
          setFailedDetail('')
        } catch (error) {
          if (!alive.current || mine !== sequence.current) return
          setFailed(error.code || 'errorNetwork')
          setFailedDetail(String(error.detail || ''))
        }
      }, [])

      useEffect(() => {
        alive.current = true
        refresh(true)
        const timer = setInterval(() => { if (!document.hidden) refresh() }, POLL_MS)
        const onShow = () => { if (!document.hidden) refresh(true) }
        document.addEventListener('visibilitychange', onShow)
        return () => {
          alive.current = false
          clearInterval(timer)
          document.removeEventListener('visibilitychange', onShow)
        }
      }, [refresh])

      useEffect(() => {
        if (!open) return undefined
        const onDown = event => { if (wrap.current && !wrap.current.contains(event.target)) setOpen(false) }
        const onKey = event => {
          if (event.key !== 'Escape') return
          event.stopPropagation()
          setOpen(false)
          picker.current?.focus()
        }
        document.addEventListener('mousedown', onDown)
        document.addEventListener('keydown', onKey, true)
        return () => {
          document.removeEventListener('mousedown', onDown)
          document.removeEventListener('keydown', onKey, true)
        }
      }, [open])

      // Selections that no longer exist are dropped.
      useEffect(() => {
        if (!data) return
        const sessions = new Set(data.sessions.map(item => item.id))
        setPicked(prev => {
          const next = { sessions: prev.sessions.filter(id => sessions.has(id)) }
          return next.sessions.length === prev.sessions.length ? prev : next
        })
      }, [data])

      // A conversation that has just started is already the working set: check
      // it once, so no manual pick is needed before "update".
      const seeded = useRef(false)
      useEffect(() => {
        if (!data || seeded.current) return
        if (data.sessions.length === 0) return
        seeded.current = true
        setPicked(prev => (prev.sessions.length ? prev : { sessions: [data.sessions[0].id] }))
      }, [data])

      // The local syntax service reports install/start progress; poll it while it runs.
      const srlState = data?.srl?.state || 'stopped'
      useEffect(() => {
        if (srlState !== 'starting') return undefined
        const timer = setInterval(async () => {
          try {
            const next = (await call('srl-state')).srl
            if (!alive.current) return
            setData(prev => (prev ? { ...prev, srl: next } : prev))
          } catch (_) {}
        }, 900)
        return () => clearInterval(timer)
      }, [srlState])

      // A start that ends in failure opens a dialog carrying the reason.
      useEffect(() => {
        if (srlState === 'failed' && srlPhaseRef.current !== 'failed') {
          const service = data?.srl || {}
          const about = String(service.detail || '').trim()
          const prefix = service.reason === 'network' ? `${text('srlNetworkError')}\n\n` : ''
          const meta = []
          if (Number.isInteger(service.exitCode)) meta.push(text('srlExit', { code: service.exitCode }))
          if (typeof service.logPath === 'string' && service.logPath) meta.push(text('srlLogPath', { path: service.logPath }))
          setSrlError([prefix + (about || text('srlFailed')), meta.join('\n')].filter(Boolean).join('\n\n'))
        }
        srlPhaseRef.current = srlState
      }, [srlState])

      const count = picked.sessions.length
      const impact = useMemo(() => {
        if (!data) return { turns: 0 }
        return {
          turns: data.sessions.filter(item => picked.sessions.includes(item.id)).reduce((sum, item) => sum + item.turns, 0)
        }
      }, [data, picked])

      const say = (key, values, error = false) => setNote({ text: text(key, values), error })

      async function run(name, task) {
        if (busy) return
        setBusy(name)
        setNote(null)
        try {
          await task()
        } catch (error) {
          say(error.code && (zh[error.code] !== undefined) ? error.code : 'INTERNAL', {}, true)
        } finally {
          if (alive.current) {
            setBusy('')
            await refresh(true)
          }
        }
      }

      const toggle = (kind, id) => setPicked(prev => ({
        ...prev,
        [kind]: prev[kind].includes(id) ? prev[kind].filter(item => item !== id) : [...prev[kind], id]
      }))
      const clear = () => setPicked({ sessions: [] })

      const finish = result => {
        if (result.action.kind === 'keep') say('doneKeep')
        else say('doneUpdate', { version: result.action.version })
        clear()
      }

      const doUpdate = () => run('update', async () => {
        setAsk(null)
        setOpen(false)
        const result = await call(`update?lang=${lang}`, { sessions: picked.sessions })
        if (result.confirm) setAsk({ kind: 'update', id: result.confirm.id, card: result.confirm.card })
        else finish(result)
      })
      const answerUpdate = accept => {
        const { id } = ask
        setAsk(null)
        run('update', async () => finish(await call('confirm', { id, accept })))
      }
      const doRollback = () => {
        setAsk(null)
        run('rollback', async () => {
          const result = await call('rollback', { sessions: picked.sessions })
          say('doneRollback', { version: result.action.version })
          clear()
        })
      }
      const doReset = () => {
        setAsk(null)
        run('reset', async () => {
          await call('reset', {})
          say('doneReset')
          clear()
        })
      }
      const doUpload = event => {
        const file = event.target.files?.[0]
        event.target.value = ''
        if (!file) return
        run('upload', async () => {
          const textFile = /\.(txt|md|markdown)$/i.test(file.name)
          const binaryFile = /\.(doc|docx)$/i.test(file.name)
          if ((!textFile && !binaryFile) || file.size > MAX_FILE) throw new ApiError('errorFile')
          const payload = { name: file.name }
          if (textFile) {
            const content = await readText(file)
            if (content === null) throw new ApiError('errorDecode')
            payload.text = content
          } else {
            payload.data = await readBase64(file)
          }
          // The file is the question; the session selection does not apply to it.
          const update = await call(`update?lang=${lang}`, payload)
          if (update.confirm) {
            setAsk({ kind: 'update', id: update.confirm.id, card: update.confirm.card })
          } else if (update.action.kind === 'keep') {
            say('doneKeep')
            clear()
          } else {
            say('doneUploadUpdate', { name: file.name, version: update.action.version })
            clear()
          }
        })
      }
      const doSrl = () => run('srl', async () => {
        const next = !(data.srl?.enabled === true)
        setSrlError(null)
        const result = await call('srl', { enabled: next })
        if (result.srl) setData(prev => (prev ? { ...prev, srl: result.srl } : prev))
        const state = result.srl?.state
        say(next ? (state === 'running' ? 'srlRunning' : state === 'failed' ? 'srlFailed' : 'srlStarting') : 'srlStopped')
      })
      // Retry from the failure dialog: enabling an already-enabled plugin restarts it.
      const retrySrl = () => run('srl', async () => {
        setSrlError(null)
        await call('srl', { enabled: true })
      })

      const style = h('style', { key: 'style' }, CSS)
      if (!data) {
        return h('div', { className: 'dlx' }, style, failed
          ? h('div', { className: 'dlx-actions' }, h('span', { className: 'dlx-error', role: 'alert' }, failedDetail ? `${text(failed)} (${failedDetail})` : text(failed)), h('button', { type: 'button', className: 'dlx-btn', onClick: () => refresh(true) }, text('retry')))
          : h('span', { className: 'dlx-muted' }, text('loading')))
      }

      const date = value => {
        const stamp = typeof value === 'number' ? value : Date.parse(value)
        return Number.isFinite(stamp) && stamp > 0 ? new Date(stamp).toLocaleString(locale || undefined, { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''
      }
      const lastText = action => {
        if (!action) return ''
        const key = { update: 'lastUpdate', rollback: 'lastRollback', upload: 'lastUpload', reset: 'lastReset', keep: 'lastKeep' }[action.kind]
        if (!key) return ''
        const label = typeof action.label === 'object' ? action.label : {}
        return text('last', { label: text(key, { sessions: 0, files: 0, turns: 0, name: '', ...label }), time: new Date(action.at).toLocaleString() })
      }

      const row = (kind, id, type, checked, onChange, main, side) => h('label', { key: `${kind}:${id}`, className: 'dlx-row', title: main },
        h('input', { type, checked, name: type === 'radio' ? `${ID}-version` : undefined, onChange, onClick: type === 'radio' && checked ? onChange : undefined }),
        h('span', { className: 'dlx-text' }, main),
        h('span', { className: 'dlx-side' }, side))

      const hasOptions = data.sessions.length > 0
      const canUpdate = picked.sessions.length > 0
      const canRollback = impact.turns > 0

      const list = open && hasOptions ? h('div', { className: 'dlx-list', role: 'group', 'aria-label': text('choose') },
        data.sessions.length ? h('div', { key: 'gs', className: 'dlx-group' }, text('groupSessions')) : null,
        data.sessions.map(item => row('session', item.id, 'checkbox', picked.sessions.includes(item.id), () => toggle('sessions', item.id),
          item.title || text('untitled'),
          [item.missing ? text('missing') : (item.live ? '' : text('stored')), date(item.createdAt), item.turns ? text('turns', { count: item.turns }) : text('notWritten')].filter(Boolean).join(' · '))),
      ) : null

      const confirmBox = ask ? h('div', { className: 'dlx-box', role: 'alertdialog', 'aria-label': text('title') },
        ask.kind === 'update'
          ? [
              h('div', { key: 'q', className: 'dlx-name' }, ask.card.question),
              h('dl', { key: 'f', className: 'dlx-facts' }, ask.card.rows.map(([name, value]) => [h('dt', { key: `${name}-t` }, name), h('dd', { key: `${name}-d` }, value)])),
              h('div', { key: 'a', className: 'dlx-actions' },
                h('button', { type: 'button', className: 'dlx-btn dlx-primary', autoFocus: true, onClick: () => answerUpdate(true) }, ask.card.accept),
                h('button', { type: 'button', className: 'dlx-btn', onClick: () => answerUpdate(false) }, ask.card.reject))
            ]
          : [
              h('div', { key: 'q' }, ask.kind === 'reset'
                ? text('confirmReset')
                : text('confirmRollback', { turns: impact.turns })),
              h('div', { key: 'a', className: 'dlx-actions' },
                h('button', { type: 'button', className: `dlx-btn ${ask.kind === 'reset' ? 'dlx-danger' : 'dlx-primary'}`, onClick: ask.kind === 'reset' ? doReset : doRollback }, text(ask.kind)),
                h('button', { type: 'button', className: 'dlx-btn', autoFocus: true, onClick: () => setAsk(null) }, text('cancel')))
            ]) : null

      const srlPhase = (() => {
        const key = { check: 'srlPhaseCheck', venv: 'srlPhaseVenv', pip: 'srlPhasePip', install: 'srlPhaseInstall', server: 'srlPhaseServer' }[data.srl?.progress?.phase]
        return key ? text(key) : text('srlInstalling')
      })()
      const srlPercent = Math.max(0, Math.min(100, Math.round(Number(data.srl?.progress?.percent) || 0)))
      const srlDialog = srlError ? h('div', { className: 'dlx-overlay', role: 'presentation' },
        h('div', { className: 'dlx-dialog', role: 'alertdialog', 'aria-modal': 'true', 'aria-label': text('srlFailTitle') },
          h('div', { className: 'dlx-name' }, text('srlFailTitle')),
          h('div', { className: 'dlx-muted' }, text('srlFailBody')),
          h('pre', { className: 'dlx-log' }, srlError),
          h('div', { className: 'dlx-actions' },
            h('button', { type: 'button', className: 'dlx-btn dlx-primary', autoFocus: true, onClick: retrySrl }, text('srlRetry')),
            h('button', { type: 'button', className: 'dlx-btn', onClick: () => setSrlError(null) }, text('srlClose'))))) : null

      const blocked = Boolean(busy) || Boolean(ask)
      return h('div', { className: 'dlx' }, style,
        h('div', { className: 'dlx-card' },
          h('div', { className: 'dlx-line' },
            h('span', { className: 'dlx-name', id: `${ID}-srl` }, text('srl')),
            h('button', { type: 'button', role: 'switch', className: 'dlx-switch', 'aria-checked': data.srl?.enabled ? 'true' : 'false', 'aria-labelledby': `${ID}-srl`, disabled: Boolean(busy), onClick: doSrl }, h('span', { className: 'dlx-thumb' }))),
          h('div', { className: 'dlx-muted' }, text({ stopped: 'srlStopped', starting: 'srlStarting', running: 'srlRunning', failed: 'srlFailed' }[data.srl?.state] || 'srlStopped')),
          srlState === 'starting' ? h('div', { className: 'dlx-progress', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': srlPercent },
            h('div', { className: 'dlx-bar' }, h('span', { style: { width: `${Math.max(3, srlPercent)}%` } })),
            h('div', { className: 'dlx-muted' }, [srlPhase, data.srl?.progress?.message, text('srlPercent', { percent: srlPercent })].filter(Boolean).join(' · ')),
            h('div', { className: 'dlx-muted' }, text('srlInstallingHint'))) : null,
          h('div', { className: 'dlx-muted' }, text('srlHint'))),
        h('div', { className: 'dlx-card' },
          h('div', { className: 'dlx-name' }, text('memory')),
          h('div', { className: 'dlx-pickwrap', ref: wrap },
            h('button', { type: 'button', ref: picker, className: 'dlx-pick', disabled: !hasOptions || blocked, 'aria-expanded': open ? 'true' : 'false', onClick: () => { if (!open) refresh(true); setOpen(value => !value) } },
              h('span', { className: 'dlx-text' }, !hasOptions ? text('none') : (count ? text('chosen', { count }) : text('choose'))),
              h('span', { className: 'dlx-chevron', 'aria-hidden': 'true' })),
            list),
          h('div', { className: 'dlx-actions' },
            h('input', { ref: fileInput, type: 'file', accept: '.txt,.md,.markdown,.doc,.docx,text/plain,text/markdown,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document', style: { display: 'none' }, onChange: doUpload }),
            h('button', { type: 'button', className: 'dlx-btn dlx-primary', title: text('uploadHint'), disabled: blocked, onClick: () => fileInput.current?.click() }, text('upload')),
            canUpdate ? h('button', { type: 'button', className: 'dlx-link', title: text('updateHint'), disabled: blocked, onClick: doUpdate }, text('update')) : null,
            h('button', { type: 'button', className: 'dlx-btn', title: text('rollbackHint'), disabled: blocked || !canRollback, onClick: () => { setOpen(false); setAsk({ kind: 'rollback' }) } }, text('rollback')),
            h('button', { type: 'button', className: 'dlx-btn dlx-danger', title: text('resetHint'), disabled: blocked, onClick: () => { setOpen(false); setAsk({ kind: 'reset' }) } }, text('reset')),
            h('span', { className: 'dlx-muted' }, busy ? text('busy') : lastText(data.action))),
          confirmBox,
          srlDialog,
          note || failed
            ? h('div', { className: note?.error || failed ? 'dlx-error' : 'dlx-muted', role: note?.error || failed ? 'alert' : 'status' }, failed && !note ? text(failed) : note.text)
            : null))
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        try {
          ctx.effect(() => ctx.locale.register(NS, { zh, en }), `${ID}: dictionaries`)
        } catch (error) {
          try { ctx.locale.register(NS, { zh, en }) } catch (_) {}
        }
        const fallback = (key, values) => fill(zh[key] ?? key, values)
        let t = fallback
        try {
          if (typeof ctx.locale?.bind === 'function') {
            const bound = ctx.locale.bind(NS)
            if (typeof bound === 'function') t = (key, values) => bound(key, values)
          }
        } catch (_) {}
        const register = (name, options, component) => {
          try {
            ctx.slots.inject(name, () => ctx.slots.register({ ...options, name }, component))
          } catch (_) {}
        }
        // A tab of its own (older settings layouts).
        register('settings.plugins.tab', { id: ID, order: 20, label: () => t('title'), locale: NS }, Panel)
        // Current DSH renders one item per installed plugin inside the bundle list.
        register('settings.plugin.item', { id: ID, key: PACKAGE, order: 20, locale: NS }, Panel)
        register('plugins.bundle.config', { key: PACKAGE, locale: NS }, props => (props?.view === 'summary' ? null : h(Panel, props)))
      }
    }
  }
})
