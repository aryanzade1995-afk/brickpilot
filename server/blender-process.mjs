import { spawn } from 'node:child_process'
import { existsSync, readdirSync, createWriteStream } from 'node:fs'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { availableParallelism } from 'node:os'
import { fileURLToPath } from 'node:url'

export const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
export function blenderExecutable() {
  if (process.env.BLENDER_BIN) return process.env.BLENDER_BIN
  const tools = resolve(PROJECT_ROOT, 'output/tools'), executable = process.platform === 'win32' ? 'blender.exe' : 'blender'
  return existsSync(tools) ? readdirSync(tools).sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))
    .filter((name) => name.startsWith('blender-')).map((name) => resolve(tools, name, executable))
    .find((path) => existsSync(path)) || 'blender' : 'blender'
}
/** CPU threads for one Blender process: VILLA_BLENDER_THREADS, else every core */
export const blenderThreads = () => process.env.VILLA_BLENDER_THREADS || String(availableParallelism())

async function runRemoteBlender(remoteBase, args, logPath, timeoutMs, signal, script, onOutput) {
  const idxIn = args.indexOf('--input')
  const idxOut = args.indexOf('--out-dir')
  const inputPath = idxIn >= 0 ? args[idxIn + 1] : null
  const outDir = idxOut >= 0 ? args[idxOut + 1] : null
  if (!inputPath || !outDir) throw new Error('Remote Blender requires --input and --out-dir')
  const inputJson = JSON.parse(await readFile(inputPath, 'utf8'))
  await mkdir(outDir, { recursive: true })

  const timeout = AbortSignal.timeout(timeoutMs)
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout
  const baseUrl = remoteBase.replace(/\/+$/, '')
  const callRes = await fetch(`${baseUrl}/gradio_api/call/render_blender`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ data: [JSON.stringify({ inputJson, args, script })] }),
    signal: combined,
  })
  const callText = await callRes.text()
  if (!callRes.ok) throw new Error(`Remote Blender submit failed (${callRes.status}): ${callText.slice(0, 200)}`)
  const { event_id: eventId } = JSON.parse(callText)
  if (!eventId) throw new Error('Remote Blender did not return event_id')

  const streamRes = await fetch(`${baseUrl}/gradio_api/call/render_blender/${eventId}`, { signal: combined })
  const sseText = await streamRes.text()
  if (!streamRes.ok) throw new Error(`Remote Blender stream failed (${streamRes.status}): ${sseText.slice(0, 200)}`)

  let lastEvent = ''
  let payloadLine = ''
  for (const line of sseText.split(/\r?\n/)) {
    if (line.startsWith('event:')) lastEvent = line.slice(6).trim()
    else if (line.startsWith('data:')) payloadLine = line.slice(5).trim()
  }
  if (lastEvent === 'error') throw new Error(`Remote Blender job error: ${payloadLine}`)
  const arr = JSON.parse(payloadLine)
  const data = JSON.parse(Array.isArray(arr) ? arr[0] : arr)
  if (!data?.ok) {
    if (data?.log) await writeFile(logPath, String(data.log), 'utf8').catch(() => {})
    throw new Error(data?.error || 'Remote Blender failed')
  }
  if (data.stdout) {
    await writeFile(logPath, String(data.stdout), 'utf8').catch(() => {})
    if (onOutput) onOutput(String(data.stdout))
  }
  for (const [name, b64] of Object.entries(data.files || {})) {
    const safeName = name.replace(/[\\/]/g, '')
    if (!safeName) continue
    await writeFile(resolve(outDir, safeName), Buffer.from(String(b64), 'base64'))
  }
}

export function runBlender(args, logPath, timeoutMs = 90 * 60 * 1000, threads = blenderThreads(), signal = undefined, script = 'blender/generator.py', onOutput = undefined, runtime = {}) {
  const remoteBase = (process.env.BLENDER_REMOTE_URL || '').trim()
  if (remoteBase) {
    return runRemoteBlender(remoteBase, args, logPath, timeoutMs, signal, script, onOutput)
  }
  return new Promise((accept, reject) => {
    const log = createWriteStream(logPath, { flags: 'a' })
    const child = spawn(blenderExecutable(), ['-b', '--factory-startup', '--threads', String(threads), ...(runtime.fallback ? ['--gpu-backend','opengl'] : []),
      '--python-exit-code', '1', '--python', resolve(PROJECT_ROOT, script), '--', ...args],
    // signal: a parallel candidate no longer needed is stopped, not waited for
    { cwd: PROJECT_ROOT, shell: false, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], ...(runtime.fallback && process.platform === 'linux' ? {env:{...process.env,LIBGL_ALWAYS_SOFTWARE:'1'}} : {}), ...(signal ? { signal } : {}) })
    child.stdout.pipe(log, { end: false }); child.stderr.pipe(log, { end: false })
    if (onOutput) child.stdout.on('data', chunk => onOutput(chunk.toString()))
    const timer = setTimeout(() => { child.kill(); reject(new Error('Blender generation timed out; previous design is retained')) }, timeoutMs)
    child.on('error', (error) => { clearTimeout(timer); log.end(); reject(new Error(`Blender could not start: ${error.message}`)) })
    child.on('exit', (code) => { clearTimeout(timer); log.end(); if (code === 0) accept(); else reject(new Error(`Blender failed (${code}); see generation log`)) })
  })
}
