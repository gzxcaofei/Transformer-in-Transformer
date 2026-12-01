window.__ModuleLoader__.load({
  id: '@local/dialectic-audit',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const API = '/api/dialectic-audit'

    const styles = {
      page: {
        padding: '20px 24px',
        color: 'var(--dsw-alias-text, #1f2328)',
        fontSize: 13,
        lineHeight: 1.65,
        maxWidth: 860
      },
      title: { fontSize: 16, fontWeight: 600, margin: '0 0 12px' },
      card: {
        border: '1px solid var(--dsw-alias-border, #d7dbe0)',
        borderRadius: 8,
        padding: '14px 16px',
        marginBottom: 14,
        background: 'var(--dsw-alias-bg-elevated, #fff)'
      },
      cardTitle: { fontWeight: 600, marginBottom: 10 },
      row: { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 8 },
      pickerWrap: { position: 'relative', marginBottom: 8 },
      pickerButton: {
        padding: '6px 10px',
        borderRadius: 6,
        border: '1px solid var(--dsw-alias-border, #d7dbe0)',
        background: 'var(--dsw-alias-bg, #fff)',
        color: 'inherit',
        cursor: 'pointer',
        width: '100%',
        textAlign: 'left'
      },
      panel: {
        position: 'absolute',
        zIndex: 20,
        left: 0,
        right: 0,
        top: '100%',
        marginTop: 4,
        border: '1px solid var(--dsw-alias-border, #d7dbe0)',
        borderRadius: 8,
        background: 'var(--dsw-alias-bg-elevated, #fff)',
        boxShadow: '0 8px 24px rgba(0,0,0,0.12)',
        maxHeight: 320,
        overflow: 'auto',
        padding: '8px 10px'
      },
      panelHead: {
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 4
      },
      linkButton: {
        border: 0,
        background: 'none',
        color: 'var(--dsw-alias-accent, #247bbf)',
        cursor: 'pointer',
        fontSize: 12,
        padding: 0
      },
      group: { fontWeight: 600, fontSize: 12, margin: '8px 0 4px' },
      option: {
        display: 'flex',
        gap: 8,
        alignItems: 'flex-start',
        padding: '5px 4px',
        cursor: 'pointer',
        fontSize: 12
      },
      optionText: { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' },
      button: {
        padding: '5px 12px',
        borderRadius: 6,
        border: '1px solid var(--dsw-alias-border, #d7dbe0)',
        background: 'var(--dsw-alias-bg, #fff)',
        color: 'inherit',
        cursor: 'pointer'
      },
      primary: {
        background: 'var(--dsw-alias-accent, #247bbf)',
        borderColor: 'var(--dsw-alias-accent, #247bbf)',
        color: '#fff'
      },
      danger: {
        color: 'var(--dsw-alias-danger, #b42318)',
        borderColor: 'var(--dsw-alias-danger, #b42318)'
      },
      switch: {
        width: 38,
        height: 22,
        borderRadius: 11,
        border: '1px solid var(--dsw-alias-border, #d7dbe0)',
        background: 'var(--dsw-alias-bg, #fff)',
        cursor: 'pointer',
        position: 'relative',
        padding: 0
      },
      switchDot: {
        position: 'absolute',
        top: 2,
        left: 2,
        width: 16,
        height: 16,
        borderRadius: 8,
        background: 'var(--dsw-alias-text-secondary, #6b7280)',
        transition: 'left 0.15s ease'
      },
      switchDotOn: {
        left: 18,
        background: 'var(--dsw-alias-accent, #247bbf)'
      },
      meta: { color: 'var(--dsw-alias-text-secondary, #6b7280)', fontSize: 12 }
    }

    function shortId(value) {
      return value ? String(value).slice(0, 8) : '—'
    }

    function actionText(action) {
      if (!action?.at) return ''
      const label = action.label ? `${action.label} · ` : ''
      return `上次：${label}${new Date(action.at).toLocaleString()}`
    }

    function ConfirmWatcher() {
      const prompted = React.useRef(null)
      React.useEffect(() => {
        let stopped = false
        async function tick() {
          try {
            const res = await fetch(`${API}/state`)
            const next = await res.json()
            if (!res.ok || stopped) return
            if (!next.pending) {
              prompted.current = null
              return
            }
            if (next.pending.tableId === prompted.current) return
            prompted.current = next.pending.tableId
            const reason = next.pending.reason || '结构性主谓颠倒且核心字段发生变化'
            const ok = window.confirm(
              `检测到表字段大幅变化，是否写入？\n\n${reason}\n\n` +
              '确认 = 写入当前 27 项；取消 = 恢复上一张表。'
            )
            await fetch(`${API}/confirm`, {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ action: ok ? 'record' : 'skip' })
            })
          } catch {
            // The page may still be connecting; retry on the next tick.
          }
        }
        tick()
        const timer = setInterval(tick, 2000)
        return () => {
          stopped = true
          clearInterval(timer)
        }
      }, [])
      return null
    }

    function Panel() {
      const [data, setData] = React.useState(null)
      const [busy, setBusy] = React.useState(false)
      const [message, setMessage] = React.useState('')
      const [selected, setSelected] = React.useState([])
      const [pickerOpen, setPickerOpen] = React.useState(false)
      const fileRef = React.useRef(null)
      const pickerRef = React.useRef(null)

      async function load() {
        setBusy(true)
        try {
          const res = await fetch(`${API}/state`)
          const next = await res.json()
          if (!res.ok) throw new Error(next.error || 'load failed')
          setData(next)
        } catch (error) {
          setMessage(String(error.message || error))
        } finally {
          setBusy(false)
        }
      }

      React.useEffect(() => { load() }, [])

      React.useEffect(() => {
        const timer = setInterval(async () => {
          try {
            const res = await fetch(`${API}/state`)
            if (!res.ok) return
            setData(await res.json())
          } catch {}
        }, 3000)
        return () => clearInterval(timer)
      }, [])

      React.useEffect(() => {
        if (!pickerOpen) return
        const onDown = event => {
          if (pickerRef.current && !pickerRef.current.contains(event.target)) setPickerOpen(false)
        }
        const onKey = event => {
          if (event.key === 'Escape') setPickerOpen(false)
        }
        document.addEventListener('mousedown', onDown)
        document.addEventListener('keydown', onKey)
        return () => {
          document.removeEventListener('mousedown', onDown)
          document.removeEventListener('keydown', onKey)
        }
      }, [pickerOpen])

      React.useEffect(() => {
        if (!data) return
        const valid = new Set([
          ...(data.sessions || []).map(item => `session:${item.id}`),
          ...(data.history || []).map(item => `history:${item.version}`),
          ...(data.kbHistory || []).map(item => `file:${item.version}`)
        ])
        setSelected(prev => {
          const next = prev.filter(value => valid.has(value))
          return next.length === prev.length && next.every((value, index) => value === prev[index])
            ? prev
            : next
        })
      }, [data])

      if (!data) return h('div', { style: styles.page }, message || '加载中…')

      async function post(path, body) {
        setBusy(true)
        setMessage('')
        try {
          const res = await fetch(`${API}${path}`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(body)
          })
          const next = await res.json()
          if (!res.ok || next.ok === false) throw new Error(next.error || 'request failed')
          return next
        } catch (error) {
          setMessage(String(error.message || error))
          return null
        } finally {
          setBusy(false)
        }
      }

      async function toggleEnabled() {
        const next = await post('/settings', { enabled: !data.enabled })
        if (next) {
          setMessage(next.enabled ? '已启用' : '已关闭')
          await load()
        }
      }

      async function upload(event) {
        const file = event.target.files?.[0]
        if (!file) return
        setBusy(true)
        setMessage('')
        try {
          const text = await file.text()
          const res = await fetch(`${API}/kb`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ name: file.name, text })
          })
          const next = await res.json()
          if (!res.ok) throw new Error(next.error || 'upload failed')
          setSelected(prev => [...prev, `file:${next.version}`])
          setMessage(`已上传：${file.name}`)
          await load()
        } catch (error) {
          setMessage(String(error.message || error))
        } finally {
          setBusy(false)
          if (fileRef.current) fileRef.current.value = ''
        }
      }

      async function updateSelected() {
        if (selected.length === 0) {
          setMessage('先选择会话条目或文件')
          return
        }
        const next = await post('/update', { items: selected })
        if (next) {
          setMessage(next.needPopup ? '已计算，等待确认写入' : '已更新')
          await load()
        }
      }

      async function rollbackSelected() {
        if (selected.length === 0) {
          setMessage('先选择要回退的会话条目或文件')
          return
        }
        const next = await post('/rollback', { items: selected })
        if (next) {
          setMessage(`已回退 ${next.restored} 项`)
          await load()
        }
      }

      async function initialize() {
        const next = await post('/reset', {})
        if (next) {
          setSelected([])
          setMessage('已初始化')
          await load()
        }
      }

      const sessions = data.sessions || []
      const history = data.history || []
      const kbHistory = data.kbHistory || []
      const hasOptions = sessions.length + history.length + kbHistory.length > 0

      const allValues = [
        ...sessions.map(item => `session:${item.id}`),
        ...history.map(item => `history:${item.version}`),
        ...kbHistory.map(item => `file:${item.version}`)
      ]
      const allSelected = allValues.length > 0 && allValues.every(value => selected.includes(value))

      function toggleValue(value) {
        setSelected(prev => prev.includes(value)
          ? prev.filter(item => item !== value)
          : [...prev, value])
      }

      function toggleAll() {
        setSelected(allSelected ? [] : allValues)
      }

      function optionGroup(title, items, labelOf, valueOf) {
        if (items.length === 0) return null
        return h('div', { key: title }, [
          h('div', { style: styles.group, key: 'title' }, title),
          ...items.map(item => {
            const value = valueOf(item)
            return h('label', { style: styles.option, key: value }, [
              h('input', {
                type: 'checkbox',
                checked: selected.includes(value),
                onChange: () => toggleValue(value)
              }),
              h('span', { style: styles.optionText }, labelOf(item))
            ])
          })
        ])
      }

      const groups = [
        optionGroup(
          '当前会话',
          sessions,
          item => `${item.live === false ? '历史 · ' : ''}${shortId(item.id)} · ${item.title || item.question || '暂无提问'}`,
          item => `session:${item.id}`
        ),
        optionGroup(
          '表记录',
          history,
          item => `v${item.version} · ${String(item.question || '').slice(0, 48)}`,
          item => `history:${item.version}`
        ),
        optionGroup(
          '文件',
          kbHistory,
          item => `v${item.version} · ${item.source} · ${item.chunks} chunks`,
          item => `file:${item.version}`
        )
      ]

      return h('div', { style: styles.page }, [
        h('div', { style: styles.title, key: 'title' }, '辩证检验'),

        h('div', { style: styles.card, key: 'enable' }, [
          h('div', { style: styles.cardTitle, key: 't' }, '插件开关'),
          h('div', { style: styles.row, key: 'r' }, [
            h('button', {
              key: 'sw',
              role: 'switch',
              'aria-checked': data.enabled ? 'true' : 'false',
              style: styles.switch,
              disabled: busy,
              onClick: toggleEnabled
            }, h('span', { style: { ...styles.switchDot, ...(data.enabled ? styles.switchDotOn : {}) } })),
            h('span', { key: 'label' }, data.enabled ? '已启用' : '已关闭')
          ])
        ]),

        h('div', { style: styles.card, key: 'memory' }, [
          h('div', { style: styles.cardTitle, key: 't' }, '记忆更新或回退'),
          h('div', { style: styles.pickerWrap, ref: pickerRef, key: 'picker' }, [
            h('button', {
              style: styles.pickerButton,
              disabled: busy || !hasOptions,
              onClick: () => setPickerOpen(value => !value),
              key: 'picker-button'
            }, hasOptions
              ? `选择会话/文件${selected.length > 0 ? `（${selected.length}）` : ''}`
              : '暂无可选会话或文件'),
            pickerOpen && hasOptions
              ? h('div', { style: styles.panel, key: 'panel' }, [
                  h('div', { style: styles.panelHead, key: 'head' }, [
                    h('span', { style: styles.meta, key: 'count' }, `${selected.length} 项已选`),
                    h('button', { style: styles.linkButton, onClick: toggleAll, key: 'all' },
                      allSelected ? '清空' : '全选')
                  ]),
                  ...groups
                ])
              : null
          ]),
          h('div', { style: styles.row, key: 'actions' }, [
            h('input', {
              type: 'file',
              accept: '.txt,.md,text/plain',
              ref: fileRef,
              style: { display: 'none' },
              onChange: upload,
              key: 'file'
            }),
            h('button', {
              style: styles.button,
              title: '需上传高质量语料文本',
              disabled: busy,
              onClick: () => fileRef.current?.click(),
              key: 'upload'
            }, '上传文本语料'),
            h('button', {
              style: { ...styles.button, ...styles.primary },
              disabled: busy,
              onClick: updateSelected,
              key: 'update'
            }, '更新'),
            h('button', {
              style: styles.button,
              disabled: busy,
              onClick: rollbackSelected,
              key: 'rollback'
            }, '回退'),
            h('button', {
              style: { ...styles.button, ...styles.danger },
              disabled: busy,
              title: '清空表、记忆和历史，保留已上传文件',
              onClick: initialize,
              key: 'init'
            }, '一键初始化'),
            h('span', { style: styles.meta, key: 'time' }, actionText(data.lastAction))
          ]),
          h('div', { style: { color: 'var(--dsw-alias-text-secondary, #6b7280)' }, key: 'msg' }, message)
        ])
      ])
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('settings.plugins.tab', () => ctx.slots.register({
          name: 'settings.plugins.tab',
          id: 'dialectic-audit',
          order: 20,
          label: '辩证检验'
        }, Panel))
        ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay',
          id: 'dialectic-confirm-watch',
          order: 50
        }, ConfirmWatcher))
      }
    }
  }
})
