import { translate as translateUi, useLanguage } from '@/lib/i18n/index.ts'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useStudio, type Result } from '@/state/studio.ts'
import { useFinishes } from '@/state/finishes.ts'
import { WorkspaceTabs } from '@/components/WorkspaceTabs.tsx'
import { estimateProjectBoq } from '@/lib/cost/index.ts'
import { geometryCostKey } from '@/lib/cost/quantities.ts'
import { parseSelection } from '@/lib/cost/specifications.ts'
import { cx } from '@/lib/cx.ts'
import type { Brief } from '@/lib/model/brief.ts'
import { selectionFromBrief, projectFinishBrief } from '@/lib/cost/briefSelections.ts'
import { COST_TABS, costTabId, quantitySignature } from '@/lib/cost/workspace.ts'
import { FinishComparison } from './finishes/FinishComparison.tsx'
import { Specifications } from './finishes/Specifications.tsx'
import { QuantitiesView, EstimateView } from './finishes/CostViews.tsx'
import { solarConfigurationSchema } from '@/lib/model/solar.ts'
import { useCostResearch } from '@/state/costResearch.ts'
import { useProjects } from '@/state/projects.ts'
import { projectClashes } from '@/lib/utilities/projectClashes.ts'

const costDelta = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0, signDisplay: 'exceptZero' })

