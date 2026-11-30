import { useSocialImpact } from './socialImpact.ts'
import { parseImpact, type ImpactDocument } from '../lib/impact/schema.ts'
import { create } from 'zustand'
import { useWaterIntelligence } from './waterIntelligence.ts'
import { parseWaterConfig, type WaterConfig } from '../lib/water/schema.ts'
import {useReference} from './reference.ts'
import {parseReferenceDocument,type ReferenceDocument} from '../lib/reference/schema.ts'
import { parseStoredBrief, type Brief } from '@/lib/model/brief.ts'
import { generateFacadeVariation } from '@/lib/engine/facade/variations.ts'
import { isModernStyle } from '@/lib/model/facadeDesign.ts'
import type { LayoutDoc } from '@/lib/plan/layout.ts'
import { parseLayout } from '@/lib/plan/parse.ts'
import type { ExistingStructure } from '@/lib/engine/planner/types.ts'
import { geometryCostKey } from '@/lib/cost/quantities.ts'
import { useFinishes } from '@/state/finishes.ts'
import { parsePinned, serializePinned, useStudio, type PinnedDir, type Result } from '@/state/studio.ts'
import { restoreCostReplay } from '@/lib/cost/replay.ts'
import { useCostResearch } from '@/state/costResearch.ts'
import { useBlender } from './blender.ts'
import { estimateProjectBoq } from '@/lib/cost/index.ts'
import { finishSignature } from '@/lib/cost/finishAssignments.ts'
import { projectClashes } from '@/lib/utilities/projectClashes.ts'
import { UTILITY_LAYERS } from '@/lib/utilities/plan.ts'
import { projectReviewSchema, type ProjectReview } from '@/lib/projectReview.ts'

/* ------------------------------------------------------------------ *
 *  Projects saved on this device. A project is the brief, the pinned
 *  direction, the room-by-room layout and the locked structure; the
 *  deterministic engine rebuilds the 2D plan, the 3D villa and the cost
 *  from them. A readable summary is stored beside it so a project can be
 *  listed (and drawn) without rebuilding anything.
 * ------------------------------------------------------------------ */

export const STAGES = [
  { id: 'concept', label: 'Concept', hint: 'Still deciding' },
  { id: 'design', label: 'Design development', hint: 'Plan being refined' },
  { id: 'approvals', label: 'Drawings & approvals', hint: 'Sanction drawings' },
  { id: 'foundation', label: 'Foundation', hint: 'Excavation and footings' },
  { id: 'structure', label: 'Structure', hint: 'Columns, beams and slabs' },
  { id: 'finishing', label: 'Finishing', hint: 'Walls, floors, services' },
  { id: 'handover', label: 'Handover', hint: 'Complete' },
] as const
export type StageId = (typeof STAGES)[number]['id']
export const stageLabel = (id: StageId) => STAGES.find((s) => s.id === id)?.label ?? id

/** everything that rebuilds the design */
export type Core = {
  socialImpact?: ImpactDocument | null
  waterIntelligence?: WaterConfig | null
  brief: Brief
  facadeGeometry?: { sourcePlanId: string; geometrySignature: string }
  pinned: string | null
  layout: LayoutDoc | null
  existing: { structure: ExistingStructure; seed: number } | null
  finishes: { key: string; selection: unknown } | null
  costResearch?: unknown | null
  stage: StageId
  reference?: ReferenceDocument | null
}

export type RoomSummary = { id: string; name: string; type: string; x: number; y: number; w: number; h: number; areaSqm: number; locked: boolean }
export type Summary = {
  plot: { widthM: number; depthM: number }
  storeys: number
  builtAreaSqm: number
  heightM: number
  character: string
  /** the 3D design: massing archetype and the seeds that define it */
  design: { massing: string; planSeed: number | null; seed: number | null; family: string | null; architecturalFamily: string | null; roof: string | null; formVersion?: string | null } | null
  floors: { level: number; name: string; rooms: RoomSummary[] }[]
  /** ids of rooms (and built columns) that must not change */
  locked: string[]
  edited: boolean
}

