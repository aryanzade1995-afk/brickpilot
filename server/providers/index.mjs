import * as geminiWeb from './gemini-web.mjs'
import * as gemini from './gemini.mjs'
import * as mock from './mock.mjs'

const REGISTRY = { 'gemini-web': geminiWeb, gemini, mock }

export function providerName() {
  const name = (process.env.INTERIOR_PROVIDER || 'gemini-web').toLowerCase()
  return Object.hasOwn(REGISTRY, name) ? name : 'gemini-web'
}

export async function resolveProvider() {
  const configuredId = providerName()
  const provider = REGISTRY[configuredId]
  const health = await provider.healthy().catch(() => ({ reachable: false, note: 'health check failed' }))
  return { configuredId, activeId: health.reachable ? configuredId : 'unavailable',
    reachable: !!health.reachable, note: health.note || '', provider: health.reachable ? provider : null,
    usingMock: configuredId === 'mock' && !!health.reachable }
}

export async function generateInteriorWithFallback(job) {
  const selected = await resolveProvider()
  if (!selected.reachable || !selected.provider) throw new Error(selected.note || 'AI interior provider is unavailable.')
  return selected.provider.generateInterior(job)
}

/** Building renders try the configured provider order before the source-preview fallback. */
export async function generateBuildingWithFallback(job, registry = REGISTRY) {
  const attempts = []
  for (const activeId of ['gemini-web', 'mock']) {
    const provider = registry[activeId]
    try {
      const health = await provider.healthy()
      if (!health.reachable) throw new Error(health.note || 'offline')
      const result = await provider.generateBuilding(job)
      if (typeof result.imageBase64 !== 'string' || !result.imageBase64) throw new Error('No image returned')
      return {...result, provider:activeId, mock:activeId==='mock',
        meta:{...result.meta,provider:activeId,attempts}}
    } catch(error) {
      attempts.push({provider:activeId,reason:String(error?.message || error)})
    }
  }
  throw new Error('No building image or source preview available')
}

export async function buildingRenderHealth() {
  const health = await geminiWeb.healthy().catch(() => ({ reachable: false }))
  if (health.reachable) return {ok:true,reachable:true,configured:true,mock:false,provider:geminiWeb.id,note:''}
  return {ok:true,reachable:true,configured:false,mock:true,provider:'mock',
    note:'AI image providers are offline. Source previews remain available.'}
}