export function FinishesCost() {
  useLanguage(s => s.language);

  const result = useStudio(s => s.result), run = useStudio(s => s.run)
  const brief = useStudio(s => s.brief), edit = useStudio(s => s.edit)
  useEffect(() => { if (!result) run() }, [result, run])
  return <FinishesCostView result={result} brief={brief} onBrief={next => edit(b => { b.finish = next.finish; b.specs = next.specs; b.solar = solarConfigurationSchema.parse(next.solar) })} />
}
export function FinishesCostView({ result, brief, onBrief }: { result: Pick<Result, 'design' | 'report'> & Partial<Result> | null; brief?: Brief; onBrief?: (brief: Brief) => void }) {
  useLanguage(s => s.language);

  const [localBrief, setLocal] = useState<Brief | null>(null), [params, setParams] = useSearchParams()
  const [compare, setCompare] = useState(false)
  const [reviewSpecs, setReviewSpecs] = useState(false)
  const [proposal, setProposal] = useState<{ key: string; before: Brief; after: Brief } | null>(null)
  const previewRef = useRef<HTMLElement>(null)
  const [previousPackage, setPreviousPackage] = useState<{key: string; previous: Brief; applied: Brief; kind: "package" | "specification"} | null>(null)
  const key = useMemo(() => result ? geometryCostKey(result.design) : '', [result])
  const saved = useFinishes(s => s.entries[key]), setSelection = useFinishes(s => s.setSelection)
  const noteQuantities = useFinishes(s => s.noteQuantities), updated = useFinishes(s => s.quantitiesUpdated)
  const pricingSnapshot = useCostResearch(s => s.acceptedSnapshot)
  const manualOverrides = useCostResearch(s => s.manualOverrides)
  const interiorSchedule = useCostResearch(s => s.interiorSchedule)
  const scopeMode = useCostResearch(s => s.scopeMode)
  const location = useCostResearch(s => s.location)
  const projectId = useProjects(s => s.currentId)
  const pricingContext = useMemo(() => ({
    id: pricingSnapshot?.id || 'baseline',
    location: pricingSnapshot?.location || location,
    rates: pricingSnapshot?.rates || {},
    manualOverrides,
    interiorSchedule: interiorSchedule || undefined,
    scopeMode,
  }), [pricingSnapshot, manualOverrides, interiorSchedule, scopeMode, location])
  const current = useMemo(() => {
    const source = brief ?? localBrief ?? result?.design.model.brief
    if (!source || !result) return null
    return projectFinishBrief(result.design, source, saved)
  }, [brief, localBrief, result, saved])
  const draft = proposal?.key === key && proposal.before === current ? proposal : null
  const packageUndo = previousPackage?.key === key && current?.finish === previousPackage.applied.finish &&
    JSON.stringify(current?.specs) === JSON.stringify(previousPackage.applied.specs) ? previousPackage.previous : null
  const cost = useMemo(() => result && current ? estimateProjectBoq(result.design, current, saved, result, pricingContext) : null, [result, current, saved, pricingContext])
  const preview = useMemo(() => {
    if (!draft || !result) return null
    const { design } = result
    const scope = projectId ?? `draft:${design.id}`
    const count = (brief: Brief) => projectClashes(design, brief, scope).reduce((total, floor) => total + floor.clashes.length, 0)
    const estimate = estimateProjectBoq(design, draft.after, selectionFromBrief(draft.after, design, saved, false), result, pricingContext)
    return { estimate, issuesBefore: count(draft.before), issuesAfter: count(draft.after) }
  }, [draft, result, saved, pricingContext, projectId])
  useEffect(() => { if (cost && result?.report.hardChecksPass) noteQuantities(quantitySignature(cost)) }, [cost, result, noteQuantities])
  const update = (next: Brief) => {
    if (!result) return
    // Keep browser-only allowance settings while saving the full catalogue in the Brief.
    setSelection(key, selectionFromBrief(next, result.design, saved, false))
    setLocal(next); onBrief?.(next)
  }
  const reviewChange = (next: Brief) => {
    if (!reviewSpecs || !current || JSON.stringify(current.solar) !== JSON.stringify(next.solar)) {
      update(next)
      return
    }
    setProposal({key,before:current,after:next})
    requestAnimationFrame(() => previewRef.current?.focus())
  }
  const tab = COST_TABS.find(t => costTabId(t) === params.get('tab')) ?? 'Specifications'
  const room = cost?.quantities.rooms.some(r => r.id === params.get('room')) ? params.get('room')! : undefined
  const setTab = (label: string) => { const next = new URLSearchParams(params); next.set('tab', costTabId(label)); setParams(next) }
  if (!result || !cost || !current) return <div className="mx-auto max-w-[1400px] px-6 py-8 md:px-10"><WorkspaceTabs /><p className="mt-8 text-sm text-ink-dim">{translateUi("Preparing your estimate…")}</p></div>
  if (!result.report.hardChecksPass) return <div className="mx-auto max-w-[1400px] px-6 py-8 md:px-10"><WorkspaceTabs /><h1 className="mt-8 font-display text-2xl">{translateUi("Finishes & Cost")}</h1><p className="mt-3 text-sm text-ink-dim">{translateUi("Choose a valid floor plan first. We’ll measure it and prepare the estimate here.")}</p><Link to="/workspace" className="mt-5 inline-block text-sm underline">{translateUi("Review your brief")}</Link></div>
  return <div className="mx-auto max-w-[1400px] px-5 py-8 md:px-10"><WorkspaceTabs />
    <header className="mt-6"><p className="label">{translateUi("Step 05 · Finishes & Cost")}</p><h1 className="mt-2 font-display text-3xl">{translateUi("The finishes for your home")}</h1><p className="mt-3 max-w-2xl text-sm leading-relaxed text-ink-dim">{translateUi("Choose finishes at your own pace. Quantities come from your plan; your estimate updates as you choose.")}</p><p className="mt-3 text-xs text-ink-faint">{translateUi(cost.label)}</p>{updated && <p role="status" className="mt-2 text-xs text-ink-dim">{translateUi("Updated after plan change")}</p>}</header>
    <nav aria-label={translateUi("Finishes & Cost sub-tabs")} className="mt-6 flex gap-1 overflow-x-auto border-b border-line pb-px">{COST_TABS.map((label, i) => <button type="button" key={label} aria-current={tab === label ? 'page' : undefined} onClick={() => setTab(label)} className={cx('flex flex-none items-center gap-2 border-b-2 px-3 py-2.5 font-mono text-[0.7rem] uppercase tracking-[0.1em]', tab === label ? 'border-accent text-accent' : 'border-transparent text-ink-faint hover:text-ink')}><span>06.{translateUi(i + 1)}</span>{translateUi(label)}</button>)}</nav>
    {tab === 'Specifications' && <div className="mt-4 flex flex-wrap gap-2">
      <label className="flex min-h-10 items-center gap-2 border border-line px-3 text-xs">
        <input type="checkbox" checked={reviewSpecs} onChange={e => { setReviewSpecs(e.target.checked); setProposal(null) }} /> Preview specification changes
      </label>
      {packageUndo && <button type="button" className="min-h-10 border border-line px-3 text-xs" onClick={() => {
        update({ ...current, finish: packageUndo.finish, specs: packageUndo.specs })
        setPreviousPackage(null)
      }}>Undo {previousPackage?.kind === 'package' ? 'package' : 'specification'} change</button>}
    </div>}
    {draft && preview && <section ref={previewRef} tabIndex={-1} aria-label="Specification change preview" className="mt-3 space-y-2 border border-line bg-bg-raised p-4">
      <h2 className="font-display text-lg">Preview specification change</h2>
      <p className="text-sm text-ink-dim">Same measured floor plan · Updated materials and fittings in 3D · Utility flags {preview.issuesBefore} → {preview.issuesAfter}</p>
      <p className="text-sm">Estimated BOQ change <strong>{costDelta.format(preview.estimate.expected-cost.expected)}</strong></p>
      <div className="flex gap-2 text-xs">
        <button className="min-h-10 border border-line-strong px-3" type="button" onClick={() => {
          setPreviousPackage({ key, previous: current, applied: draft.after, kind: 'specification' })
          update(draft.after)
          setProposal(null)
        }}>Apply specification change</button>
        <button className="min-h-10 border border-line px-3" type="button" onClick={() => setProposal(null)}>Cancel</button>
      </div>
    </section>}
    <div className="mt-7">{tab === 'Specifications' ? <Specifications solarContext={result ?? undefined} brief={current} cost={cost} design={result.design} room={room} onRoom={id => { const next = new URLSearchParams(params); if (id) next.set('room', id); else next.delete('room'); setParams(next) }} onBrief={reviewChange} /> : tab === 'Quantities' ? <QuantitiesView cost={cost} /> : <EstimateView cost={cost} onAllowances={change => setSelection(key, parseSelection({ ...cost.selection, ...change }))} />}</div>
    <section className="mt-6 space-y-4 border border-line p-4">
      <div className="flex flex-wrap gap-2">
        <button type="button" aria-expanded={compare} className="min-h-11 border border-line px-3 text-sm" onClick={() => setCompare(!compare)}>{compare ? 'Close finish comparison' : 'Compare finish packages'}</button>
        {packageUndo && tab !== 'Specifications' && <button type="button" className="min-h-11 border border-line px-3 text-sm" onClick={() => { update({ ...current, finish: packageUndo.finish, specs: packageUndo.specs }); setPreviousPackage(null) }}>Undo {previousPackage?.kind === 'package' ? 'package' : 'specification'} change</button>}
      </div>
      {compare && <FinishComparison result={result} brief={current} current={cost} saved={saved} pricing={pricingContext}
        onApply={next => { setPreviousPackage({ key, previous: current, applied: next, kind: 'package' }); update(next) }} />}
    </section>
    <footer className="mt-10 flex flex-wrap justify-between gap-4 border-t border-line pt-5 text-sm"><Link to="/workspace/massing" className="text-ink-dim underline">{translateUi("Back to 3D Massing")}</Link><Link to="/workspace/interior" className="underline">{translateUi("Continue to AI Interior →")}</Link></footer>
  </div>
}
