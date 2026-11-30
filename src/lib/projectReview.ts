import { z } from 'zod'

const title = z.string().trim().min(1).max(200)
const key = z.string().min(1).max(250)
const file = (ext: string) => z.string().regex(new RegExp(`^/api/villas/[0-9a-f-]{36}/files/[a-zA-Z0-9_.-]+\\.${ext}(?:\\?roof=[a-zA-Z0-9_-]+)?$`))
const room = z.object({ id: key, name: title, x: z.number(), y: z.number(), w: z.number().positive(), h: z.number().positive(), areaSqm: z.number().nonnegative() })
const point = z.object({ x: z.number(), y: z.number() })
const utility = z.object({ id: key, level: z.number().int(), layer: z.enum(["electrical","water_supply","drainage","fire_alarm"]), label: title, path: z.array(point).min(2).max(100) })
const floor = z.object({ level: z.number().int(), name: title, rooms: z.array(room).max(160) })

export const projectReviewSchema = z.strictObject({
  project: title, revision: title, date: z.iso.datetime(),
  plot: z.object({ widthM: z.number().positive(), depthM: z.number().positive() }),
  floors: z.array(floor).min(1).max(20),
  estimatedCost: z.number().nonnegative(), rateVersion: title,
  hero: file('(?:png|jpg|jpeg|webp)').optional(), model: file('glb').optional(),
  issues: z.array(z.object({ id: key, level: z.number().int(), label: title, room: title.optional(), x: z.number(), y: z.number(), routeIds: z.array(key).max(2).optional() })).max(150),
  routes: z.array(utility).max(180).optional(),
  totalIssues: z.number().int().nonnegative(),
})

export const reviewCommentSchema = z.strictObject({
  anchor: z.string().min(1).max(300),
  name: z.string().trim().min(1).max(80),
  message: z.string().trim().min(1).max(1600),
})

export type ProjectReview = z.infer<typeof projectReviewSchema>
export type ReviewComment = z.infer<typeof reviewCommentSchema> & { id: string; date: string }
export const roomAnchor = (level: number, id: string) => `room:${level}:${id}`
export const routeAnchor = (level: number, id: string) => `route:${level}:${id}`
export const issueAnchor = (level: number, id: string) => `issue:${level}:${id}`

export function reviewAnchors(review: ProjectReview) {
  return new Set(['project', ...review.floors.flatMap(f => f.rooms.map(r => roomAnchor(f.level, r.id))),
    ...review.issues.map(issue => issueAnchor(issue.level, issue.id)),
    ...(review.routes ?? []).map(route => routeAnchor(route.level, route.id))])
}
