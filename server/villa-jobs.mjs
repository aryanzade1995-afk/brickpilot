import {readyHero} from './direction-render-profile.mjs'
import {directionImageKey,readDirectionImageCache,writeDirectionImageCache} from './direction-image-cache.mjs'
import {createRenderQueue} from './render-queue.mjs'
import {availableParallelism} from 'node:os'
import { spawn, spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, createReadStream, statSync } from 'node:fs'
import { mkdir, writeFile, readFile, stat } from 'node:fs/promises'
import { resolve, basename, extname } from 'node:path'
import { PROJECT_ROOT, localBlenderInstalled, resolveRemoteBlenderUrl } from './blender-process.mjs'
import { runDirectionImageJob } from './direction-image-runner.mjs'
import { persistVillaJobToStorage, downloadArtifactBytes, storageConfigured } from './villa-storage.mjs'
import { prepareSolarReplay } from './solar-replay.mjs'
import { handleCadExport } from './villa-cad.mjs'

const ROOT = resolve(PROJECT_ROOT, 'output/villa-jobs')
const jobs = new Map(), imageRequests = new Map()
const concurrency = Math.max(1, Number(process.env.VILLA_RENDER_CONCURRENCY) || Math.min(4, Math.max(1, Math.floor(availableParallelism() / 2))))
const queue = createRenderQueue(execute, concurrency)
const UUID = /^[a-f0-9-]{36}$/
const json = (res, code, value) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(value)) }
const publicJob = (job) => {
  const result = job.result && { jobId: job.id, artifactScope: job.result.artifactScope ?? 'building-only',
    baseJobId: job.result.baseJobId, buildingCacheKey: job.result.buildingCacheKey, solarCacheKey: job.result.solarCacheKey,
    solarVisualSignature: job.result.solarVisualSignature, roofSignature: job.result.roofSignature,
    panelCount: job.result.panelCount, capacityKwp: job.result.capacityKwp,
    seed: job.result.seed, requestedSeed: job.result.requestedSeed, planId: job.result.planId,
    reusedFacadeBase:job.result.reusedFacadeBase, facadeConfiguration:job.result.facadeConfiguration, facadeSignature:job.result.facadeSignature, roofRevision:job.result.roofRevision, geometryRevision: job.result.geometryRevision, finishSignature: job.result.finishSignature, family: job.result.family, hero: job.result.hero, roofline: job.result.roofline, quality: job.result.quality,
    warnings: job.result.warnings, files: Object.fromEntries(job.result.files.map((file) =>
      [file === 'solar-layout.json' ? 'solarLayout' : extname(file) === '.blend' ? 'blend' : extname(file) === '.glb' ? 'glb' : file.match(/_(hero|front|aerial)\.png$/)[1],
        `/api/villas/${job.id}/files/${file}${job.result.roofRevision?`?roof=${encodeURIComponent(job.result.roofRevision)}`:''}`])) }
  return { heroPreview:readyHero(job)?`/api/villas/${job.id}/preview/hero`:undefined, id: job.id, status: job.status, phase: job.phase, progress: job.progress, seed: job.seed, attempt: job.attempt,
    error: job.error, debug: job.debug, result,
    directionImage: job.directionImage&&{planId:job.directionImage.planId,seed:job.directionImage.seed,
      quality:job.directionImage.quality,finishSignature:job.directionImage.finishSignature,url:`/api/villas/${job.id}/preview/hero`} }
}
async function execute(job) {
  if (job.mode === 'direction-image' && resolveRemoteBlenderUrl()) {
    job.status = 'generating'
    job.phase = 'Checking architecture'
    job.progress = 3
    try {
      await runDirectionImageJob(job.directory, (event) => {
        if (event.debug) {
          job.debug.push(event.debug)
          job.debug = job.debug.slice(-64)
        } else {
          Object.assign(job, event)
        }
      })
    } catch (error) {
      if (job.status !== 'complete') {
        job.status = 'failed'
        job.error ||= error?.message || 'Generation failed'
      }
    }
    if (job.mode === 'direction-image' && job.status === 'complete' && readyHero(job)) {
      await writeDirectionImageCache(ROOT, job.cacheKey, job.id).catch(() => {})
    }
    if (job.status === 'complete') {
      void persistVillaJobToStorage(job)
    }
    return
  }
  return new Promise((done)=>{
  job.status = 'generating'; job.phase = job.mode === 'solar-replay' ? 'Opening accepted building' : 'Checking architecture'; job.progress = 3
  const worker = job.mode === 'direction-image' ? 'scripts/direction-image-worker.mjs' : job.mode === 'solar-replay' ? 'scripts/solar-villa-worker.mjs' : 'scripts/villa-worker.mjs'
  const child = spawn(process.execPath, ['--max-old-space-size=220', '--experimental-strip-types', resolve(PROJECT_ROOT, worker), job.directory],
    { cwd: PROJECT_ROOT, shell: false, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
  job.workerPid=child.pid
  let pending = '', errors = ''
  child.stderr.on('data', (chunk) => { errors = (errors + chunk).slice(-3000) })
  child.stdout.on('data', (chunk) => {
    pending += chunk
    const lines = pending.split('\n'); pending = lines.pop()
    for (const line of lines) {
      try {
        const event = JSON.parse(line)
        if (event.debug) { job.debug.push(event.debug); job.debug = job.debug.slice(-64) }
        else Object.assign(job, event)
      } catch { /* Workers use JSON progress; non-JSON diagnostics are private. */ }
    }
  })
  child.on('error', (error) => { job.status = 'failed'; job.error = error.message })
  child.on('close', async (code) => {
    if (job.status !== 'complete') { job.status = 'failed'; job.error ||= `Generation failed (${code}). ${errors.trim()}` }
    await writeFile(resolve(job.directory, 'status.json'), JSON.stringify(job)).catch(() => {})
    if(job.mode==='direction-image'&&job.status==='complete'&&readyHero(job))
      await writeDirectionImageCache(ROOT,job.cacheKey,job.id).catch(()=>{})
    if (job.status === 'complete') void persistVillaJobToStorage(job)
    done()
  })
 })
}
async function restoreImage(id,cacheKey){
 if(!UUID.test(id??''))return null
 try{
  const directory=resolve(ROOT,id),request=JSON.parse(await readFile(resolve(directory,'request.json'),'utf8'))
  if(request.exact!==true||request.directionPreview!==true||request.quality!=='preview'||cacheKey&&directionImageKey(request)!==cacheKey)return null
  const directionImage=JSON.parse(await readFile(resolve(directory,'direction-image.json'),'utf8'))
  if(directionImage.seed!==request.seed||!directionImage.planId||directionImage.quality!=='preview')return null
  const job={id,directory,mode:'direction-image',cacheKey,status:'complete',phase:'Ready',progress:100,seed:request.seed,directionImage,debug:[]}
  const result = await readFile(resolve(directory, 'accepted.json'), 'utf8').then(JSON.parse).catch(() => undefined)
  if (result?.seed === directionImage.seed && result.planId === directionImage.planId &&
      result.finishSignature === directionImage.finishSignature) Object.assign(job, { result })
  if(!readyHero(job))return null
  jobs.set(id,job);return job
 }catch{return null}
}
export async function handleVillaRequest(req, res, readJson) {
  const path = new URL(req.url, 'http://localhost').pathname
  if (!path.startsWith('/api/villas')) return false
  try {
    if (await handleCadExport(req, res)) return true
    if (['GET', 'HEAD'].includes(req.method) && path.startsWith('/api/villas/gallery')) {
      if (path === '/api/villas/gallery') { res.writeHead(302, { location: '/api/villas/gallery/' }); res.end(); return true }
      const relative = path.slice('/api/villas/gallery/'.length) || 'index.html'
      const match = relative.match(/^(\d{1,2})\/villa_(\d{1,2})(\.blend|\.glb|_(hero|front|aerial)\.png)$/)
      const allowed = ['index.html', 'report.json', 'contact-sheet-1-25.jpg', 'contact-sheet-26-50.jpg'].includes(relative) ||
        (match && match[1] === match[2] && Number(match[1]) >= 1 && Number(match[1]) <= 50)
      if (!allowed) { json(res, 404, { error: 'Gallery artifact not found' }); return true }
      const gallery=existsSync(resolve(PROJECT_ROOT,'output/gallery-100-integrated/index.html'))
        ? 'output/gallery-100-integrated' : 'output/gallery-50-integrated'
      const file = resolve(PROJECT_ROOT, gallery, relative)
      if (!existsSync(file)) { json(res, 404, { error: 'Gallery has not been generated on this computer' }); return true }
      const types = { '.html': 'text/html; charset=utf-8', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.glb': 'model/gltf-binary' }
      res.writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' })
      if (req.method === 'HEAD') res.end(); else createReadStream(file).pipe(res)
      return true
    }
    if (req.method === 'GET' && path === '/api/villas/health') {
      const supported = Number(process.versions.node.split('.')[0]) >= 24
      if (!supported) {
        json(res, 200, { available: false, note: 'Blender generation requires Node.js 24 or newer' })
        return true
      }
      if (localBlenderInstalled()) {
        json(res, 200, { available: true, note: 'Local Blender procedural generation' })
        return true
      }
      const remoteBase = resolveRemoteBlenderUrl()
      if (remoteBase) {
        json(res, 200, { available: true, note: 'Remote Blender worker (Hugging Face)' })
        return true
      }
      json(res, 200, { available: false, note: 'Set BLENDER_BIN or BLENDER_REMOTE_URL' })
      return true
    }
    if (req.method === 'POST' && path === '/api/villas/solar') {
      if (queue.length >= 8) { json(res, 429, { error: 'Render queue is full. Try after the current job finishes.' }); return true }
      const request = await readJson(req, 8e6), replay = await prepareSolarReplay(request)
      // Persistent artifact identity survives server restart; it never keys on seed alone.
      try {
        const index = JSON.parse(await readFile(resolve(ROOT, 'solar-cache', `${replay.solarCacheKey}.json`), 'utf8'))
        if (UUID.test(index.jobId)) {
          const directory = resolve(ROOT, index.jobId), result = JSON.parse(await readFile(resolve(directory, 'accepted.json'), 'utf8'))
          if (result.artifactScope === 'building-plus-solar' && result.solarCacheKey === replay.solarCacheKey && result.files.every(f => existsSync(resolve(result.directory, f)))) {
            const job = { id: index.jobId, directory, mode: 'solar-replay', solarCacheKey: replay.solarCacheKey, status: 'complete', phase: 'Ready', result, debug: [] }
            jobs.set(job.id, job); json(res, 200, publicJob(job)); return true
          }
        }
      } catch { /* No matching completed solar export yet. */ }
      const cached = [...jobs.values()].find(j => j.mode === 'solar-replay' && j.solarCacheKey === replay.solarCacheKey && j.status !== 'failed')
      if (cached) { json(res, cached.status === 'complete' ? 200 : 202, publicJob(cached)); return true }
      const id = randomUUID(), directory = resolve(ROOT, id)
      await mkdir(directory, { recursive: true })
      await writeFile(resolve(directory, 'request.json'), JSON.stringify({ baseJobId: request.baseJobId, solar: request.solar, quality: replay.quality }))
      const job = { id, directory, mode: 'solar-replay', solarCacheKey: replay.solarCacheKey, status: 'queued',
        phase: 'Waiting to replay accepted building', seed: replay.accepted.seed, debug: [] }
      await writeFile(resolve(directory, 'status.json'), JSON.stringify(job))
      jobs.set(id, job); queue.push(job)
      json(res, 202, publicJob(job)); return true
    }
    if (req.method === 'POST' && path === '/api/villas') {
      const request = await readJson(req, 4e6)
      if (!request?.plan?.floors?.length || !Number.isSafeInteger(request.seed) ||
        !['preview', 'final'].includes(request.quality ?? 'preview')) throw new Error('A source plan, numeric seed and preview/final quality are required')
      if (Number(process.versions.node.split('.')[0]) < 24) throw new Error('Blender generation requires Node.js 24 or newer')
      if(request.exact===true&&request.directionPreview===true&&(request.quality??'preview')==='preview'){
        request.quality='preview'
        const key=directionImageKey(request)
        // Serialize creation for the same key, including concurrent requests
        // that arrive before mkdir/read-cache has completed.
        if(!imageRequests.has(key))imageRequests.set(key,(async()=>{
          const active=[...jobs.values()].find(job=>job.cacheKey===key&&job.status!=='failed')
          if(active)return active
          const cached=await restoreImage(await readDirectionImageCache(ROOT,key),key)
          if(cached)return cached
          if(queue.length>=8)throw Error('Generation queue is full. Try after the current design finishes.')
          const id=randomUUID(),directory=resolve(ROOT,id)
          await mkdir(directory,{recursive:true});await writeFile(resolve(directory,'request.json'),JSON.stringify(request))
          const job={id,directory,mode:'direction-image',cacheKey:key,status:'queued',phase:'Waiting to render',seed:request.seed,debug:[]}
          await writeFile(resolve(directory,'status.json'),JSON.stringify(job))
          jobs.set(id,job);queue.push(job);return job
        })().finally(()=>imageRequests.delete(key)))
        const job=await imageRequests.get(key)
        json(res,job.status==='complete'?200:202,publicJob(job));return true
      }
      if (queue.length >= 8) { json(res, 429, { error: 'Generation queue is full. Try after the current design finishes.' }); return true }
      const id = randomUUID(), directory = resolve(ROOT, id)
      await mkdir(directory, { recursive: true })
      // exact: render this seed as given (a Directions preview must show the
      // direction the user sees, not a retried look-alike)
      await writeFile(resolve(directory, 'request.json'), JSON.stringify({ plan: request.plan, seed: request.seed, quality: request.quality ?? 'preview',
        ...(request.exact === true ? { exact: true, ...(UUID.test(request.facadeBaseJobId ?? '') ? { facadeBaseJobId: request.facadeBaseJobId } : {}) } : {}),...(request.directionPreview===true?{directionPreview:true}:{}) }))
      const job = { id, directory, status: 'queued', phase: 'Waiting to generate', seed: request.seed, debug: [] }
      await writeFile(resolve(directory, 'status.json'), JSON.stringify(job))
      jobs.set(id, job); queue.push(job)
      json(res, 202, publicJob(job)); return true
    }
    const previewMatch=path.match(/^\/api\/villas\/([a-f0-9-]{36})\/preview\/hero$/)
    if(previewMatch&&['GET','HEAD'].includes(req.method)){
      const previewId = previewMatch[1]
      const job=jobs.get(previewId)??await restoreImage(previewId),acceptedHero=job?.status==='complete'?job.result?.files.find(file=>file.endsWith('_hero.png')):null
      const file=job&&(readyHero(job)||(acceptedHero?resolve(job.result.directory,acceptedHero):null))
      if(file){
        res.writeHead(200,{'content-type':'image/png','content-length':statSync(file).size,'cache-control':'no-store'})
        if(req.method==='HEAD')res.end();else createReadStream(file).pipe(res)
        return true
      }
      if (storageConfigured()) {
        const storedStatus = await downloadArtifactBytes(previewId, 'status.json')
        const parsed = storedStatus ? JSON.parse(storedStatus.toString('utf8')) : null
        const storedName = parsed?.directionImage?.file || parsed?.result?.files?.find((f) => f.endsWith('_hero.png'))
        const imgBytes = storedName ? await downloadArtifactBytes(previewId, storedName) : null
        if (imgBytes) {
          res.writeHead(200, { 'content-type': 'image/png', 'content-length': imgBytes.length, 'cache-control': 'no-store' })
          if (req.method === 'HEAD') res.end(); else res.end(imgBytes)
          return true
        }
      }
      json(res,404,{error:'Preview is not ready'});return true
    }
    const match = path.match(/^\/api\/villas\/([a-f0-9-]{36})(?:\/files\/([^/]+))?$/)
    if (!match || !UUID.test(match[1]) || !['GET', 'HEAD'].includes(req.method)) { json(res, 404, { error: 'Unknown villa endpoint' }); return true }
    const id = match[1], directory = resolve(ROOT, id)
    let job = jobs.get(id)??await restoreImage(id)
    if (!job) {
      try {
        const result = JSON.parse(await readFile(resolve(directory, 'accepted.json'), 'utf8'))
        let saved = {}
        try { saved = JSON.parse(await readFile(resolve(directory, 'status.json'), 'utf8')) } catch { /* Older accepted job. */ }
        job = { id, directory, status: 'complete', phase: 'Ready', result, seed: result.seed,
          attempt: saved.attempt, debug: Array.isArray(saved.debug) ? saved.debug : [] }
      } catch {
        try {
          job = JSON.parse(await readFile(resolve(directory, 'status.json'), 'utf8'))
          if (match[2]) { json(res, 404, { error: 'Accepted artifact not found' }); return true }
          if (!['complete', 'failed'].includes(job.status)) {
            let owner
            try { owner = JSON.parse(await readFile(resolve(PROJECT_ROOT, 'output/villa-production-history.json.lock'), 'utf8')) } catch { /* Not active. */ }
            let alive = false
            if (['solar-replay','direction-image','facade-replay'].includes(job.mode) && Number.isInteger(job.workerPid)) {
              try { process.kill(job.workerPid, 0); alive = true } catch { /* Interrupted solar replay. */ }
            } else if (owner?.directory === directory && Number.isInteger(owner.pid)) {
              try { process.kill(owner.pid, 0); alive = true } catch { /* Interrupted by a restart. */ }
            }
            if (!alive) { job.status = 'failed'; job.error = 'Generation was interrupted. Generate another design to resume.' }
          }
          json(res, 200, publicJob(job)); return true
        }
        catch {
          if (storageConfigured()) {
            const stored = await downloadArtifactBytes(id, 'status.json')
            if (stored) {
              try {
                job = JSON.parse(stored.toString('utf8'))
                if (!match[2]) { json(res, 200, publicJob(job)); return true }
                const wanted = match[2]
                if (job.status === 'complete' && wanted === basename(wanted) && job.result?.files?.includes(wanted)) {
                  const bytes = await downloadArtifactBytes(id, wanted)
                  if (bytes) {
                    res.writeHead(200, {
                      'content-type': wanted.endsWith('.glb') ? 'model/gltf-binary' : wanted.endsWith('.png') ? 'image/png' : 'application/octet-stream',
                      'content-length': bytes.length,
                      'cache-control': 'public, max-age=31536000, immutable',
                      ...(wanted.endsWith('.blend') ? { 'content-disposition': `attachment; filename="${wanted}"` } : {}),
                    })
                    if (req.method === 'HEAD') res.end(); else res.end(bytes)
                    return true
                  }
                }
              } catch { /* fall through to 404 */ }
            }
          }
          json(res, 404, { error: 'Generation no longer available' }); return true
        }
      }
    }
    if (!match[2]) { json(res, 200, publicJob(job)); return true }
    const file = match[2]
    if (job.status !== 'complete' || file !== basename(file) || !job.result?.files.includes(file)) { json(res, 404, { error: 'Accepted artifact not found' }); return true }
    const filePath = resolve(job.result.directory, file), size = (await stat(filePath)).size
    res.writeHead(200, { 'content-type': file.endsWith('.glb') ? 'model/gltf-binary' : file.endsWith('.png') ? 'image/png' : 'application/octet-stream',
      'content-length': size, 'cache-control': 'public, max-age=31536000, immutable',
      ...(file.endsWith('.blend') ? { 'content-disposition': `attachment; filename="${file}"` } : {}) })
    if (req.method === 'HEAD') res.end(); else createReadStream(filePath).pipe(res)
    return true
  } catch (error) { json(res, 400, { error: error.message }); return true }
}
