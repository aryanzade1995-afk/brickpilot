import { useMemo, useState } from 'react'
import { FloorDrawing } from '@/lib/draw/FloorDrawing.tsx'
import { rectUnionArea } from '@/lib/geometry.ts'
import { estimateProjectBoq } from '@/lib/cost/index.ts'
import { detectClashes } from '@/lib/utilities/clashes.ts'
import { utilityFloor } from '@/lib/utilities/plan.ts'
import type { Design } from '@/lib/engine/types.ts'

const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })
const area = (value: number) => `${value.toFixed(1)} m²`
type Option = { label: string; design: Design }
const roomKey = (room: { semanticId: string; id: string }) => room.semanticId || room.id

function measures(design: Design) {
  return {
    cost: estimateProjectBoq(design),
    garden: rectUnionArea((design.siteFeatures ?? []).filter(feature => feature.kind === 'lawn').map(feature => feature.rect)) / 1e6,
    parking: (design.siteFeatures ?? []).filter(feature => feature.kind === 'parking').length ||
      design.floors.flatMap(floor => floor.rooms).filter(room => room.id === 'parking').length,
    issues: design.floors.reduce((sum, floor) => sum + detectClashes(utilityFloor(design, floor.level)).length, 0),
  }
}

export function DirectionComparison({ options }: { options: [Option, Option] }) {
  const [requested, setFloor] = useState(0)
  const levels = [...new Set(options.flatMap(option => option.design.floors.map(floor => floor.level)))].sort((a, b) => a - b)
  const level = levels.includes(requested) ? requested : levels[0]
  const [a, b] = options
  const values = useMemo(() => [measures(a.design), measures(b.design)], [a.design, b.design])
  const floors = options.map(option => option.design.floors.find(floor => floor.level === level))
  const rooms = floors.map(floor => new Map(floor?.rooms.filter(room => !room.outdoor).map(room => [roomKey(room), room])))
  const keys = [...new Set(rooms.flatMap(map => [...map.keys()]))]
  const changed = keys.filter(key => JSON.stringify(rooms[0].get(key)?.rect) !== JSON.stringify(rooms[1].get(key)?.rect))
  const trades = [...new Set(values.flatMap(value => value.cost.tradeTotals.map(row => row.trade)))]
  return <section aria-labelledby="direction-comparison" className="mt-6 space-y-4 border border-line bg-bg px-4 py-5 sm:p-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 id="direction-comparison" tabIndex={-1} className="font-display text-2xl">Compare directions</h2>
      <label className="text-sm">Floor <select className="ml-2 min-h-11 border border-line bg-bg px-3" value={level} onChange={e => setFloor(Number(e.target.value))}>
        {levels.map(floor => <option key={floor} value={floor}>{floor === 0 ? 'Ground floor' : `Floor ${floor}`}</option>)}
      </select></label>
    </div>
    <p className="text-xs text-ink-dim">Same plot scale and orientation. Outlines mark rooms that moved, changed size, or appear in only one plan.</p>
    <div className="grid gap-3 sm:grid-cols-2">
      {options.map((option, i) => <figure key={i} className="border border-line">
        <figcaption className="border-b border-line p-3 font-medium">{option.label}</figcaption>
        <div className="aspect-square">
          {floors[i] ? <FloorDrawing floor={floors[i]!} model={option.design.model} theme="paper" showDimensions={false}
            siteFeatures={option.design.siteFeatures} comparedRooms={changed.map(key => rooms[i].get(key)?.id).filter((id): id is string => !!id)} />
            : <p className="p-4 text-sm text-ink-dim">This floor is absent from the plan.</p>}
        </div>
      </figure>)}
    </div>
    <div className="overflow-x-auto"><table className="w-full min-w-[26rem] text-sm">
      <thead className="text-left text-ink-dim"><tr><th className="p-2">Project measure</th><th className="p-2">{a.label}</th><th className="p-2">{b.label}</th></tr></thead>
      <tbody>{[
        ['Planned lawn area', ...values.map(value => area(value.garden))],
        ['Parking areas', ...values.map(value => value.parking)],
        ['Utility issues for review', ...values.map(value => value.issues)],
        ['Concept estimate', ...values.map(value => money.format(value.cost.expected))],
        ...trades.map(trade => [trade, ...values.map(value => money.format(value.cost.tradeTotals.find(row => row.trade === trade)?.amount ?? 0))]),
      ].map(([label, left, right]) => <tr className="border-t border-line" key={label}><th className="p-2 text-left font-normal">{label}</th><td className="p-2">{left}</td><td className="p-2">{right}</td></tr>)}</tbody>
    </table></div>
    <details><summary className="cursor-pointer text-sm font-medium">Room sizes on this floor</summary>
      <dl className="mt-2 grid gap-2 sm:grid-cols-2">{keys.map(key => <div key={key} className="border-t border-line py-2 text-xs">
        <dt className="font-medium">{rooms[0].get(key)?.name ?? rooms[1].get(key)?.name}</dt>
        <dd>{rooms[0].has(key) ? area(rooms[0].get(key)!.area) : '—'} / {rooms[1].has(key) ? area(rooms[1].get(key)!.area) : '—'}</dd>
      </div>)}</dl>
    </details>
  </section>
}
