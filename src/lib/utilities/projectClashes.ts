import type { Brief } from '../model/brief.ts'
import type { Design } from '../engine/types.ts'
import { detectClashes } from './clashes.ts'
import { withElectricalDesign } from './electricalDesign.ts'
import { defaultElectricalInputs, electricalInputsSchema } from './electricalInputs.ts'
import { utilityFloor } from './plan.ts'
import { readDrainageDrawing, resolveDrainageFloor } from './sharedDrainage.ts'

export function projectClashes(design: Design, brief: Brief, scope: string) {
  return design.floors.map(floor => {
    const source = utilityFloor(design, floor.level, brief)
    const key = `${scope}:floor:${floor.level}`
    const stored = readDrainageDrawing(key, source)
    let electrical = defaultElectricalInputs()
    try {
      const parsed = electricalInputsSchema.safeParse(JSON.parse(localStorage.getItem(`formstead.electrical-inputs.v1:${key}`) ?? 'null'))
      if (parsed.success) electrical = parsed.data
    } catch { /* Use default concept inputs if the store is unavailable. */ }
    const model = withElectricalDesign(resolveDrainageFloor(source, stored.drainage, stored.planning).model, electrical)
    return { floor, model, clashes: detectClashes(model) }
  })
}
