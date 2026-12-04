import { readFile } from 'node:fs/promises'
import { resolve, basename } from 'node:path'

const URL = () => (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').replace(/\/+$/, '')
const KEY = () => (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim()
const BUCKET = () => (process.env.VILLA_STORAGE_BUCKET || 'villa-artifacts').trim()

export const storageConfigured = () => Boolean(URL() && KEY())

function headers(contentType) {
  const key = KEY()
  return {
    authorization: `Bearer ${key}`,
    apikey: key,
    ...(contentType ? { 'content-type': contentType } : {}),
  }
}

function contentTypeFor(name) {
  if (name.endsWith('.png')) return 'image/png'
  if (name.endsWith('.glb')) return 'model/gltf-binary'
  if (name.endsWith('.json')) return 'application/json'
  if (name.endsWith('.webp')) return 'image/webp'
  return 'application/octet-stream'
}

export async function uploadArtifactBytes(jobId, filename, bytes, type = contentTypeFor(filename)) {
  if (!storageConfigured()) return false
  const safe = basename(filename)
  const res = await fetch(`${URL()}/storage/v1/object/${BUCKET()}/${jobId}/${safe}`, {
    method: 'POST',
    headers: { ...headers(type), 'x-upsert': 'true' },
    body: bytes,
    signal: AbortSignal.timeout(60000),
  })
  return res.ok
}

export async function downloadArtifactBytes(jobId, filename) {
  if (!storageConfigured()) return null
  const safe = basename(filename)
  try {
    const res = await fetch(`${URL()}/storage/v1/object/authenticated/${BUCKET()}/${jobId}/${safe}`, {
      headers: headers(),
      signal: AbortSignal.timeout(30000),
    })
    if (!res.ok) return null
    return Buffer.from(await res.arrayBuffer())
  } catch {
    return null
  }
}

/** Uploads completed job metadata & output files so ephemeral server restarts never wipe renders. */
export async function persistVillaJobToStorage(job) {
  if (!storageConfigured() || !job?.id) return
  try {
    await uploadArtifactBytes(job.id, 'status.json', Buffer.from(JSON.stringify(job)), 'application/json')
    if (job.mode === 'direction-image' && job.directionImage?.file && Number.isSafeInteger(job.seed)) {
      if (!job.result?.files.includes(job.directionImage.file)) {
        const stageDir = resolve(job.directory, 'candidates', String(job.seed))
        const heroBytes = await readFile(resolve(stageDir, job.directionImage.file)).catch(() => null)
        if (heroBytes) await uploadArtifactBytes(job.id, job.directionImage.file, heroBytes, 'image/png')
      }
      const dirImgJson = await readFile(resolve(job.directory, 'direction-image.json')).catch(() => null)
      if (dirImgJson) await uploadArtifactBytes(job.id, 'direction-image.json', dirImgJson, 'application/json')
    }
    if (job.result?.files?.length && job.result.directory) {
      await uploadArtifactBytes(job.id, 'accepted.json', Buffer.from(JSON.stringify(job.result)), 'application/json')
      for (const file of job.result.files) {
        const bytes = await readFile(resolve(job.result.directory, file)).catch(() => null)
        if (bytes) await uploadArtifactBytes(job.id, file, bytes)
      }
    }
  } catch {
    // Storage persistence is best-effort and must never fail a completed render.
  }
}
