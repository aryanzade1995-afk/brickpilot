import { randomBytes } from 'node:crypto'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { projectReviewSchema, reviewAnchors, reviewCommentSchema } from '../src/lib/projectReview.ts'

const storage = resolve(process.env.PROJECT_REVIEW_DIR || fileURLToPath(new URL('../output/project-reviews/', import.meta.url)))
const token = () => randomBytes(32).toString('hex')
const send = (res, status, data) => {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' })
  res.end(JSON.stringify(data))
}

export async function handleProjectReview(req, res, readJson, directory = storage) {
  const path = new URL(req.url, 'http://local').pathname
  if (path !== '/api/project-reviews' && !path.startsWith('/api/project-reviews/')) return false
  if (path === '/api/project-reviews' && req.method === 'POST') {
    try {
      const review = projectReviewSchema.parse(await readJson(req, 250_000))
      const id = token()
      await mkdir(directory, { recursive: true })
      await writeFile(resolve(directory, `${id}.json`), JSON.stringify(review), { flag: 'wx' })
      send(res, 201, { path: `/share/project/${id}` })
    } catch {
      send(res, 400, { error: 'The review could not be created. Check that the saved version has a valid plan.' })
    }
    return true
  }

  const match = path.match(/^\/api\/project-reviews\/([a-f0-9]{64})(\/comments)?$/)
  if (!match) { send(res, 404, { error: 'Review not found.' }); return true }
  if (req.method !== (match[2] ? 'POST' : 'GET')) { send(res, 405, { error: 'This design snapshot is read-only.' }); return true }

  const id = match[1]
  const commentsDirectory = resolve(directory, id)
  let review
  try { review = projectReviewSchema.parse(JSON.parse(await readFile(resolve(directory, `${id}.json`), 'utf8'))) }
  catch { send(res, 404, { error: 'Review not found.' }); return true }

  const files = await readdir(commentsDirectory).catch(() => [])
  if (match[2]) {
    if (files.length >= 400) { send(res, 409, { error: 'This review has reached its comment limit.' }); return true }
    try {
      const fields = reviewCommentSchema.parse(await readJson(req, 12_000))
      if (!reviewAnchors(review).has(fields.anchor)) {
        send(res, 400, { error: 'Select a room or utility issue from this version.' })
        return true
      }
      const comment = { ...fields, date: new Date().toISOString(), id: token() }
      await mkdir(commentsDirectory, { recursive: true })
      await writeFile(resolve(commentsDirectory, `${comment.id}.json`), JSON.stringify(comment), { flag: 'wx' })
      send(res, 201, comment)
    } catch { send(res, 400, { error: 'Enter your name and a comment to continue.' }) }
    return true
  }

  const comments = (await Promise.all(files.filter(file => /^[0-9a-f]{64}\.json$/.test(file)).slice(0,400).map(async file => {
    try { return JSON.parse(await readFile(resolve(commentsDirectory, file), 'utf8')) }
    catch { return null }
  }))).filter(Boolean).sort((a,b) => a.date.localeCompare(b.date))
  send(res, 200, { review, comments })
  return true
}