export type Version = { id: string; at: string; label: string; core: Core; summary?: Summary | null; review?: ProjectReview }
export type Project = {
  id: string
  name: string
  createdAt: string
  updatedAt: string
  /** created by auto-save rather than by the person pressing Save */
  draft: boolean
  core: Core
  summary: Summary | null
  versions: Version[]
}

const KEY = 'brickpilot.projects.v1'
const MAX_VERSIONS = 20
const uid = () => (globalThis.crypto?.randomUUID?.() ?? `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`)

/* ------------------------------ snapshot <-> studio ----------------------------- */

export function summarise(): Summary | null {
  const { result, brief, layout, existing, pinned } = useStudio.getState()
  if (!result) return null
  const d = result.design
  const types = new Map<string, string>()
  for (const f of layout?.floors ?? []) for (const r of f.rooms) types.set(`${f.level}:${r.id}`, r.type)
  const locked = [
    ...(layout?.floors.flatMap((f) => f.rooms.filter((r) => r.locked).map((r) => `${f.level}:${r.id}`)) ?? []),
    ...(existing ? [...existing.structure.columns.map((c) => c.id), ...existing.structure.footings.map((c) => c.id)] : []),
  ]
  return {
    plot: { widthM: brief.site.plotWidth, depthM: brief.site.plotDepth },
    storeys: brief.levels.storeys,
    builtAreaSqm: d.builtAreaSqm,
    heightM: d.heightM,
    character: brief.style.character,
    design: pinned || d ? { massing: d.massingType, planSeed: d.planSeed ?? null, seed: d.dna.seed ?? null, family: d.planFamily ?? null,formVersion:d.formVersion??null,
      architecturalFamily: result.villaDesignDNA?.architecturalFamily ?? null, roof: d.floors.at(-1)?.roof.kind ?? null } : null,
    floors: d.floors.map((f) => ({
      level: f.level, name: f.name,
      rooms: f.rooms.filter((r) => !r.outdoor).map((r) => ({ id: r.id, name: r.name, type: types.get(`${f.level}:${r.id}`) ?? r.zone,
        x: r.rect.x, y: r.rect.y, w: r.rect.w, h: r.rect.h, areaSqm: r.area, locked: locked.includes(`${f.level}:${r.id}`) })),
    })),
    locked,
    edited: !!layout,
  }
}

function captureProjectReview(summary: Summary | null, core: Core, revision: string, date: string): ProjectReview | undefined {
  const { result, brief } = useStudio.getState()
  if (!summary || !result?.report.hardChecksPass) return
  const research = useCostResearch.getState()
  const pricing = {
    id: research.acceptedSnapshot?.id ?? 'baseline',
    location: research.acceptedSnapshot?.location ?? research.location,
    rates: research.acceptedSnapshot?.rates ?? {}, manualOverrides: research.manualOverrides,
    interiorSchedule: research.interiorSchedule ?? undefined, scopeMode: research.scopeMode,
  }
  const cost = estimateProjectBoq(result.design, brief, core.finishes?.selection, result, pricing)
  const id = result.buildingModel?.planId
  const data = useBlender.getState()
  const render = id && [data.accepted[id], data.baseModels[id]].find(item => item &&
    item.seed === (result.villaDesignDNA?.seed ?? result.design.dna.seed) && item.finishSignature === finishSignature(brief) &&
    (!core.facadeGeometry || core.facadeGeometry.geometrySignature === item.facadeSignature))
  const coordination = projectClashes(result.design, brief, useProjects.getState().currentId ?? `draft:${result.design.id}`)
  const issues = coordination.flatMap(({floor,clashes}) => clashes.map(issue => ({
    id: issue.id, level: floor.level, label: issue.rule, room: floor.rooms.find(room => room.id === issue.roomId)?.name,
    x: issue.position.x, y: issue.position.y, routeIds: [issue.itemA,issue.itemB],
  })))
  const flaggedIds = new Set(issues.flatMap(issue => issue.routeIds.map(id => `${issue.level}:${id}`)))
  const routes = coordination.flatMap(({floor,model}) => model.utilities
    .filter(run => run.path.length >= 2 && run.path.length <= 100)
    .map(run => ({id:run.id, level:floor.level, layer:run.layer, path:run.path,
      label: `${UTILITY_LAYERS[run.layer].label} · ${floor.rooms.find(room => room.id===run.roomId)?.name ?? floor.name}` })))
    .sort((a,b) => Number(flaggedIds.has(`${b.level}:${b.id}`))-Number(flaggedIds.has(`${a.level}:${a.id}`))).slice(0,180)
  const parsed = projectReviewSchema.safeParse({
    project: brief.project.name?.trim() || 'Untitled villa', revision, date, plot: summary.plot, floors: summary.floors,
    estimatedCost: cost.expected, rateVersion: cost.rateVersion, hero: render ? render.files.hero || undefined : undefined,
    model: render ? render.files.glb || undefined : undefined, routes, issues: issues.slice(0,150), totalIssues: issues.length,
  })
  return parsed.success ? parsed.data : undefined
}

