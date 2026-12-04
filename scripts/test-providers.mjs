import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import test from 'node:test'
import { analyzeInspiration, generateInterior, generateBuilding, healthy } from '../server/providers/gemini-web.mjs'
import { generateInteriorWithFallback, generateBuildingWithFallback, resolveProvider } from '../server/providers/index.mjs'

async function localServer(handler) {
  const server = createServer(handler)
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  return { url: `http://127.0.0.1:${server.address().port}`,
    close: () => new Promise((resolve) => server.close(resolve)) }
}

test('Gemini Web bridge analyzes an image and creates an interior with portable bytes', async () => {
  const requests = []
  const upstream = await localServer(async (req, res) => {
    let input = ''
    for await (const chunk of req) input += chunk
    requests.push({ path: req.url, input: input ? JSON.parse(input) : null })
    res.setHeader('content-type', 'application/json')
    if (req.url === '/openai/v1/models')
      return res.end(JSON.stringify({ data: [{ id: 'gemini-flash' }] }))
    if (req.url === '/openai/v1/chat/completions') {
      const prompt = requests.at(-1).input.messages[0].content[0].text
      return res.end(JSON.stringify({ choices: [{ message: { content: prompt.includes('Classify')
        ? '```json\n{"styleFamily":"modern-indian","roofDesign":"flat"}\n```'
        : 'Two windows on the left wall and one door behind the camera.' } }] }))
    }
    if (req.url === '/openai/v1/images/generations')
      return res.end(JSON.stringify({ data: [{ b64_json: Buffer.from('image').toString('base64') }] }))
    res.writeHead(404).end('{}')
  })
  const old = process.env.GEMINI_WEB_URL
  process.env.GEMINI_WEB_URL = upstream.url
  try {
    assert.equal((await healthy()).reachable, true)
    assert.deepEqual(await analyzeInspiration({ imageBase64: 'aW1hZ2U=', mimeType: 'image/png', prompt: 'Classify this villa' }),
      { styleFamily: 'modern-indian', roofDesign: 'flat' })
    const result = await generateInterior({ beauty: 'aW1hZ2U=', edge: 'ZWRnZQ==', positive: 'Furnished room', negative: 'extra windows' })
    assert.equal(result.imageBase64, Buffer.from('image').toString('base64'))
    assert.equal(result.meta.provider, 'gemini-web')
    const chat = requests.filter((entry) => entry.path === '/openai/v1/chat/completions')
    assert.equal(chat.length, 2)
    assert.ok(chat[0].input.messages[0].content[1].image_url.url.startsWith('data:image/png;base64,'))
    assert.ok(requests.at(-1).input.prompt.includes('Two windows on the left wall'))
    const building = await generateBuilding({beauty:'aW1hZ2U=',edge:'ZWRnZQ==',positive:'Photoreal villa',params:{seed:117}})
    assert.equal(building.meta.provider,'gemini-web')
    assert.equal(building.meta.seed,117)
    assert.match(requests.at(-1).input.prompt,/Keep the roof terrace clear/)
    assert.match(requests.at(-1).input.prompt,/Two windows on the left wall/)

  } finally {
    if (old === undefined) delete process.env.GEMINI_WEB_URL
    else process.env.GEMINI_WEB_URL = old
    await upstream.close()
  }
})

test('an offline bridge reports AI interiors as unavailable', async t => {
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('offline') })
  const previous = process.env.INTERIOR_PROVIDER
  process.env.INTERIOR_PROVIDER = 'gemini-web'
  try {
    const selected = await resolveProvider()
    assert.equal(selected.activeId, 'unavailable')
    assert.equal(selected.reachable, false)
    assert.equal(selected.usingMock, false)
    await assert.rejects(generateInteriorWithFallback({ beauty: 'aW1hZ2U=' }))
  } finally {
    if (previous === undefined) delete process.env.INTERIOR_PROVIDER
    else process.env.INTERIOR_PROVIDER = previous
  }
})

const ORDER = ['gemini-web','mock']
for (const scenario of ['primary','primary-error','offline','empty-image']) {
  test(`building provider order and truthful provenance: ${scenario}`,async()=>{
    const calls = []
    const registry = Object.fromEntries(ORDER.map(id=>[id,{
      healthy:async()=>{calls.push(id+':health');return {reachable:scenario !== 'offline' || id==='mock',note:'offline'}},
      generateBuilding:async(job)=>{calls.push(id+':image');assert.equal(job.params.seed,117)
        if(id==='gemini-web'&&scenario==='primary-error') throw new Error('image failed')
        return {imageBase64:scenario==='empty-image'&&id!=='mock'?'':job.beauty,mimeType:'image/png',meta:{provider:'wrong'}}
      }
    }]))
    const result = await generateBuildingWithFallback({beauty:'aW1hZ2U=',params:{seed:117}},registry)
    const provider = scenario==='primary'?'gemini-web':'mock'
    assert.equal(result.provider,provider)
    assert.equal(result.meta.provider,provider)
    assert.equal(result.mock,provider==='mock')
    assert.equal(result.imageBase64,'aW1hZ2U=')
    assert.deepEqual(calls.filter(c=>c.endsWith(':health')),ORDER.slice(0,ORDER.indexOf(provider)+1).map(x=>x+':health'))
    assert.equal(result.meta.attempts.length,ORDER.indexOf(provider))
  })
}
