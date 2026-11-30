import type { Point } from '../geometry.ts'
import { detectClashes, type Clash } from './clashes.ts'
import type { UtilityFloor } from './plan.ts'
import { electricalPathAllowed } from './electrical.ts'
import { utilityObstacles } from './routing.ts'
import { planningGeometryKey, planningSchema, type UtilityPlanning } from './planning.ts'

/** A same-room orthogonal detour with preserved endpoints. Candidates are
 * rebuilt through the editor's normal planning pipeline and checked again. */
export function previewClashDetour(source: UtilityFloor, model: UtilityFloor, input: UtilityPlanning, issue: Clash,
  checks: Clash[], evaluate: (next: UtilityPlanning) => UtilityFloor) {
  if (issue.certainty !== "concept-model") return null
  const originalChecks = new Map(checks.map(check => [check.id, check]))
  const obstacles = utilityObstacles(model.floor)
  const severity = { low: 0, medium: 1, high: 2 }
  for (const id of [issue.itemA, issue.itemB]) {
    const run = model.utilities.find(item => item.id === id)
    if (!run || run.layer === 'drainage' || run.layer === 'fire_alarm') continue
    const baseRun = source.utilities.find(item => item.id === id)
    const groupId = input.runs.find(item => item.id === id)?.groupId ?? (run.layer === 'electrical'
      ? baseRun?.layer === 'electrical' ? baseRun.circuitId : undefined
      : run.networkId)
    if (!groupId) continue
    const from = model.symbols.find(item => item.id === run.fromSymbolId)
    const to = model.symbols.find(item => item.id === run.toSymbolId)
    const room = model.floor.rooms.find(item => item.id === run.roomId)
    if (!from || !to || !room || room.outdoor || !from.roomIds.includes(room.id) || !to.roomIds.includes(room.id)) continue
    const a = from.position, b = to.position, rect = room.rect
    const inside = (p: Point) => p.x >= rect.x && p.x <= rect.x+rect.w && p.y >= rect.y && p.y <= rect.y+rect.h
    const detours = [[a,{x:a.x,y:b.y},b], [a,{x:b.x,y:a.y},b]]
    for (const offset of [-450,450,-750,750]) {
      const x = (a.x+b.x)/2+offset, y = (a.y+b.y)/2+offset
      detours.push([a,{x,y:a.y},{x,y:b.y},b], [a,{x:a.x,y},{x:b.x,y},b])
    }
    for (const raw of detours) {
      const path = raw.filter((p,i) => !i || p.x !== raw[i-1].x || p.y !== raw[i-1].y)
      if (path.length < 3 || !path.every(inside) || !electricalPathAllowed(path, model.floor, obstacles) || JSON.stringify(path) === JSON.stringify(run.path)) continue
      const parsed = planningSchema.safeParse({
        ...input, sourcePlanId: source.sourcePlanId, geometryKey: planningGeometryKey(source),
        removedRunIds: [...new Set([...input.removedRunIds, id])],
        runs: [...input.runs.filter(item => item.id !== id), {id, layer:run.layer,
          groupId,from:from.id,to:to.id,path}],
      })
      if (!parsed.success) continue
      const revised = evaluate(parsed.data)
      const updated = revised.utilities.find(item => item.id === id)
      if (!updated || JSON.stringify(updated.path) !== JSON.stringify(path)) continue
      const after = detectClashes(revised)
      if (!after.some(check => {
        const previous = originalChecks.get(check.id)
        return check.id === issue.id || !previous || severity[check.severity] > severity[previous.severity] ||
          (check.distance !== null && previous.distance !== null && check.distance < previous.distance - 1)
      })) return { input: parsed.data, path, id, remaining: after.length }
    }
  }
  return null
}
