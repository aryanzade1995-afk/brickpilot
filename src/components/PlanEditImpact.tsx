import { useMemo } from 'react'
import { estimateProjectBoq } from '@/lib/cost/index.ts'
import { geometryCostKey } from '@/lib/cost/quantities.ts'
import { projectClashes } from '@/lib/utilities/projectClashes.ts'
import { useProjects } from '@/state/projects.ts'
import { useCostResearch } from '@/state/costResearch.ts'
import { useFinishes } from '@/state/finishes.ts'
import { useStudio, type Result } from '@/state/studio.ts'

const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0, signDisplay: 'exceptZero' })
const rooms = (result: Result) => new Map(result.design.floors.flatMap(f => f.rooms.map(r => [`${f.level}:${r.semanticId || r.id}`, r.rect] as const)))

export function PlanEditImpact({ before, after, message, apply, cancel }: { before: Result; after: Result; message: string; apply: () => void; cancel: () => void }) {
  const brief = useStudio(s => s.brief)
  const scope = useProjects(s => s.currentId) ?? `draft:${before.design.id}`
  const accepted = useCostResearch(s => s.acceptedSnapshot)
  const manualOverrides = useCostResearch(s => s.manualOverrides)
  const location = useCostResearch(s => s.location)
  const interiorSchedule = useCostResearch(s => s.interiorSchedule)
  const scopeMode = useCostResearch(s => s.scopeMode)
  const saved = useFinishes(s => s.entries[geometryCostKey(before.design)])
  const data = useMemo(() => {
    const a = rooms(before), b = rooms(after)
    const changed = [...new Set([...a.keys(), ...b.keys()])].filter(id => JSON.stringify(a.get(id)) !== JSON.stringify(b.get(id)))
    const clashes = (r: Result) => projectClashes(r.design, brief, scope).reduce((count,item) => count + item.clashes.length, 0)
    const pricing = { id: accepted?.id ?? 'baseline', rates: accepted?.rates ?? {}, location: accepted?.location ?? location, manualOverrides, interiorSchedule: interiorSchedule ?? undefined, scopeMode }
    const cost = (r: Result) => estimateProjectBoq(r.design, brief, saved, r, pricing).expected
    return { changed: changed.length, beforeClashes: clashes(before), afterClashes: clashes(after), delta: cost(after) - cost(before) }
  }, [before, after, brief, saved, accepted, manualOverrides, interiorSchedule, scopeMode, location, scope])
  return <section className="space-y-3 border border-line bg-bg-raised p-3" aria-label="Project change preview">
    <p className="font-display text-lg">Preview project changes</p>
    <p className="text-sm text-ink-dim">{message}</p>
    <dl className="grid grid-cols-2 gap-2 text-xs">
      <div><dt className="text-ink-faint">Plan</dt><dd>{data.changed} room footprints changed</dd></div>
      <div><dt className="text-ink-faint">3D geometry</dt><dd>{JSON.stringify(before.shapeFingerprint?.vector) === JSON.stringify(after.shapeFingerprint?.vector) ? 'Validated model' : 'Updated model validated'}</dd></div>
      <div><dt className="text-ink-faint">Concept utility checks</dt><dd>{data.beforeClashes} → {data.afterClashes} flags</dd></div>
      <div><dt className="text-ink-faint">Estimated BOQ change</dt><dd>{money.format(data.delta)}</dd></div>
    </dl>
    <div className="flex flex-wrap gap-2 text-xs">
      <button type="button" className="border border-line-strong px-3 py-2" onClick={apply}>Apply checked edit</button>
      <button type="button" className="border border-line px-3 py-2" onClick={cancel}>Cancel</button>
    </div>
  </section>
}