function currentCore(stage: StageId): Core {
  const { brief, pinned, layout, existing, result } = useStudio.getState()
  const configuration = brief.facadeDesign
  const facade = result?.buildingModel && result.facadeModel && configuration && isModernStyle(configuration.facadeStyle)
    ? generateFacadeVariation(result.buildingModel, result.facadeModel.zones, configuration, brief, result.facadeModel.coveredOutdoor)
    : undefined
  const key = result ? geometryCostKey(result.design) : null
  const selection = key ? useFinishes.getState().entries[key] : undefined
  const cr = useCostResearch.getState()
  const costResearch = (cr.acceptedSnapshot || Object.keys(cr.manualOverrides).length > 0 || cr.interiorSchedule ||
    cr.scopeMode !== 'combined' || cr.location.city !== 'Pune' || cr.location.country !== 'IN' ||
    cr.location.currency !== 'INR' || Object.keys(cr.location).length > 3)
    ? {
        acceptedSnapshot: cr.acceptedSnapshot ? structuredClone(cr.acceptedSnapshot) : null,
        manualOverrides: structuredClone(cr.manualOverrides),
        interiorSchedule: cr.interiorSchedule ? structuredClone(cr.interiorSchedule) : null,
        location: structuredClone(cr.location),
        scopeMode: cr.scopeMode,
      }
    : null
  return {
    socialImpact: structuredClone(useSocialImpact.getState().document),
    waterIntelligence: structuredClone(useWaterIntelligence.getState().document),
    reference: structuredClone(useReference.getState().document),
    brief: structuredClone(brief),
    ...(facade && { facadeGeometry: { sourcePlanId: facade.sourcePlanId, geometrySignature: facade.signature } }),
    pinned: serializePinned(pinned),
    layout: layout ? structuredClone(layout) : null,
    existing: existing ? structuredClone(existing) : null,
    finishes: key && selection ? { key, selection: structuredClone(selection) } : null,
    costResearch,
    stage,
  }
}

/** read a stored core back defensively; null when it is no longer usable */
export function parseCore(value: unknown): Core | null {
  const v = value as Partial<Core> | null
  if (!v || typeof v !== 'object') return null
  const brief = parseStoredBrief(v.brief)
  if (!brief.success) return null
  const stage = STAGES.some((s) => s.id === v.stage) ? (v.stage as StageId) : 'concept'
  const ex = v.existing as Core['existing']
  const existing = ex && ex.structure && Array.isArray(ex.structure.columns) && Array.isArray(ex.structure.footings) && Array.isArray(ex.structure.beams) && Array.isArray(ex.structure.walls) ? ex : null
  const fin = v.finishes as Core['finishes']
  return {
    socialImpact: parseImpact(v.socialImpact),
    waterIntelligence: parseWaterConfig(v.waterIntelligence),
    reference: parseReferenceDocument(v.reference),
    brief: brief.data,
    ...(typeof v.facadeGeometry?.sourcePlanId === 'string' && typeof v.facadeGeometry.geometrySignature === 'string' && { facadeGeometry: v.facadeGeometry }),
    pinned: typeof v.pinned === 'string' ? v.pinned : null,
    layout: parseLayout(v.layout),
    existing,
    finishes: fin && typeof fin.key === 'string' ? fin : null,
    costResearch: v.costResearch ?? null,
    stage,
  }
}

