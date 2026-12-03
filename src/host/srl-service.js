// Optional local syntax engine.
//
// The plugin can start the bundled N-LTP/Stanza service itself. Bootstrap is
// done by semantic/start.sh / start.ps1: they create a private venv, install
// requirements.txt and run the server. This manager only supervises that
// process and reports a small state to the settings page.

import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { warmProvider } from '../semantic/srl.js'
import { decodeLog, lastProgress, tailLines } from './srl-log.js'

const ROOT = fileURLToPath(new URL('../..', import.meta.url))
const START = path.join(ROOT, 'semantic', process.platform === 'win32' ? 'start.ps1' : 'start.sh')
const PROVIDER = 'nltp-stanza'
const INSTALL_DEADLINE = 45 * 60 * 1000
const START_DEADLINE = 5 * 60 * 1000

const delay = ms => new Promise(resolve => setTimeout(resolve, ms))

// Windows resolves `powershell.exe` through PATH, and a 32-bit process cannot
// see System32; try the real path first, then the redirected one, then PATH.
export function resolveShell() {
  if (process.platform !== 'win32') return 'sh'
  const root = process.env.SystemRoot || process.env.windir || 'C:\\Windows'
  const candidates = [
    path.join(root, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
    path.join(root, 'Sysnative', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
    'powershell.exe'
  ]
  return candidates.find(candidate => candidate === 'powershell.exe' || fs.existsSync(candidate)) || 'powershell.exe'
}

function portOf(endpoint) {
  try { return Number(new URL(endpoint).port) || 8002 } catch { return 8002 }
}

// The start scripts end a failed run with "@@p 0 failed <WHY>".
function reasonOf(message) {
  const key = String(message || '').split(/\s+/)[0].toUpperCase()
  if (key === 'NETWORK') return 'network'
  if (key === 'NO_PYTHON') return 'python'
  if (key === 'VENV' || key === 'PIP_UPGRADE' || key === 'INSTALL') return 'install'
  return 'exit'
}

export function createSrlService({ storageDir, endpoint = 'http://127.0.0.1:8002', venv, log = () => {} } = {}) {
  const logPath = path.join(storageDir, 'srl.log')
  const pidPath = path.join(storageDir, 'srl.pid')
  const port = portOf(endpoint)
  let state = 'stopped'
  let detail = ''
  let reason = ''
  let exitCode = null
  let child = null
  let starting = null
  let stopping = false

  const venvDir = venv || process.env.DIALECTIC_VENV || path.join(os.homedir(), '.dsh-dialectic', 'venv')
  const pythonPath = path.join(venvDir, process.platform === 'win32' ? 'Scripts' : 'bin', process.platform === 'win32' ? 'python.exe' : 'python')
  const readyPath = path.join(venvDir, '.requirements-ready')
  // Whether starting this service will have to create the venv and download deps.
  const needsInstall = () => !fs.existsSync(pythonPath) || !fs.existsSync(readyPath)
  let progress = { phase: 'idle', percent: 0, message: '', at: Date.now() }
  let watch = null

  const status = () => ({
    enabled: state !== 'stopped',
    state,
    endpoint,
    port,
    detail: detail.slice(-2000),
    reason,
    exitCode,
    logPath,
    needsInstall: needsInstall(),
    progress: { ...progress }
  })

  const healthy = async () => {
    try {
      const response = await fetch(`${endpoint.replace(/\/$/, '')}/health`, { signal: AbortSignal.timeout(1500) })
      if (!response.ok) return false
      const body = await response.json()
      return body?.ok === true
    } catch { return false }
  }

  const appendLog = message => {
    try { fs.appendFileSync(logPath, `${new Date().toISOString()} ${message}\n`) } catch {}
  }

  const setProgress = (percent, phase, message = '') => {
    progress = {
      phase,
      percent: Math.max(0, Math.min(100, Math.round(Number(percent) || 0))),
      message: String(message || ''),
      at: Date.now()
    }
  }

  // A failed run must not be explained by the previous run's log.
  const rotateLog = () => {
    try { fs.renameSync(logPath, `${logPath}.1`) } catch {}
    try { fs.writeFileSync(logPath, '') } catch {}
  }

  const readLog = () => {
    try { return decodeLog(fs.readFileSync(logPath)) } catch { return '' }
  }

  // start.ps1 / start.sh print "@@p <percent> <phase> <message>" lines; the last
  // one in the log is the current step.
  const scanProgress = () => {
    const found = lastProgress(readLog())
    if (!found) return
    setProgress(found.percent, found.phase, found.message)
    if (found.phase === 'failed') reason = reasonOf(found.message)
  }
  const watchStart = () => { if (!watch) watch = setInterval(() => { if (state === 'starting') scanProgress() }, 600) }
  const watchStop = () => { if (watch) { clearInterval(watch); watch = null } }

  const readPid = () => {
    try {
      const pid = Number(fs.readFileSync(pidPath, 'utf8').trim())
      return Number.isInteger(pid) && pid > 0 ? pid : null
    } catch { return null }
  }

  const killTree = pid => {
    if (!pid) return
    try {
      if (process.platform === 'win32') {
        spawn('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' })
      } else {
        process.kill(-pid, 'SIGTERM')
      }
    } catch (error) {
      appendLog(`stop failed: ${error?.message || error}`)
    }
  }

  const tail = () => tailLines(readLog())

  const markRunning = () => {
    state = 'running'
    detail = ''
    reason = ''
    exitCode = null
    watchStop()
    setProgress(100, 'ready', '')
    appendLog('service healthy')
    warmProvider(PROVIDER)
    return status()
  }

  async function waitForHealth(deadline) {
    while (Date.now() < deadline) {
      if (state === 'stopped') return status()
      if (await healthy()) return markRunning()
      if (state === 'failed' && !child) return status()
      await delay(1500)
    }
    state = 'failed'
    reason = reason || 'health'
    detail = tail() || 'service did not become healthy'
    watchStop()
    setProgress(progress.percent, 'failed', detail)
    appendLog('service did not become healthy')
    return status()
  }

  async function start() {
    if (starting) return starting
    if (state === 'running') return status()
    starting = (async () => {
      if (await healthy()) return markRunning()
      state = 'starting'
      detail = ''
      reason = ''
      exitCode = null
      setProgress(0, 'check', needsInstall() ? 'preparing local environment' : 'checking service')
      rotateLog()
      appendLog('starting local syntax service')
      appendLog('@@p 1 check checking Python')
      watchStart()
      try { fs.mkdirSync(storageDir, { recursive: true }) } catch {}
      try {
        const out = fs.openSync(logPath, 'a')
        const env = {
          ...process.env,
          DIALECTIC_SRL_PORT: String(port),
          DIALECTIC_VENV: venv || process.env.DIALECTIC_VENV || path.join(os.homedir(), '.dsh-dialectic', 'venv')
        }
        const command = resolveShell()
        const args = process.platform === 'win32'
          ? ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', START]
          : [START]
        // spawn() reports ENOENT when the working directory is gone (an upgrade
        // can remove it), so fall back to the data directory it always creates.
        let cwd = storageDir
        try { if (fs.statSync(ROOT).isDirectory()) cwd = ROOT } catch {}
        if (!fs.existsSync(START)) throw new Error(`start script not found: ${START}`)
        store.log({ event: 'srl-spawn', command, cwd, script: START })
        child = spawn(command, args, {
          cwd,
          env,
          // On Windows a detached process loses the console PowerShell needs and
          // exits immediately with code 0; the tree is killed via taskkill instead.
          detached: process.platform !== 'win32',
          windowsHide: true,
          stdio: ['ignore', out, out]
        })
        try { fs.writeFileSync(pidPath, String(child.pid || ''), 'utf8') } catch {}
        fs.closeSync(out)
        child.once('error', error => {
          state = 'failed'
          reason = 'spawn'
          detail = String(error?.message || error)
          watchStop()
          setProgress(progress.percent, 'failed', detail)
          appendLog(`spawn failed: ${detail}`)
        })
        child.once('exit', code => {
          child = null
          if (stopping) return
          if (state === 'starting' || state === 'running') {
            // The watcher may not have seen the final marker written just before exit.
            scanProgress()
            exitCode = typeof code === 'number' ? code : null
            if (!reason) reason = 'exit'
            state = 'failed'
            detail = tail() || `start script exited (${code ?? 'unknown'})`
            watchStop()
            setProgress(progress.percent, 'failed', detail)
            appendLog(`service exited (${code ?? 'unknown'})`)
          }
        })
        child.unref()
        return waitForHealth(Date.now() + (needsInstall() ? INSTALL_DEADLINE : START_DEADLINE))
      } catch (error) {
        state = 'failed'
        reason = 'spawn'
        detail = String(error?.message || error)
        watchStop()
        setProgress(progress.percent, 'failed', detail)
        appendLog(`start failed: ${detail}`)
        return status()
      }
    })().finally(() => { starting = null })
    return starting
  }

  async function stop() {
    stopping = true
    state = 'stopped'
    detail = ''
    reason = ''
    exitCode = null
    watchStop()
    setProgress(0, 'idle', '')
    const pid = child?.pid || readPid()
    child = null
    killTree(pid)
    try { fs.rmSync(pidPath, { force: true }) } catch {}
    await delay(300)
    stopping = false
    appendLog('stopped by settings')
    return status()
  }

  function dispose() {
    void stop()
  }

  // If a previous DSH process left the service running, adopt it by health.
  void (async () => {
    if (await healthy()) markRunning()
    else if (readPid()) {
      state = 'failed'
      reason = 'exit'
      detail = 'a previous syntax service exited'
    }
  })()

  return { start, stop, status, dispose, healthy }
}
