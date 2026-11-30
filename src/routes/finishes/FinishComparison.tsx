import { useMemo, useState } from 'react'
import { estimateProjectBoq, type CostEstimate } from '@/lib/cost/index.ts'
import { selectionFromBrief } from '@/lib/cost/briefSelections.ts'
import { resolveSpecification, specsCatalogue, rateBook } from '@/lib/cost/catalogue.ts'
import type { Brief } from '@/lib/model/brief.ts'
import type { Result } from '@/state/studio.ts'

const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })
const packages = { basic: 'Simple', mid: 'Standard', premium: 'Refined' } as const

function lineTotals(estimate: CostEstimate, key: (line: CostEstimate['boq'][number]) => string) {
  const totals = new Map<string, number>()
  for (const line of estimate.boq) {
    const id = key(line)
    totals.set(id, (totals.get(id) ?? 0) + line.amount)
  }
  return totals
}

export function FinishComparison({result, brief, current, pricing, saved, onApply}: {
  result: Pick<Result, 'design' | 'report'> & Partial<Result>; brief: Brief; current: CostEstimate
  pricing: Parameters<typeof estimateProjectBoq>[4]; saved: unknown; onApply: (brief: Brief) => void
}) {
  const [preset, setPreset] = useState<Brief['finish']>(brief.finish === 'premium' ? 'mid' : 'premium')
  const candidate = useMemo(() => {
    const itemIds = new Set(specsCatalogue.items.filter(item => ["flooring", "painting", "false-ceiling", "doors", "windows-glass-grills", "railings-gates", "roof-exterior"].includes(item.group) && item.level !== "auto").map(item => item.id))
    const overrides = Object.fromEntries(Object.entries(brief.specs.overrides).filter(([key]) => !itemIds.has(key.split('@')[0])))
    const next = { ...brief, finish: preset, specs: { ...brief.specs, overrides } }
    for (const item of specsCatalogue.items) {
      if (itemIds.has(item.id) || item.level === 'auto') continue
      const currentOption = resolveSpecification(brief, item.id)
      if (currentOption.id !== resolveSpecification(next, item.id).id) overrides[item.id] = currentOption.id
    }
    return next
  }, [brief, preset])
  const next = useMemo(() => estimateProjectBoq(result.design, candidate, selectionFromBrief(candidate, result.design, saved, false), result, pricing), [result, candidate, saved, pricing])
  const roomTotals = lineTotals(current, line => line.roomId || 'Whole house')
  const nextRoomTotals = lineTotals(next, line => line.roomId || 'Whole house')
  const roomName = new Map(current.quantities.rooms.map(room => [room.id, room.name]))
  const roomChanges = [...new Set([...roomTotals.keys(), ...nextRoomTotals.keys()])].map(id => ({
    label: roomName.get(id) ?? id,
    amount: (nextRoomTotals.get(id) ?? 0) - (roomTotals.get(id) ?? 0),
  })).filter(item => Math.abs(item.amount) >= 1).sort((a,b) => Math.abs(b.amount) - Math.abs(a.amount))
  const trades = [...new Set([...current.tradeTotals, ...next.tradeTotals].map(row => row.trade))]
  const location = next.pricingContext?.location
  const currentLines = new Map(current.boq.map(line => [line.id, line]))
  const notableRates = next.boq.filter(line => Math.abs(line.amount - (currentLines.get(line.id)?.amount ?? 0)) >= 1)
    .sort((a,b) => Math.abs(b.amount - (currentLines.get(b.id)?.amount ?? 0)) - Math.abs(a.amount - (currentLines.get(a.id)?.amount ?? 0))).slice(0,6)
  return <section className="space-y-4">
    <div className="flex flex-wrap items-center gap-3">
      <label className="text-sm">Alternative finish package <select value={preset} onChange={event => setPreset(event.target.value as Brief['finish'])} className="ml-2 min-h-11 border border-line bg-bg px-3">
        {Object.entries(packages).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select></label>
      <button type="button" className="min-h-11 border border-line px-3 text-sm" onClick={() => onApply(candidate)}>Apply this package</button>
    </div>
    <p className="text-xs text-ink-dim">The alternative uses package defaults for surface finishes, doors, windows and railings. Both estimates use the same plan and utility selections.</p>
    <div className="grid gap-3 sm:grid-cols-3">{[['Current selections',current.expected],[packages[preset],next.expected],['Estimated difference',next.expected-current.expected]].map(([label, value]) => <div key={label} className="border border-line p-3"><h3 className="text-xs text-ink-dim">{label}</h3><p className="mt-1 font-display text-xl">{money.format(Number(value))}</p></div>)}</div>
    <p className="text-xs text-ink-dim">{next.pricingContext?.researchedCount ? location?.city ?? rateBook.settings.city : rateBook.settings.city} · {next.pricingContext?.date || rateBook.settings.date} · {next.pricingContext?.baselineCount ?? next.boq.length} baseline lines · {next.pricingContext?.researchedCount ?? 0} researched · {next.pricingContext?.manualCount ?? 0} manual</p>
    <div className="overflow-x-auto"><table className="w-full min-w-[26rem] text-sm"><thead><tr className="text-left"><th className="p-2">Trade</th><th>Current</th><th>Alternative</th></tr></thead><tbody>{trades.map(trade => <tr key={trade} className="border-t border-line"><th className="p-2 text-left font-normal">{trade}</th><td>{money.format(current.tradeTotals.find(row=>row.trade===trade)?.amount ?? 0)}</td><td>{money.format(next.tradeTotals.find(row=>row.trade===trade)?.amount ?? 0)}</td></tr>)}</tbody></table></div>
    <div><h3 className="font-medium">Largest room and whole-house differences</h3>{roomChanges.length ? <ul className="mt-2 space-y-1 text-sm">{roomChanges.slice(0,8).map(({label,amount},i) => <li key={i} className="flex justify-between gap-4"><span>{label}</span><span>{money.format(amount)}</span></li>)}</ul> : <p className="mt-1 text-sm text-ink-dim">Both selections have the same priced scope.</p>}</div>
    <details className="text-xs text-ink-dim"><summary className="cursor-pointer">Rate sources and assumptions</summary>
      <ul className="mt-2 space-y-1">{next.sources.map(source => <li key={source}>{source}</li>)}</ul>
      {notableRates.length > 0 && <ul className="mt-2 divide-y divide-line border-t border-line">{notableRates.map(line => <li key={line.id} className="py-2">
        <span className="font-medium text-ink">{line.label}</span> · {line.rateSource || 'Baseline allowance'}{line.provenance ? ` · ${line.provenance}` : ''}
      </li>)}</ul>}
      <p className="mt-2">Alternative estimate range {money.format(next.total.low)}–{money.format(next.total.high)}.</p>
    </details>
  </section>
}