const parseProject = (v: unknown): Project | null => {
  const p = v as Partial<Project> | null
  if (!p || typeof p.id !== 'string' || typeof p.name !== 'string') return null
  const core = parseCore(p.core)
  if (!core) return null
  const versions = Array.isArray(p.versions) ? p.versions.flatMap((x): Version[] => {
    const c = parseCore((x as Version)?.core)
    return c && typeof (x as Version).id === 'string' ? [{ id: (x as Version).id, at: String((x as Version).at), label: String((x as Version).label ?? ''), core: c, summary: (x as Version).summary, review: projectReviewSchema.safeParse((x as Version).review).data }] : []
  }) : []
  return { id: p.id, name: p.name, createdAt: String(p.createdAt ?? new Date().toISOString()), updatedAt: String(p.updatedAt ?? new Date().toISOString()),
    draft: p.draft === true, core, summary: (p.summary as Summary) ?? null, versions }
}

function load(): { items: Project[]; currentId: string | null } {
  try {
    const raw = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? 'null') as { items?: unknown[]; currentId?: unknown } | null
    const items = (raw?.items ?? []).map(parseProject).filter((p): p is Project => p !== null)
    const currentId = typeof raw?.currentId === 'string' && items.some((p) => p.id === raw.currentId) ? raw.currentId : null
    return { items, currentId }
  } catch { return { items: [], currentId: null } }
}

/** write to storage; on a full disk drop the oldest versions first, then fail loudly */
function persist(items: Project[], currentId: string | null): { items: Project[]; error: string | null } {
  const write = (list: Project[]) => globalThis.localStorage?.setItem(KEY, JSON.stringify({ items: list, currentId }))
  try { write(items); return { items, error: null } } catch { /* Retry with less history. */ }
  for (const keep of [10, 5, 1]) {
    if (!items.some(project => project.versions.length > keep)) continue
    const trimmed = items.map(project => project.versions.length > keep ? { ...project, versions: project.versions.slice(0, keep) } : project)
    try { write(trimmed); return { items: trimmed, error: null } } catch { /* Keep trimming. */ }
  }
  return { items, error: 'This device has no room left to save. Delete a project you no longer need.' }
}

/** put a stored core into the working studio */
export function applyCore(core: Core): void {
  useSocialImpact.getState().restore(core.socialImpact)
  useWaterIntelligence.getState().restore(core.waterIntelligence)
  restoreCostReplay(null)
  useReference.getState().restore(core.reference)
  const pinned: PinnedDir | null = parsePinned(core.pinned)
  useStudio.getState().loadSaved(core.brief, pinned, core.layout, core.existing)
  if (core.finishes) useFinishes.getState().setSelection(core.finishes.key, core.finishes.selection)
  if (core.costResearch && typeof core.costResearch === 'object') {
    useCostResearch.getState().loadSavedResearchState(core.costResearch as any)
  } else {
    useCostResearch.getState().reset()
  }
}

type ProjectsState = {
  items: Project[]
  currentId: string | null
  /** the construction stage of the project being worked on (kept even before the first save) */
  stage: StageId
  lastSavedAt: string | null
  error: string | null
  setStage: (stage: StageId, id?: string) => void
  /** the person presses Save: names it, makes a version, clears the draft flag */
  save: (opts?: { name?: string; label?: string }) => Project | null
  /** quiet save after a major change; only once a design exists */
  autoSave: (label?: string) => void
  open: (id: string) => Project | null
  rename: (id: string, name: string) => void
  duplicate: (id: string) => string | null
  remove: (id: string) => void
  restore: (id: string, versionId: string) => boolean
  startNew: () => void
}

const initial = load()
let flushAutosave: (() => void) | undefined

