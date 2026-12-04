import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {deflateSync} from 'node:zlib'
import {generateVillaVisualizations,validImage,validateVillaReference,VISUALIZATION_LIMITS} from '../server/villa-visualizations.mjs'
import {generateVillaView as geminiView} from '../server/providers/gemini-web.mjs'
import {readVisualizationPair,visualizationSourceId} from '../src/lib/render/villaVisualizations.ts'

// Tiny synthetic PNG fixtures used solely for protocol tests, never as app images.
function png(v){const chunk=(type,data)=>{const b=Buffer.alloc(data.length+12);b.writeUInt32BE(data.length);b.write(type,4);data.copy(b,8);
  let crc=0xffffffff;for(const byte of b.subarray(4,-4)){crc^=byte;for(let i=0;i<8;i++)crc=(crc&1)?0xedb88320^(crc>>>1):crc>>>1}b.writeUInt32BE((crc^0xffffffff)>>>0,b.length-4);return b}
  const h=Buffer.alloc(13);h.writeUInt32BE(2);h.writeUInt32BE(2,4);h[8]=8;h[9]=2
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',h),chunk('IDAT',deflateSync(Buffer.from([0,v,v,v,v,v,v,0,v,v,v,v,v,v]))),chunk('IEND',Buffer.alloc(0))]).toString('base64')}
const first=png(60),second=png(140),output=(imageBase64=first)=>({imageBase64,mimeType:'image/png'})
const reference={sourceId:'plan-A|blender|41',source:'blender',seed:41,views:[{view:'front',beauty:first,edge:second}]}
const limits={...VISUALIZATION_LIMITS,geminiTimeoutMs:25}

test('Gemini edits the direct capture and receives the original seed', async () => {
  const calls = []
  const registry = {gemini:{generateVillaView:async job => { calls.push(job); return output(job.beauty) }}}
  const result = await generateVillaVisualizations(reference, {registry, limits})
  assert.equal(calls.length, 1)
  assert.equal(calls[0].beauty, first)
  assert.equal(calls[0].params.seed, 41)
  assert.match(calls[0].positive, /authoritative completed 3D villa/)
  assert.deepEqual(readVisualizationPair(result, reference.sourceId), result)
})
for (const cause of ['authentication', 'network', 'empty', 'invalid', 'timeout']) {
  test(`${cause}: unavailable AI image leaves the original 3D model ready`, async () => {
    const registry = {gemini:{generateVillaView:async () => {
      if (cause === 'timeout') return new Promise(() => {})
      if (cause === 'empty') return output('')
      if (cause === 'invalid') return output(first.slice(0, -12))
      throw new Error(cause)
    }}}
    await assert.rejects(generateVillaVisualizations(reference, {registry, limits}), /Your 3D model is ready/)
  })
}
test('client cancellation stops the request before calling the provider', async () => {
  const controller = new AbortController()
  controller.abort()
  const registry = {gemini:{generateVillaView:() => assert.fail('provider ran after cancellation')}}
  await assert.rejects(generateVillaVisualizations(reference, {registry, limits, signal:controller.signal}), {name:'AbortError'})
})
test('reject corrupt containers, duplicate/missing views and stale responses',()=>{
  assert.ok(validImage(first,'image/png'));assert.ok(!validImage(first.slice(0,-12),'image/png'))
  assert.ok(!validImage(first,'image/jpeg'));assert.ok(!validImage('abcd','image/png'))
  const corrupt=Buffer.from(first,'base64');corrupt[45]^=1;assert.ok(!validImage(corrupt.toString('base64'),'image/png'))
  assert.throws(()=>validateVillaReference({...reference,views:[reference.views[0],reference.views[0]]}))
  assert.throws(()=>readVisualizationPair({sourceId:'old',images:[]},reference.sourceId))
  assert.throws(()=>validateVillaReference({...reference,source:'study'}),'the study model is no longer a visualization source')
  assert.notEqual(visualizationSourceId('A','blender',41),visualizationSourceId('A','blender',42))
  assert.notEqual(visualizationSourceId('A','blender',41,'old.glb'),visualizationSourceId('A','blender',41,'new.glb'))
})
test('Gemini receives both real renders in a direct edit rather than generating from a description',async t=>{
  const requests=[]
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    requests.push({url:String(url),options})
    if(String(url).endsWith('/models'))return Response.json({data:[{id:'gemini-pro'}]})
    assert.ok(String(url).endsWith('/chat/completions'))
    return Response.json({choices:[{message:{content:`![villa](data:image/png;base64,${first})`}}]})
  })
  const img=await geminiView({beauty:first,otherBeauty:second,positive:'edit actual model',signal:new AbortController().signal})
  assert.equal(img.imageBase64,first)
  const payload=JSON.parse(requests.at(-1).options.body),parts=payload.messages[0].content
  assert.equal(parts.filter(p=>p.type==='image_url').length,2)
  assert.equal(parts[1].image_url.url,`data:image/png;base64,${first}`)
  assert.ok(!requests.some(r=>r.url.includes('images/generations')))
})
test('the AI visualization lives at the bottom of 3D Massing: only the generated image is shown, no Blender villa viewer and no Render tab',async()=>{
  const part=await readFile(new URL('../src/components/AiVisualization.tsx',import.meta.url),'utf8')
  const massing=await readFile(new URL('../src/routes/Massing.tsx',import.meta.url),'utf8')
  const tabs=await readFile(new URL('../src/components/WorkspaceTabs.tsx',import.meta.url),'utf8')
  assert.match(part,/Generate AI Visualization/);assert.match(part,/VillaVisualizationViewport/);assert.match(part,/opacity-0/)
  assert.doesNotMatch(part,/Your Blender villa|Study Model|study model|'study'/);assert.doesNotMatch(part,/runJobs|probeHealth|REF_KEYS|Docker|Cookie|switching/i)
  assert.match(massing,/<AiVisualization design=\{result\.design\} \/>/);assert.doesNotMatch(tabs,/workspace\/render/)
})
