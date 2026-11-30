import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { handleProjectReview } from '../server/project-reviews.mjs'

test('saved design reviews keep an immutable snapshot and validate comment anchors', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'formstead-project-review-'))
  const server = createServer((req, res) => handleProjectReview(req, res, async request => {
    const chunks = []
    for await (const chunk of request) chunks.push(chunk)
    return JSON.parse(Buffer.concat(chunks).toString())
  }, directory))
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const root = `http://127.0.0.1:${server.address().port}/api/project-reviews`
  const model = '/api/villas/404b8453-156b-4285-b8c5-4d96d70d435d/files/house.glb?roof=coastal-v2'
  const review = {
    project: 'East garden villa', revision: 'Larger kitchen', date: new Date().toISOString(),
    plot: { widthM: 15, depthM: 20 },
    floors: [{level: 0, name: 'Ground floor', rooms: [{id:'kitchen', name:'Kitchen', x:0, y:0, w:3200, h:4000, areaSqm:12.8}]}],
    estimatedCost: 4810000, rateVersion: 'Pune 2026',
    model, hero: model.replace('.glb','.png'),
    routes: [{id:'plumbing-run', level:0, layer:'water_supply', label:'Kitchen cold water', path:[{x:2400,y:1750},{x:3000,y:1750}]}],
    issues: [{ id: 'pipe-crossing', level: 0, label: 'Pipe crossing', x: 2400, y: 1750, routeIds:['plumbing-run'] }], totalIssues: 1,
  }
  const post = (url, data, method='POST') => fetch(url, { method, headers: {'content-type':'application/json'}, body:JSON.stringify(data) })
  try {
    assert.equal((await post(root, {...review, model:'https://external.example/model.glb'})).status, 400)
    const created = await post(root, review)
    assert.equal(created.status, 201)
    const {path} = await created.json()
    assert.match(path, /^\/share\/project\/[0-9a-f]{64}$/)
    const endpoint = root + '/' + path.split('/').at(-1)
    assert.equal((await post(endpoint, {...review, estimatedCost: 1}, 'PUT')).status, 405)
    assert.equal((await post(endpoint+'/comments', {anchor:'room:0:extra', name:'Reviewer', message:'Hello'})).status, 400)
    for (const anchor of ['room:0:kitchen','issue:0:pipe-crossing','route:0:plumbing-run'])
      assert.equal((await post(endpoint+'/comments', {anchor, name:'Reviewer', message:'Check dimensions'})).status, 201)
    const saved = await (await fetch(endpoint)).json()
    assert.deepEqual(saved.review, review)
    assert.deepEqual(new Set(saved.comments.map(c=>c.anchor)), new Set(['room:0:kitchen','issue:0:pipe-crossing','route:0:plumbing-run']))
  } finally {
    await new Promise(resolve => server.close(resolve))
    await rm(directory, { recursive:true, force:true })
  }
})