export const useProjects = create<ProjectsState>((set, get) => {
  const commit = (items: Project[], currentId: string | null) => {
    const persisted = persist(items, currentId)
    set({ ...persisted, currentId, lastSavedAt: persisted.error ? get().lastSavedAt : new Date().toISOString() })
  }
  const withVersion = (p: Project, core: Core, label: string, coalesce: boolean, summary = p.summary, capture = true): Version[] => {
    const now = new Date()
    const last = p.versions[0]
    const review = capture ? captureProjectReview(summary, core, label, now.toISOString()) : last?.review
    if (coalesce && last && last.label.startsWith('Auto-saved') && now.getTime() - new Date(last.at).getTime() < 120_000)
      return [{ ...last, at: now.toISOString(), core, summary, review }, ...p.versions.slice(1)]
    return [{ id: uid(), at: now.toISOString(), label, core, summary, review }, ...p.versions].slice(0, MAX_VERSIONS)
  }
  return {
    items: initial.items,
    currentId: initial.currentId,
    stage: initial.items.find((p) => p.id === initial.currentId)?.core.stage ?? 'concept',
    lastSavedAt: null,
    error: null,

    setStage: (stage, id) => {
      const target = id ?? get().currentId
      set({ stage: id && id !== get().currentId ? get().stage : stage })
      if (!target) return
      commit(get().items.map((p) => (p.id === target ? { ...p, updatedAt: new Date().toISOString(), core: { ...p.core, stage }, versions: withVersion(p, { ...p.core, stage }, `Stage: ${stageLabel(stage)}`, false, p.summary, false) } : p)), get().currentId)
    },

    save: (opts) => {
      const st = useStudio.getState()
      if (!st.result) return null
      const core = currentCore(get().stage)
      const summary = summarise()
      const now = new Date().toISOString()
      const { items, currentId } = get()
      const existing = items.find((p) => p.id === currentId)
      const name = (opts?.name ?? existing?.name ?? st.brief.project.name ?? '').trim() || 'Untitled villa'
      if (existing) {
        const next: Project = { ...existing, name, draft: false, updatedAt: now, core, summary, versions: withVersion(existing, core, opts?.label ?? 'Saved', false, summary) }
        commit(items.map((p) => (p.id === existing.id ? next : p)), existing.id)
        return next
      }
      const created: Project = { id: uid(), name, createdAt: now, updatedAt: now, draft: false, core, summary, versions: [{ id: uid(), at: now, label: opts?.label ?? 'Saved', core, summary, review: captureProjectReview(summary, core, opts?.label ?? 'Saved', now) }] }
      commit([created, ...items], created.id)
      return created
    },

    autoSave: (label) => {
      const st = useStudio.getState()
      // nothing to keep until a direction has been chosen or a structure photographed
      if (!st.result || !(st.pinned || st.existing)) return
      const core = currentCore(get().stage)
      const summary = summarise()
      const now = new Date().toISOString()
      const { items, currentId } = get()
      const existing = items.find((p) => p.id === currentId)
      if (existing) {
        if (JSON.stringify(existing.core) === JSON.stringify(core)) return
        const tag = label ? label : 'Auto-saved'
        const next: Project = { ...existing, updatedAt: now, core, summary, versions: withVersion(existing, core, tag, !label, summary) }
        commit(items.map((p) => (p.id === existing.id ? next : p)), existing.id)
        return
      }
      const created: Project = { id: uid(), name: (st.brief.project.name ?? '').trim() || 'Untitled villa', createdAt: now, updatedAt: now, draft: true, core, summary,
        versions: [{ id: uid(), at: now, label: 'Auto-saved', core, summary, review: captureProjectReview(summary, core, 'Auto-saved', now) }] }
      commit([created, ...items], created.id)
    },

    open: (id) => {
      flushAutosave?.()
      const p = get().items.find((x) => x.id === id)
      if (!p) return null
      applyCore(p.core)
      set({ ...persist(get().items, id), currentId: id, stage: p.core.stage })
      return p
    },

    rename: (id, name) => commit(get().items.map((p) => (p.id === id ? { ...p, name: name.trim() || 'Untitled villa', updatedAt: new Date().toISOString(), draft: false } : p)), get().currentId),

    duplicate: (id) => {
      const p = get().items.find((x) => x.id === id)
      if (!p) return null
      const now = new Date().toISOString()
      const core = structuredClone(p.core)
      const copy: Project = { ...p, id: uid(), name: `${p.name} (copy)`, createdAt: now, updatedAt: now, draft: false, core,
        versions: [{ id: uid(), at: now, label: `Copied from ${p.name}`, core, summary: p.summary, review: p.versions[0]?.review }] }
      commit([copy, ...get().items], get().currentId)
      return copy.id
    },

    remove: (id) => commit(get().items.filter((p) => p.id !== id), get().currentId === id ? null : get().currentId),

    restore: (id, versionId) => {
      const selected = get().items.find(x => x.id === id)?.versions.find(x => x.id === versionId)
      if (!selected) return false
      flushAutosave?.()
      const p = get().items.find(x => x.id === id)!
      const v = selected
      const at = new Date().toISOString()
      const before: Version = { id: uid(), at, label: 'Before restore', core: p.core, summary: p.summary, review: p.versions[0]?.review }
      applyCore(v.core)
      useStudio.getState().run()
      set({ stage: v.core.stage })
      const summary = summarise() ?? v.summary ?? p.summary
      const restored: Version = { ...v, id: uid(), at, label: 'Restored version', summary }
      const next: Project = { ...p, core: v.core, summary, updatedAt: at, versions: [restored, before, ...p.versions].slice(0, MAX_VERSIONS) }
      commit(get().items.map(x => x.id === id ? next : x), id)
      return true
    },

    startNew: () => { flushAutosave?.(); useSocialImpact.getState().clear(); useWaterIntelligence.getState().clear(); useReference.getState().clear(); set({ currentId: null, stage: 'concept' }) },
  }
})

/** keep the open project saved after every major change: a new direction, a plan edit, a brief change, a locked structure */
let pendingLabel: string | undefined
export function noteChange(label: string) { pendingLabel = label }
export function startAutosave(): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined
  let lastDesign: Result['design'] | undefined
  let finishKey = ''
  const readInputs = () => {
    const studio = useStudio.getState()
    const design = studio.result?.design
    if (design && design !== lastDesign) {
      lastDesign = design
      finishKey = geometryCostKey(design)
    }
    const rates = useCostResearch.getState()
    return [
      studio.brief, studio.pinned, studio.layout, studio.existing, design,
      design ? useFinishes.getState().entries[finishKey] : undefined,
      rates.acceptedSnapshot, rates.manualOverrides, rates.interiorSchedule, rates.scopeMode, rates.location,
      useReference.getState().document, useWaterIntelligence.getState().document, useSocialImpact.getState().document,
    ]
  }
  let previous = readInputs()
  let projectId = useProjects.getState().currentId
  const flush = () => {
    if (timer === undefined) return
    clearTimeout(timer)
    timer = undefined
    const label = pendingLabel
    pendingLabel = undefined
    const projects = useProjects.getState()
    if (projects.currentId === projectId) projects.autoSave(label)
  }
  flushAutosave = flush
  const onChange = () => {
    const next = readInputs()
    if (next.every((value, index) => value === previous[index])) return
    previous = next
    clearTimeout(timer)
    projectId = useProjects.getState().currentId
    timer = setTimeout(flush, 1500)
  }
  const subscriptions = [
    useStudio.subscribe(onChange), useFinishes.subscribe(onChange), useReference.subscribe(onChange),
    useWaterIntelligence.subscribe(onChange), useSocialImpact.subscribe(onChange), useCostResearch.subscribe(onChange),
    useProjects.subscribe((current, prior) => {
      if (current.currentId === prior.currentId) return
      clearTimeout(timer)
      timer = undefined
      pendingLabel = undefined
      previous = readInputs()
    }),
  ]
  return () => {
    clearTimeout(timer)
    if (flushAutosave === flush) flushAutosave = undefined
    pendingLabel = undefined
    subscriptions.forEach(unsubscribe => unsubscribe())
  }
}
