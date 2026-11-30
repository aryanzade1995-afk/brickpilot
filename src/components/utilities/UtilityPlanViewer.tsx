import { clashItemElevations, clashTypeLabel, detectClashes, type Clash } from '@/lib/utilities/clashes.ts'
import { previewClashDetour } from '@/lib/utilities/routeReview.ts'
import { resolveDrainageFloor } from '@/lib/utilities/sharedDrainage.ts'
import { traceSelection, connectionDescription } from '@/lib/utilities/planning.ts'
import { UtilityPointEditor } from './UtilityPointEditor.tsx'
import { UtilityRiserDiagram } from './UtilityRiserDiagram.tsx'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { Point, Rect } from '@/lib/geometry.ts'
import { rectCenter } from '@/lib/geometry.ts'
import { alongPath, UTILITY_LAYERS, displayedRuns, displayedSymbols, selectionForRun, connectedLoads, utilityLegend, type UtilityFloor, type UtilityLayer, type UtilityRun } from '@/lib/utilities/plan.ts'
import { translate as t, useLanguage } from '@/lib/i18n/index.ts'
import { saveBlob } from '@/lib/export/fileSaver.ts'
import { wiringPath } from '@/lib/utilities/overlays.ts'
import { UtilitySymbolGlyph } from './UtilitySymbolGlyph.tsx'
import { PlanFixture } from './PlanFixture.tsx'
import { ExportDropdown } from '@/components/export/ExportDropdown.tsx'
import { useUtilityDrawing } from './useUtilityDrawing.ts'
import { UtilityDrawingWorkbench, type SheetExportKind } from './UtilityDrawingWorkbench.tsx'
import { UtilityLayerPanel } from './UtilityLayerPanel.tsx'
import { DRAWING_LAYERS, visibleLayers, sourceSignature, parseUtilityDrawing, type DrawingDocument, type UtilityDrawingProject } from '@/lib/utilities/drawingProject.ts'
import { buildDrawingSheets, drawingOpsSvg, annotationOps, sheetSvg as serializeDrawingSheet } from '@/lib/utilities/drawingSheets.ts'
import { downloadVectorSheets, downloadSheetPng, downloadSheetSvg, downloadUtilityDxf } from '@/lib/utilities/drawingExports.ts'
import { drainageBounds, type DrainageNode } from '@/lib/utilities/drainage.ts'
import { waterBounds } from '@/lib/utilities/water.ts'
import { DRAINAGE_COLORS } from '@/lib/utilities/drainageRules.ts'
import { DrainageWorkbench } from './DrainageWorkbench.tsx'
import { ElectricalWorkbench } from './ElectricalWorkbench.tsx'
import { withElectricalDesign } from '@/lib/utilities/electricalDesign.ts'
import { drainageInputsSchema } from '@/lib/utilities/drainageInputs.ts'
import { clusterDrainageNodes, drainageLabels, drainageTrace, drainageFlowMarkers, DRAINAGE_DISPLAY, DRAINAGE_NODE_NAMES } from '@/lib/utilities/drainagePresentation.ts'
import { UtilityHoverCard, type UtilityHoverInfo } from './UtilityHoverCard.tsx'
import { DrainageMapDetails } from './DrainageMapDetails.tsx'

type Box = { x: number; y: number; w: number; h: number }
const button = 'min-h-11 border border-line px-3 py-2 text-xs text-ink-dim hover:border-line-strong hover:text-ink focus-visible:outline-2 focus-visible:outline-accent'
const pathLength = (p: Point[]) => p.reduce((n, b, i) => n + (i ? Math.hypot(b.x - p[i - 1].x, b.y - p[i - 1].y) : 0), 0)
const rectPath = (r: Rect) => `M${r.x} ${r.y}h${r.w}v${r.h}h${-r.w}Z`

type HoverInfo = UtilityHoverInfo
type SheetProps = { review?: { clash: Clash; path?: Point[] }; model: UtilityFloor; box: Box; visible: Record<UtilityLayer, boolean>; room: string; circuit: string; zone: string; water: string; showCoverage: boolean; showEvacuation: boolean; selected: string | null; scale: number; drainageTechnical?: boolean; exporting?: boolean; project: string; drawingDocument?: DrawingDocument; onSelect?: (id: string) => void; onHover?: (info: HoverInfo | null, x?: number, y?: number) => void; svgRef?: React.Ref<SVGSVGElement> }
const wireLabel = (wire: string) => wire.replace('mm2', ' mm²')
function DrainageNodeGlyph({ node, color, technical }: { node: DrainageNode; color: string; technical: boolean }) {
  if (technical) {
    const code = ({ stack: 'S', stack_base: 'SB', inspection_chamber: 'IC', outlet: 'OUT', trap: 'T', cleanout: 'CO', vent_terminal: 'V' } as Record<string, string>)[node.kind] ?? '?'
    return (
      <g className="drainage-node-face" pointerEvents="none">
        {node.kind === 'inspection_chamber' || node.kind === 'outlet' ? (
          <rect x={-10} y={-8} width={20} height={16} rx={2} fill="white" stroke={color} strokeWidth={1.5} />
        ) : (
          <circle r={9} fill="white" stroke={color} strokeWidth={1.5} />
        )}
        <text y={3} textAnchor="middle" fontSize={code.length > 2 ? 6 : 8} fontWeight={600} fill={color}>{code}</text>
      </g>
    )
  }

  if (node.kind === 'stack' || node.kind === 'stack_base') {
    return (
      <g className="drainage-node-face" pointerEvents="none">
        <circle r={9.5} fill="white" stroke={color} strokeWidth={1.8} />
        <circle r={4.5} fill={color} fillOpacity={0.18} stroke={color} strokeWidth={1} />
        <path d="M0 -3 L0 2.8 M-2.2 0.6 L0 2.8 L2.2 0.6" fill="none" stroke={color} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
      </g>
    )
  }

  if (node.kind === 'trap') {
    return (
      <g className="drainage-node-face" pointerEvents="none">
        <circle r={9} fill="white" stroke={color} strokeWidth={1.6} />
        <circle r={4.6} fill="none" stroke={color} strokeWidth={0.9} strokeDasharray="2 1.5" />
        <circle r={1.5} fill={color} />
        <line x1={-3} y1={0} x2={3} y2={0} stroke={color} strokeWidth={1} strokeLinecap="round" />
        <line x1={0} y1={-3} x2={0} y2={3} stroke={color} strokeWidth={1} strokeLinecap="round" />
      </g>
    )
  }

  if (node.kind === 'cleanout') {
    return (
      <g className="drainage-node-face" pointerEvents="none">
        <circle r={9} fill="white" stroke={color} strokeWidth={1.6} />
        <rect x={-3.5} y={-3.5} width={7} height={7} rx={1} fill={color} fillOpacity={0.2} stroke={color} strokeWidth={1.1} />
        <line x1={-2} y1={-2} x2={2} y2={2} stroke={color} strokeWidth={1} strokeLinecap="round" />
        <line x1={-2} y1={2} x2={2} y2={-2} stroke={color} strokeWidth={1} strokeLinecap="round" />
      </g>
    )
  }

  if (node.kind === 'inspection_chamber' || node.kind === 'outlet') {
    return (
      <g className="drainage-node-face" pointerEvents="none">
        <rect x={-11} y={-8.5} width={22} height={17} rx={2.5} fill="white" stroke={color} strokeWidth={1.6} />
        <rect x={-7.5} y={-5} width={15} height={10} rx={1} fill={color} fillOpacity={0.12} stroke={color} strokeWidth={0.9} strokeDasharray="2 1.5" />
        <text y={2.5} textAnchor="middle" fontSize={7} fontWeight={700} fill={color}>{node.kind === 'outlet' ? 'OUT' : 'IC'}</text>
      </g>
    )
  }

  return (
    <g className="drainage-node-face" pointerEvents="none">
      <circle r={8} fill="white" stroke={color} strokeWidth={1.5} />
      <circle r={2.5} fill={color} />
    </g>
  )
}

function runInfo(model: UtilityFloor, run: UtilityRun): HoverInfo {
  const room = t(model.floor.rooms.find(r => r.id === run.roomId)?.name) ?? ''
  if (run.layer === 'drainage') {
    const p = run.drainagePipe, review = model.drainageDesign?.checks.filter(c => c.itemId === run.id && c.status !== 'Pass') ?? []
    const isSoil = p?.service === 'soil'
    const isWaste = p?.service === 'waste'
    const serviceTitle = isSoil ? `${t('Soil pipe')} (${t('Toilet blackwater')})` : isWaste ? `${t('Waste pipe')} (${t('Sink & shower greywater')})` : p ? t(DRAINAGE_DISPLAY[p.service].label) : t('Drainage pipe')
    const serviceExplanation = isSoil
      ? t('Carries toilet waste directly to vertical sewer stack.')
      : isWaste
      ? t('Carries greywater from sinks and showers through a floor trap to the stack.')
      : p?.sizingBasis ?? t('Proposed drainage connection')
    return { title: serviceTitle, category: room || t('Drainage'), color: p ? DRAINAGE_COLORS[p.service] : UTILITY_LAYERS.drainage.color, status: p?.state === 'blocked' ? t('Needs review') : t('Proposed'), reference: run.id,
      properties: [{ label: 'Diameter', value: p ? p.diameterMm === null ? 'Not specified' : `${p.diameterMm} mm` : `${run.diameter} mm` }, { label: 'Gradient', value: p?.gradientRatio ? `1:${p.gradientRatio}` : 'Not verified' }, { label: 'Route length', value: p?.vertical ? 'Vertical connection' : `${((p?.lengthMm ?? pathLength(run.path)) / 1000).toFixed(2)} m` }, { label: 'Loading', value: p?.dfu == null ? 'Not verified' : `${p.dfu} DFU` }],
      lines: [room, review[0]?.reason ?? serviceExplanation, t('Select to inspect connected route and review details.')].filter(Boolean) }
  }
  if (run.layer === 'fire_alarm') { const z = model.zones.find(z => z.id === run.zoneId)!, to = model.symbols.find(s => s.id === run.toSymbolId); return { title: `${z.tag} · ${t(z.name)}`, lines: [room, to?.layer === 'fire_alarm' ? t(to.label) : t('Alarm loop'), run.cableType] } }
  if (run.layer === 'water_supply') { const n = model.waterNetworks.find(n => n.id === run.networkId)!; return { title: `${n.tag} · ${t(n.name)}`, lines: [room, `Ø${run.diameter} mm · ${t(run.material)}`, t('Proposed supply route')] } }
  const circuit = model.circuits.find(c => c.id === run.circuitId)!, load = model.symbols.find(s => s.id === run.toSymbolId)
  const design = model.electricalDesign?.circuits.find(c => c.id === circuit.id)
  return { title: `${circuit.tag} · ${t(circuit.name)}`, lines: [room, load && load.layer === 'electrical' ? t(load.label) : '', `${wireLabel(circuit.wireSize)} · ${circuit.breaker}`, ...(design ? [`DB ${design.panelId}`, `Connected ${design.connectedWatts ?? '?'} W · design current ${design.currentA?.toFixed(2) ?? '?'} A`, `Developed circuit route ${design.developedRouteM?.toFixed(2) ?? '?'} m · total drop ${design.totalDropPercent?.toFixed(2) ?? '?'}%`, 'Proposed circuit · engineering review required'] : [])] }
}
function RunLayer(props: SheetProps & { layerKey: UtilityLayer; filterId: string }) {
  const { layerKey, model, visible, room, circuit, zone, water, selected, scale, exporting, onSelect, onHover, filterId } = props
  const layer = UTILITY_LAYERS[layerKey]
  const locked = layerKey !== 'hvac' && !!props.drawingDocument?.layers[layerKey].locked
  if (layer.disabled || !visible[layerKey]) return null
  const displayed = displayedRuns(model, visible, room, circuit, zone, water), selectedCircuit = selected?.startsWith('circuit:') ? selected.slice(8) : null
  const trace = layerKey === 'drainage' ? drainageTrace(model.drainageDesign, selected) : null
  const drainNodes = layerKey === 'drainage' ? model.drainageDesign?.nodes.filter(n => model.drainageDesign!.input.visible[n.service] && (room === 'all' || n.roomId === room) && n.kind !== 'fixture') ?? [] : []
  const clusters = clusterDrainageNodes(drainNodes, scale)
  const protectedRects = [...clusters.map(c => ({ x: c.anchor.position.x - 18 / scale, y: c.anchor.position.y - 18 / scale, w: 36 / scale, h: 36 / scale })), ...model.floor.rooms.map(r => ({ x: r.rect.x + r.rect.w / 2 - Math.min(r.rect.w * .4, 60 / scale), y: r.rect.y + r.rect.h / 2 - 10 / scale, w: Math.min(r.rect.w * .8, 120 / scale), h: 27 / scale }))]
  const pipeLabels = layerKey === 'drainage' ? drainageLabels(displayed.flatMap(u => u.layer === 'drainage' && u.drainagePipe ? [u.drainagePipe] : []), scale, selected, !!props.drainageTechnical, protectedRects, props.box) : []
  // The same renderer owns paths, selection/glow, hit targets, circuit tags,
  // symbols and export for every layer. Only config/metadata select decoration.
  return <g data-layer={layerKey} opacity={layerKey === 'hvac' ? 1 : props.drawingDocument?.layers[layerKey].opacity ?? 1} pointerEvents={locked ? 'none' : undefined}>
    {displayed.filter(u => u.layer === layerKey).map(u => {
      const points = u.path.map(p => `${p.x},${p.y}`).join(' '), key = selectionForRun(u), active = selected === key || !!trace?.pipes.has(u.id)
      const circuitData = u.layer === 'electrical' ? model.circuits.find(c => c.id === u.circuitId) : u.layer === 'fire_alarm' ? model.zones.find(z => z.id === u.zoneId) : u.layer === 'water_supply' ? model.waterNetworks.find(n => n.id === u.networkId) : null
      const color = u.layer === 'drainage' && u.drainagePipe ? DRAINAGE_COLORS[u.drainagePipe.service] : circuitData?.color ?? layer.color, geometry = wiringPath(u, displayed, scale)
      const info = runInfo(model, u), label = [info.title, ...info.lines, ...(info.properties?.map(p => `${p.label}: ${p.value}`) ?? [])].join(' · '), length = pathLength(u.path)
      const markers = u.layer === 'drainage' && u.drainagePipe?.service !== 'vent' ? drainageFlowMarkers(u.path, scale) : []
      const drainStyle = u.layer === 'drainage' && u.drainagePipe ? DRAINAGE_DISPLAY[u.drainagePipe.service] : null, strokeWidth = drainStyle?.width ?? layer.width
      const tag = circuitData ? alongPath(u.path, Math.max(0, length - Math.min(length * .45, 32 / scale))) : null
      const ticks = u.layer === 'electrical' && UTILITY_LAYERS.electrical.showConductors ? alongPath(u.path, length * .4) : null
      return <g key={u.id} opacity={selected && !active ? .25 : 1}>
        {active && <path d={geometry.d} fill="none" stroke={color} strokeOpacity={.22} strokeWidth={layer.width + 8} vectorEffect="non-scaling-stroke" filter={`url(#${filterId})`} />}
        {geometry.jumps.map((j, i) => <path key={i} d={j.d} fill="none" stroke="white" strokeWidth={7} vectorEffect="non-scaling-stroke" />)}
        {u.layer === 'drainage' && <path d={geometry.d} fill="none" stroke="white" strokeWidth={strokeWidth + 3} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" pointerEvents="none" />}
        <path d={geometry.d} fill="none" stroke={color} strokeWidth={strokeWidth + (active ? 1 : 0)} strokeDasharray={drainStyle ? drainStyle.dash : layer.dash ?? undefined} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" pointerEvents="none" />
        {markers.map((p, i) => <path key={i} d={`M${-4.5 / scale} ${-3.5 / scale}L${0.5 / scale} 0L${-4.5 / scale} ${3.5 / scale}`} transform={`translate(${p.x} ${p.y}) rotate(${p.angle + (u.layer === 'drainage' && u.flowDirection === 'reverse' ? 180 : 0)})`} fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />)}
        {u.layer === 'drainage' && !u.drainagePipe?.vertical && <circle cx={u.path[0].x} cy={u.path[0].y} r={3 / scale} fill={color} stroke="white" strokeWidth={1.5} vectorEffect="non-scaling-stroke" pointerEvents="none" />}
        {(props.drainageTechnical || active) && tag && <g transform={`translate(${tag.x} ${tag.y}) scale(${1 / scale})`} pointerEvents="none"><rect x={-10} y={-18} width={21} height={13} rx={2} fill="white" stroke={color} strokeWidth={.5} /><text x={.5} y={-8} textAnchor="middle" fontSize={9} fill={color}>{circuitData!.tag}</text></g>}
        {props.drainageTechnical && ticks && u.layer === 'electrical' && <g transform={`translate(${ticks.x} ${ticks.y}) rotate(${ticks.angle}) scale(${1 / scale})`} stroke={color} strokeWidth={1.2}>{Array.from({ length: u.conductors }, (_, i) => <path key={i} d={`M${i * 4 - 4}-4l-3 8`} />)}</g>}
        {!exporting && !locked && <polyline points={points} fill="none" stroke="transparent" strokeWidth={matchMedia('(pointer: coarse)').matches ? 44 : 20} vectorEffect="non-scaling-stroke" role="button" aria-label={label} aria-pressed={active} tabIndex={0} data-run-id={key}
          onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect?.(key) } }}
          onPointerMove={e => onHover?.(info, e.clientX, e.clientY)} onPointerLeave={() => onHover?.(null)} onFocus={e => { const r = e.currentTarget.getBoundingClientRect(); onHover?.(info, r.left + r.width / 2, r.top + r.height / 2) }} onBlur={() => onHover?.(null)} className="cursor-pointer focus:outline-none" />}
      </g>
    })}
    {pipeLabels.map(label => { const pipe = model.drainageDesign!.pipes.find(p => p.id === label.pipeId)!; return <g key={`label:${label.pipeId}`} pointerEvents="none" opacity={selected && !trace?.pipes.has(label.pipeId) ? .3 : 1}>
      <line x1={label.at.x} y1={label.at.y} x2={label.center.x} y2={label.center.y} stroke={DRAINAGE_COLORS[pipe.service]} strokeOpacity={.5} strokeWidth={.75} vectorEffect="non-scaling-stroke" />
      <rect x={label.rect.x} y={label.rect.y} width={label.rect.w} height={label.rect.h} rx={4 / scale} fill="white" stroke={DRAINAGE_COLORS[pipe.service]} strokeWidth={.7} vectorEffect="non-scaling-stroke" />
      <text x={label.center.x} y={label.center.y + 3.5 / scale} textAnchor="middle" fontSize={10 / scale} fill={DRAINAGE_COLORS[pipe.service]}>{label.text}</text>
    </g> })}
    {layerKey === 'drainage' && clusters.map(group => {
      const n = group.anchor, color = DRAINAGE_COLORS[n.service], count = group.nodes.length, active = group.nodes.some(n => trace?.nodes.has(n.id))
      const info: HoverInfo = { title: count > 1 ? `${t(DRAINAGE_NODE_NAMES[n.kind])} + ${count - 1}` : DRAINAGE_NODE_NAMES[n.kind], category: 'Drainage components', color, status: 'Proposed', reference: n.id,
        properties: [{ label: 'Components', value: String(count) }, { label: 'Elevation', value: n.elevationMm === null ? 'Not verified' : `${n.elevationMm} mm` }],
        lines: [
          n.kind === 'stack' || n.kind === 'stack_base'
            ? t('Vertical pipe dropping waste down through floor slabs to external sewer.')
            : n.kind === 'trap'
            ? t('Water-seal trap (P-trap / floor drain): holds water seal to prevent foul sewer odors.')
            : n.kind === 'cleanout'
            ? t('Removable access cap for rodding and unclogging pipes.')
            : n.kind === 'inspection_chamber'
            ? t('Exterior inspection chamber for cleaning and maintenance.')
            : t(DRAINAGE_NODE_NAMES[n.kind]),
          ...new Set(group.nodes.map(n => t(DRAINAGE_NODE_NAMES[n.kind])))
        ].concat(count > 1 ? [t('Select to inspect each component. Grouped for readability at this zoom.')] : []) }
      return <g key={group.id} data-drainage-cluster={count} transform={`translate(${n.position.x} ${n.position.y}) scale(${1 / scale})`} role={exporting || locked ? undefined : 'button'} tabIndex={exporting || locked ? undefined : 0} aria-label={[info.title, ...info.lines].join(' · ')} aria-pressed={active} data-run-id={n.id} pointerEvents={locked ? 'none' : undefined}
        onPointerMove={e => onHover?.(info, e.clientX, e.clientY)} onPointerLeave={() => onHover?.(null)} onFocus={e => { const r = e.currentTarget.getBoundingClientRect(); onHover?.(info, r.left + r.width / 2, r.top + r.height / 2) }} onBlur={() => onHover?.(null)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect?.(n.id) } }} opacity={selected && !active ? .4 : 1} className="cursor-pointer outline-none focus:[&_.drainage-node-face]:stroke-[3px]">
        <rect x={-22} y={-22} width={44} height={44} fill="transparent" />
        {active && <circle r={14} fill={color} fillOpacity={.12} />}
        <DrainageNodeGlyph node={n} color={color} technical={!!props.drainageTechnical} />
      </g>
    })}
    {displayedSymbols(model, visible, room, circuit, zone, water).filter(s => s.layer === layerKey && !(s.layer === 'drainage' && model.drainageDesign)).map(s => {
      const c = s.layer === 'electrical' ? model.circuits.find(c => c.id === (s.circuitIds.includes(circuit) ? circuit : selectedCircuit && s.circuitIds.includes(selectedCircuit) ? selectedCircuit : s.circuitIds[0])) : null
      const z = s.layer === 'fire_alarm' ? model.zones.find(z => z.id === s.zoneId) : null
      const n = s.layer === 'water_supply' ? model.waterNetworks.find(n => n.id === s.networkId) : null
      const selection = c ? `circuit:${c.id}` : z ? `zone:${z.id}` : n ? `water:${n.id}` : null, color = c?.color ?? z?.color ?? n?.color ?? layer.color
      const info: HoverInfo = { title: s.layer !== 'drainage' ? t(s.label) : t('Stack'), lines: [s.roomIds.map(id => t(model.floor.rooms.find(r => r.id === id)?.name)).join(', '), s.layer === 'electrical' ? s.circuitIds.map(id => t(model.circuits.find(c => c.id === id)?.name)).join(' / ') : s.layer === 'fire_alarm' ? `${z?.tag} · ${t(z?.name)} · ${s.connection === 'standalone' ? t('Standalone safety equipment') : t('Alarm loop')}` : n ? `${n.tag} · ${t(n.name)} · ${t('Source unverified')}` : t('Proposed stack location'), ...(s.layer === 'fire_alarm' ? [`${t('Concept coverage radius')}: ${s.coverageRadiusMm === null ? t('Not applicable') : `${s.coverageRadiusMm / 1000} m`}`] : [])] }
      return <g key={s.id} opacity={selected && selection !== selected && selected !== `point:${s.id}` && !(s.layer === 'drainage' && model.utilities.some(u => u.layer === 'drainage' && u.id === selected && u.stackId === s.id)) ? .2 : 1} transform={`translate(${s.position.x} ${s.position.y}) scale(${1 / scale})`}
        {...(!exporting && !locked ? { role: 'button', tabIndex: 0, 'aria-label': [info.title, ...info.lines].join(' · '), 'aria-pressed': selected === selection, 'data-run-id': `point:${s.id}`, onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect?.(`point:${s.id}`) } } } : {})}
        onPointerMove={e => onHover?.(info, e.clientX, e.clientY)} onPointerLeave={() => onHover?.(null)} onFocus={() => onHover?.(info)} onBlur={() => onHover?.(null)}>
        {!exporting && <rect x={-22} y={-22} width={44} height={44} fill="transparent" />}
        <UtilitySymbolGlyph type={s.type} color={color} />
      </g>
    })}
  </g>
}

/** Fire-only overlays supplement the shared RunLayer pipeline; paths, tags,
 * symbols, hit areas and exports above remain identical for every utility. */
function FireContext(props: SheetProps & { id: string }) {
  if (!props.visible.fire_alarm) return null
  const { model, room, zone, scale, selected, id, exporting } = props
  const devices = displayedSymbols(model, props.visible, room, props.circuit, zone).filter(s => s.layer === 'fire_alarm')
  const font = Math.max(140, 10 / scale)
  return <g data-fire-context="true" clipPath={`url(#${id}-slabs)`}>
    <defs><pattern id={`${id}-hatch`} width={10 / scale} height={10 / scale} patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1={0} y1={0} x2={0} y2={10 / scale} stroke="#c56363" strokeOpacity={.35} strokeWidth={1} vectorEffect="non-scaling-stroke" /></pattern>
      {model.floor.rooms.map((r, i) => <clipPath key={r.id} id={`${id}-room-${i}`}><rect x={r.rect.x} y={r.rect.y} width={r.rect.w} height={r.rect.h} /></clipPath>)}
    </defs>
    {model.coverage.filter(c => room === 'all' || c.roomId === room).map(c => {
      const index = model.floor.rooms.findIndex(r => r.id === c.roomId), r = model.floor.rooms[index].rect
      const match = selected === `exit:${c.roomId}` || selected === `coverage:${c.roomId}` || devices.some(s => s.roomId === c.roomId && selected === `zone:${s.zoneId}`)
      return <g key={c.roomId} clipPath={`url(#${id}-room-${index})`} pointerEvents="none" opacity={selected && !match ? .15 : 1}>
        {props.showCoverage && c.status !== 'covered' && c.status !== 'exempt' && <><rect x={r.x} y={r.y} width={r.w} height={r.h} fill="#ffebeb" fillOpacity={.4} /><rect x={r.x} y={r.y} width={r.w} height={r.h} fill={`url(#${id}-hatch)`} /></>}
        {props.showCoverage && devices.filter(s => s.roomId === c.roomId && s.coverageRadiusMm !== null).map(s => <circle key={s.id} cx={s.position.x} cy={s.position.y} r={s.coverageRadiusMm!} fill="#F57C00" fillOpacity={.075} stroke="#F57C00" strokeOpacity={.35} strokeWidth={1} strokeDasharray="5 5" vectorEffect="non-scaling-stroke" />)}
        {c.status === 'exempt' && <text x={r.x + r.w / 2} y={r.y + r.h * .85} textAnchor="middle" fontSize={Math.min(font, r.w / 17)} fill="#9c752c" stroke="white" strokeWidth={3 / scale} paintOrder="stroke">{t('Wet area - exempt')}</text>}
      </g>
    })}
    {props.showEvacuation && model.exitRoutes.filter(r => r.status === 'concept' && (room === 'all' || r.fromRoomId === room)).map(exit => {
      const key = `exit:${exit.fromRoomId}`, active = selected === key, points = exit.path.map(p => `${p.x},${p.y}`).join(' '), length = pathLength(exit.path), markers = []
      for (let d = 30 / scale; d < length - 8 / scale; d += 75 / scale) { const p = alongPath(exit.path, d); if (p) markers.push(p) }
      return <g key={exit.id} opacity={selected && !active ? .12 : active ? 1 : .65}>
        {active && <polyline points={points} fill="none" stroke="#258454" strokeOpacity={.15} strokeWidth={9} vectorEffect="non-scaling-stroke" />}
        <polyline points={points} className={exporting ? undefined : 'utility-evacuation-flow'} fill="none" stroke="#258454" strokeWidth={active ? 3 : 2} strokeDasharray="9 6" vectorEffect="non-scaling-stroke" pointerEvents="none" />
        {markers.map((p, i) => <path key={i} d={`M${-5 / scale} ${-4 / scale}L0 0L${-5 / scale} ${4 / scale}`} transform={`translate(${p.x} ${p.y}) rotate(${p.angle})`} fill="none" stroke="#258454" strokeWidth={1.5} vectorEffect="non-scaling-stroke" pointerEvents="none" />)}
      </g>
    })}
  </g>
}

function UtilitySheet(props: SheetProps) {
  const { model, box, room, selected, exporting, project, scale, svgRef } = props
  const drawing = props.drawingDocument
  const annotations = useMemo(() => drawing?.annotationsVisible ? drawingOpsSvg(drawing.annotations.filter(a => a.layer === 'annotations' || props.visible[a.layer]).flatMap(a => annotationOps(a, p => ({ x: p.x / drawing.settings.scale, y: p.y / drawing.settings.scale })))) : '', [drawing, props.visible])
  const glow = useId().replaceAll(':', ''), r = model.floor.outline, font = Math.max(140, 11 / scale)
  const sheetY = r.y + r.h + 1600, legend = utilityLegend(model, props.visible, props.circuit, false, props.zone, props.showEvacuation, props.showCoverage, props.water), rowHeight = Math.max(320, font * 1.6), footerHeight = 3700 + Math.ceil(legend.length / 2) * rowHeight
  return <svg ref={svgRef} xmlns="http://www.w3.org/2000/svg" viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`} className="h-full w-full" role="group" aria-label={t('Utility plan')} fontFamily="Arial, sans-serif" onPointerLeave={() => props.onHover?.(null)}>
    <desc>{project} · {t(model.floor.name)} · {t('Utilities')}</desc>
    <defs><filter id={glow} x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation={2 / scale} /></filter><clipPath id={`${glow}-slabs`}>{model.slabs.map((s, i) => <rect key={i} x={s.x} y={s.y} width={s.w} height={s.h} />)}</clipPath></defs>
    <rect x={box.x} y={box.y} width={box.w} height={box.h} fill="#ffffff" />
    <g opacity={selected ? .4 : 1}>
      <path d={model.slabs.map(rectPath).join(' ')} fill="#ffffff" stroke="#c8c8c3" strokeWidth={1} vectorEffect="non-scaling-stroke" />
      {model.floor.rooms.map(roomData => <g key={roomData.id} opacity={room === 'all' || room === roomData.id ? 1 : .2}
        {...(props.visible.fire_alarm && props.showEvacuation && !roomData.outdoor && !exporting ? { role: 'button', tabIndex: 0, 'aria-label': `${t('Evacuation route')} · ${t(roomData.name)}`, 'aria-pressed': selected === `exit:${roomData.id}`, 'data-run-id': `exit:${roomData.id}`, onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); props.onSelect?.(`exit:${roomData.id}`) } } } : {})}>
        <rect {...{ x: roomData.rect.x, y: roomData.rect.y, width: roomData.rect.w, height: roomData.rect.h }} fill={roomData.outdoor ? 'none' : '#fafaf8'} clipPath={`url(#${glow}-slabs)`} stroke="#e1e1dc" strokeWidth={1} vectorEffect="non-scaling-stroke" />
      </g>)}
      {model.floor.walls.map((w, i) => <line key={i} x1={w.a.x} y1={w.a.y} x2={w.b.x} y2={w.b.y} stroke="#d6d6d0" strokeWidth={w.thickness} />)}
      {model.floor.openings.map((o, i) => <g key={i}>
        <line x1={o.at.x - (o.orient === 'h' ? o.width / 2 : 0)} y1={o.at.y - (o.orient === 'v' ? o.width / 2 : 0)} x2={o.at.x + (o.orient === 'h' ? o.width / 2 : 0)} y2={o.at.y + (o.orient === 'v' ? o.width / 2 : 0)} stroke={o.kind === 'window' ? '#adb7b5' : '#ffffff'} strokeWidth={Math.max(260, ...model.floor.walls.filter(w => w.rooms?.some(id => o.rooms?.includes(id))).map(w => w.thickness + 10))} />
        {o.kind === 'window' && <line x1={o.at.x - (o.orient === 'h' ? o.width / 2 : 0)} y1={o.at.y - (o.orient === 'v' ? o.width / 2 : 0)} x2={o.at.x + (o.orient === 'h' ? o.width / 2 : 0)} y2={o.at.y + (o.orient === 'v' ? o.width / 2 : 0)} stroke="white" strokeWidth={1} vectorEffect="non-scaling-stroke" />}
      </g>)}
      {model.fixtures.filter(f => f.type !== 'floor_drain' || props.visible.drainage).map(f => {
        const fixtureRoom = model.floor.rooms.find(r => r.id === f.roomId)
        return (
          <g key={f.id} opacity={room === 'all' || room === f.roomId ? 1 : .2} transform={`translate(${f.position.x} ${f.position.y})`}>
            <PlanFixture fixture={f} room={fixtureRoom} scale={scale} />
          </g>
        )
      })}
      {model.floor.rooms.map(roomData => {
        const isBath = /bath|toilet|wash/i.test(roomData.name) || /bath|toilet/i.test(roomData.id)
        const labelY = isBath
          ? roomData.rect.y + roomData.rect.h * 0.74
          : roomData.rect.y + roomData.rect.h / 2 - font * 0.35
        return (
          <g key={`label-${roomData.id}`} opacity={room === 'all' || room === roomData.id ? 1 : .2} pointerEvents="none">
            <text
              x={roomData.rect.x + roomData.rect.w / 2}
              y={labelY}
              textAnchor="middle"
              fontSize={Math.min(font, roomData.rect.w / Math.max(4, t(roomData.name).length) * 1.4)}
              fill="#565651"
              stroke="#ffffff"
              strokeWidth={Math.max(6, 4 / scale)}
              strokeLinejoin="round"
              paintOrder="stroke fill"
            >
              {t(roomData.name)}
            </text>
            {props.drainageTechnical && (
              <text
                x={roomData.rect.x + roomData.rect.w / 2}
                y={labelY + font * 1.25}
                textAnchor="middle"
                fontSize={font * 0.72}
                fill="#898982"
                stroke="#ffffff"
                strokeWidth={Math.max(4, 3 / scale)}
                strokeLinejoin="round"
                paintOrder="stroke fill"
              >
                {roomData.area.toFixed(1)} m²
              </text>
            )}
          </g>
        )
      })}
    </g>
    {drawing?.grid && <g pointerEvents="none" clipPath={`url(#${glow}-slabs)`}><defs><pattern id={`${glow}-grid`} width={1000} height={1000} patternUnits="userSpaceOnUse"><path d="M1000 0H0V1000" fill="none" stroke="#dde5df" strokeWidth={1 / scale} /></pattern></defs><rect x={r.x} y={r.y} width={r.w} height={r.h} fill={`url(#${glow}-grid)`} /></g>}
    <g data-layer="access" pointerEvents="none" fill="none" stroke="#adb5ad" strokeWidth={1 / scale}>{model.floor.stair && <g><rect x={model.floor.stair.rect.x} y={model.floor.stair.rect.y} width={model.floor.stair.rect.w} height={model.floor.stair.rect.h} strokeDasharray={`${80} ${60}`} />{model.floor.stair.treads.map((line, i) => <line key={i} x1={line[0].x} y1={line[0].y} x2={line[1].x} y2={line[1].y} />)}</g>}{model.floor.shafts?.map(s => <rect key={s.id} x={s.rect.x} y={s.rect.y} width={s.rect.w} height={s.rect.h} strokeDasharray="80 60" />)}</g>
    <FireContext {...props} id={glow} />
    {Object.keys(UTILITY_LAYERS).map(key => <RunLayer key={key} {...props} layerKey={key as UtilityLayer} filterId={glow} />)}
    <g data-layer="structure" fill="#b8b9b3" stroke="#8f968e" strokeWidth={1 / scale}>{(model.floor.columns ?? []).map(c => <rect key={c.id} x={c.at.x - c.size / 2} y={c.at.y - c.size / 2} width={c.size} height={c.size} />)}</g>
    {drawing && <g data-layer="annotations" pointerEvents="none" transform={`scale(${drawing.settings.scale})`} dangerouslySetInnerHTML={{ __html: annotations }} />}
    <g fill="#66665f" fontSize={font * .8}>
      <path d={`M${r.x - 750} ${r.y + 700}v-1000m-180 250l180-250 180 250`} fill="none" stroke="#77776f" strokeWidth={1} vectorEffect="non-scaling-stroke" /><text x={r.x - 750} y={r.y - 500} textAnchor="middle">↑</text>
      <text x={r.x} y={r.y - 700}>{t('Plan up · geographic north unverified')}</text>
      <path d={`M${r.x} ${r.y + r.h + 600}h2000m-2000-100v200m1000-200v200m1000-200v200`} stroke="#77776f" strokeWidth={1} fill="none" vectorEffect="non-scaling-stroke" /><text x={r.x} y={r.y + r.h + 1100}>0</text><text x={r.x + 2000} y={r.y + r.h + 1100}>2 m</text>
    </g>
    {exporting && <g fontSize={font * .8} fill="#50504a"><rect x={r.x - 500} y={sheetY} width={r.w + 1000} height={footerHeight} fill="white" stroke="#d0d0ca" strokeWidth={1} vectorEffect="non-scaling-stroke" />
      <text x={r.x} y={sheetY + 450} fontSize={font * 1.15}>{project} · {t('Utilities')} · {t(model.floor.name)}</text>
      <text x={r.x} y={sheetY + 950}>{new Date().toLocaleDateString()} · {t('Scale: graphic bar; fit to page')}</text>
      {legend.map((entry, i) => { const x = r.x + (i % 2) * (r.w / 2), y = sheetY + 1500 + Math.floor(i / 2) * rowHeight; return <g key={i} transform={`translate(${x} ${y})`}>
        {entry.symbol ? <g transform={`translate(220 0) scale(${1 / scale})`}><UtilitySymbolGlyph type={entry.symbol} color={entry.color} /></g> : <path d="M0 0h500" stroke={entry.color} strokeDasharray={entry.dash ? '90 45' : undefined} strokeWidth={2} vectorEffect="non-scaling-stroke" />}
        <text x={650} y={font * .25} fill={entry.color}>{t(entry.label)}</text>
      </g> })}
      <text x={r.x} y={sheetY + footerHeight - 1250}>{t('Proposed services. Electrical sizing uses supplied evidence; missing ratings remain unknown.')}</text>
      {props.visible.water_supply && <text x={r.x} y={sheetY + footerHeight - 1650}>{t('Water routes are proposals. Upstream supply, heater location and hydraulic design require review.')}</text>}
      {props.visible.fire_alarm && <><text x={r.x} y={sheetY + footerHeight - 800}>{t('Fire coverage: smoke 7.5 m / heat 5 m. Concept radii only; walls limit coverage.')}</text><text x={r.x} y={sheetY + footerHeight - 500}>{t('Wet-area exemption and evacuation routes are concept assumptions; professional review required.')}</text></>}
      <text x={r.x} y={sheetY + footerHeight - 250}>{t('Concept checks only. This is not a compliance certificate.')}</text>
    </g>}

    {props.review && <g pointerEvents="none">
      {[props.review.clash.itemA, props.review.clash.itemB].map((id, index) => {
        const color = index === 0 ? '#a05e3d' : '#586992'
        const run = model.utilities.find(item => item.id === id)
        const symbol = model.symbols.find(item => item.id === id)
        const wall = model.wallSections.find(item => item.id === id)
        if (run) return <polyline key={id} points={run.path.map(p => `${p.x},${p.y}`).join(' ')} fill="none" stroke={color} strokeWidth={4} vectorEffect="non-scaling-stroke" />
        if (symbol) return <circle key={id} cx={symbol.position.x} cy={symbol.position.y} r={11/scale} fill="none" stroke={color} strokeWidth={3} vectorEffect="non-scaling-stroke" />
        if (wall) return <line key={id} x1={wall.a.x} y1={wall.a.y} x2={wall.b.x} y2={wall.b.y} stroke={color} strokeWidth={4} vectorEffect="non-scaling-stroke" />
        return null
      })}
      {props.review.path && <polyline points={props.review.path.map(p => `${p.x},${p.y}`).join(' ')} fill="none" stroke="#417364" strokeWidth={4} strokeDasharray="7 4" vectorEffect="non-scaling-stroke" />}
      <circle cx={props.review.clash.position.x} cy={props.review.clash.position.y} r={14/scale} fill="none" stroke="#231f20" strokeWidth={2} vectorEffect="non-scaling-stroke" />
    </g>}
  </svg>
}

export function UtilityPlanViewer({ model: sourceModel, models, project, reviewScope, initialSelection, initialService }: { initialService?:'drainage'|'water_supply'; initialSelection?:string; model: UtilityFloor; models: UtilityFloor[]; project: string; reviewScope: string }) {
  useLanguage(s => s.language)
  const drawing = useUtilityDrawing(sourceModel, project, reviewScope, !!initialSelection&&initialService!=='water_supply', !!initialSelection&&initialService==='water_supply'), drawingDoc = drawing.document
  const planning = useMemo(() => resolveDrainageFloor(drawing.model, drawingDoc.drainage, drawingDoc.planning), [drawing.model, drawingDoc.drainage, drawingDoc.planning])
  const model = useMemo(() => withElectricalDesign(planning.model, drawingDoc.electrical), [planning.model, drawingDoc.electrical])
  const [riserOpen, setRiserOpen] = useState(false), [placing, setPlacing] = useState(false)
  const pickPosition = useRef<((p: Point) => void) | null>(null)

  const changeDrawing = (edit: (doc: DrawingDocument) => void) => { drawing.change(edit) }
  const [sheetOpen, setSheetOpen] = useState(false), [panelsOpen, setPanelsOpen] = useState(false), [helpOpen, setHelpOpen] = useState(false), [exportBusy, setExportBusy] = useState('')
  const [sessionMessage, setSessionMessage] = useState(''), [printPage, setPrintPage] = useState(0)
  const helpDialog = useRef<HTMLDialogElement>(null)
  const [circuit, setCircuit] = useState('all')
  const [zone, setZone] = useState('all'), [showCoverage, setShowCoverage] = useState(false), [showEvacuation, setShowEvacuation] = useState(false)
  const [water, setWater] = useState('all')
  const [room, setRoom] = useState(initialService==='water_supply'&&initialSelection?sourceModel.fixtures.find(f=>f.id===initialSelection)?.roomId??'all':'all'), [selected, setSelected] = useState<string | null>(initialService==='water_supply'&&initialSelection?`water:${sourceModel.waterNetworks.find(n=>n.service==='cold')?.id??''}`:initialSelection??null)
  const trace = connectionDescription(model, selected)
  const [drainageTechnical, setDrainageTechnical] = useState(false)
  const visible = useMemo(() => visibleLayers(drawingDoc), [drawingDoc])
  const [box, setBox] = useState<Box | null>(null), [width, setWidth] = useState(800), [error, setError] = useState('')
  const [tooltip, setTooltip] = useState<{ info: HoverInfo; x: number; y: number } | null>(null)
  const host = useRef<HTMLDivElement>(null)
  const pointers = useRef(new Map<number, Point>()), gesture = useRef<{ x: number; y: number; distance: number; travel: number; moved: boolean; run: string | null } | null>(null)
  const isWaterOnly = visible.water_supply && !visible.drainage && !visible.electrical && !visible.fire_alarm
  const r = useMemo(() => isWaterOnly ? waterBounds(model) : visible.drainage ? drainageBounds(model) : model.floor.outline, [model, visible.drainage, isWaterOnly])
  const baseBox = useMemo(() => {
    const pad = isWaterOnly ? 800 : 1800
    return { x: r.x - pad, y: r.y - pad, w: r.w + pad * 2, h: r.h + pad * 2 }
  }, [r, isWaterOnly])
  const [height, setHeight] = useState(520)
  const prevWaterOnly = useRef(false)
  useEffect(() => {
    if (isWaterOnly && !prevWaterOnly.current) {
      setBox(null)
    }
    prevWaterOnly.current = isWaterOnly
  }, [isWaterOnly])
  const fit = useMemo(() => {
    const aspect = width / height, center = rectCenter(r), w = Math.max(baseBox.w, baseBox.h * aspect), h = w / aspect
    return { x: center.x - w / 2, y: center.y - h / 2, w, h }
  }, [r, width, height, baseBox.w, baseBox.h])
  const [reviewOpen, setReviewOpen] = useState(false)
  const [clashId, setClashId] = useState('')
  const [detour, setDetour] = useState<{ model: UtilityFloor; value: NonNullable<ReturnType<typeof previewClashDetour>> } | null>(null)
  const clashes = useMemo(() => reviewOpen ? detectClashes(model) : [], [reviewOpen, model])
  const activeClash = clashes.find(issue => issue.id === clashId)
  const elevations = useMemo(() => activeClash ? clashItemElevations(model, activeClash) : [], [model, activeClash])
  const candidate = activeClash && detour?.model === model ? detour.value : null
  const evaluateDetour = (issue: Clash) => previewClashDetour(drawing.model, model, drawingDoc.planning, issue, clashes,
    next => withElectricalDesign(resolveDrainageFloor(drawing.model, drawingDoc.drainage, next).model, drawingDoc.electrical))
  const focusClash = (id: string) => {
    setClashId(id); setDetour(null); setSessionMessage('')
    const issue = clashes.find(item => item.id === id)
    if (!issue) return
    setRiserOpen(false); setSheetOpen(false)
    setRoom('all'); setSelected(null); setTooltip(null)
    const w = 4200, h = w * height / width
    setBox({ x: issue.position.x-w/2, y: issue.position.y-h/2, w, h })
  }
  const current = box ?? fit, scale = width / current.w
  const run = model.utilities.find(u => u.id === selected)
  const selectedCircuit = model.circuits.find(c => selected === `circuit:${c.id}`)
  const selectedZone = model.zones.find(z => selected === `zone:${z.id}`), selectedExit = model.exitRoutes.find(r => selected === `exit:${r.fromRoomId}`)
  const selectedCoverage = model.coverage.find(c => selected === `coverage:${c.roomId}`)
  const selectedWater = model.waterNetworks.find(n => selected === `water:${n.id}`)
  const shown = useMemo(() => displayedRuns(model, visible, room, circuit, zone, water), [model, visible, room, circuit, zone, water])
  const legend = utilityLegend(model, visible, circuit, false, zone, showEvacuation, showCoverage, water)
  const selectedName = (u: UtilityRun) => { const info = runInfo(model, u); return u.layer === 'drainage' ? `${info.title} · ${info.category} · ${info.properties?.[0]?.value ?? ''}` : `${info.title} · ${info.lines[0]} · ${info.lines[1]}` }
  const connected = selectedCircuit ? connectedLoads(model, selectedCircuit) : []
  useEffect(() => {
    const el = host.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) => { if (entry.contentRect.width > 0 && entry.contentRect.height > 0) { setWidth(entry.contentRect.width); setHeight(entry.contentRect.height); setBox(null) } })
    observer.observe(el); return () => observer.disconnect()
  }, [])
  const select = (id: string | null) => {
    setSelected(id); setTooltip(null); if (id?.startsWith('point:')) setPanelsOpen(false)
    const target = traceSelection(model, id)
    if (target?.startsWith('circuit:') || target?.startsWith('zone:') || target?.startsWith('water:') || target?.startsWith('exit:') || target?.startsWith('coverage:')) {
      // A circuit selection must trace its entire topology, even if the click
      // originated in a single-room focus. Room filtering remains independent.
      if (target.startsWith('circuit:') || target.startsWith('zone:') || target.startsWith('water:')) { setRoom('all'); setCircuit('all'); setZone('all'); setWater('all') }
      const coverageRoom = target.startsWith('coverage:') ? model.floor.rooms.find(r => r.id === target.slice(9))?.rect : null
      const points = coverageRoom ? [{ x: coverageRoom.x, y: coverageRoom.y }, { x: coverageRoom.x + coverageRoom.w, y: coverageRoom.y + coverageRoom.h }] : target.startsWith('exit:') ? model.exitRoutes.find(r => r.fromRoomId === target.slice(5))?.path ?? [] : model.utilities.flatMap(u => selectionForRun(u) === target ? u.path : [])
      if (points.length) {
        const minX = Math.min(...points.map(p => p.x)), minY = Math.min(...points.map(p => p.y)), maxX = Math.max(...points.map(p => p.x)), maxY = Math.max(...points.map(p => p.y))
        const w = Math.max(maxX - minX + 2200, (maxY - minY + 2200) * width / height), h = w * height / width
        setBox({ x: (minX + maxX - w) / 2, y: (minY + maxY - h) / 2, w, h })
      }
    }
  }
  const hover = (info: HoverInfo | null, x?: number, y?: number) => {
    if (!info || pointers.current.size) { setTooltip(null); return }
    const bounds = host.current?.getBoundingClientRect()
    if (!bounds) return
    setTooltip({ info, x: (x ?? bounds.left + width / 2) - bounds.left, y: (y ?? bounds.top + 40) - bounds.top })
  }
  const zoom = (factor: number, fx = .5, fy = .5) => {
    setTooltip(null)
    setBox(b => { const old = b ?? fit, w = Math.max(fit.w * .18, Math.min(fit.w * 3, old.w * factor)), f = w / old.w; return { x: old.x + old.w * fx * (1 - f), y: old.y + old.h * fy * (1 - f), w, h: old.h * f } })
  }
  useEffect(() => {
    const el = host.current
    if (!el) return
    const wheel = (e: WheelEvent) => { e.preventDefault(); const b = el.getBoundingClientRect(); zoom(Math.exp(Math.max(-100, Math.min(100, e.deltaY)) * .002), (e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height) }
    el.addEventListener('wheel', wheel, { passive: false }); return () => el.removeEventListener('wheel', wheel)
  })
  function gestureNow() { const p = [...pointers.current.values()]; return p.length > 1 ? { x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2, distance: Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) } : { x: p[0]?.x ?? 0, y: p[0]?.y ?? 0, distance: 0 } }
  const focusRoom = (id: string) => {
    setRoom(id); select(null); setSheetOpen(false)
    const focused = model.floor.rooms.find(r => r.id === id)
    if (!focused) { setBox(null); return }
    const r = focused.rect, w = Math.max(r.w + 1800, (r.h + 1800) * width / height), h = w * height / width
    setBox({ x: r.x + r.w / 2 - w / 2, y: r.y + r.h / 2 - h / 2, w, h })
  }
  const drainageRooms = model.floor.rooms.filter(r => model.drainageDesign?.fixtures.some(f => f.roomId === r.id))
  const sheet = { model, drawingDocument: drawingDoc, visible, room, circuit, zone, water, showCoverage, showEvacuation, selected: traceSelection(model, selected), project, drainageTechnical }
  const sheetResult = useMemo(() => {
    if (!sheetOpen) return { pages: [], error: '' }
    try { return { pages: buildDrawingSheets(model, drawingDoc, drawingDoc.activeLayer), error: '' } }
    catch (e) { return { pages: [], error: (e as Error).message } }
  }, [sheetOpen, model, drawingDoc])
  const modelSignature = useMemo(() => sourceSignature(drawing.model), [drawing.model])
  const snapshot = useMemo<UtilityDrawingProject>(() => ({ format: 'formstead-utility-project', version: 1, savedAt: new Date().toISOString(), sourceSignature: modelSignature, model: drawing.model, document: drawingDoc, reviews: {}, view: { room, circuit, zone, water, showClashes: false, showCoverage, showEvacuation, mode: '2d', sheetOpen, showClashes3D: false, showElectrical3D: false, showWater3D: false, showHotWater: true, seeThroughWalls: false, seeThroughFloor: false, showRoomNames3D: false, selected } }),
    [modelSignature, drawing.model, drawingDoc, room, circuit, zone, water, showCoverage, showEvacuation, sheetOpen, selected])
  const session = useRef(snapshot)
  useEffect(() => { session.current = snapshot }, [snapshot])
  useEffect(() => {
    let saved: UtilityDrawingProject | undefined
    const timer = setInterval(() => {
      const current = session.current
      if (current === saved) return
      try {
        localStorage.setItem(`formstead.utility-session.v1:${reviewScope}`, JSON.stringify(current))
        saved = current
        setSessionMessage('Session saved on this device.')
      } catch { setSessionMessage('Session storage is unavailable. Save project JSON to keep your drawing.') }
    }, 30000)
    return () => clearInterval(timer)
  }, [reviewScope])
  useEffect(() => { if (helpOpen) helpDialog.current?.showModal(); else helpDialog.current?.close() }, [helpOpen])
  const saveProject = () => { try { parseUtilityDrawing(snapshot); saveBlob(new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' }), `${drawingDoc.settings.projectCode}-utility-project.json`); setSessionMessage('Project JSON downloaded.') } catch { setError('This utility snapshot could not be saved. Your source project is unchanged.') } }
  const restoreProject = (saved: UtilityDrawingProject) => {
    drawing.load(saved); setRoom(saved.view.room); setCircuit(saved.view.circuit); setZone(saved.view.zone); setWater(saved.view.water)
    setShowCoverage(saved.view.showCoverage); setShowEvacuation(saved.view.showEvacuation)
    setSelected(saved.view.selected?.startsWith('clash:') ? null : saved.view.selected); setRiserOpen(false); setPlacing(false); pickPosition.current = null; setBox(null); setSheetOpen(saved.view.sheetOpen); setError('')
  }
  const loadProject = async (file: File) => { try { if (file.size > 15000000) throw new Error('File is too large.'); restoreProject(parseUtilityDrawing(JSON.parse(await file.text()))) } catch { setError('This is not a valid Formstead Utility project JSON. No data was changed.') } }
  const exportDrawing = async (kind: SheetExportKind, page = 0) => {
    if (exportBusy) return
    setExportBusy(kind); setError('')
    try {
      if (kind === 'dxf') {
        downloadUtilityDxf(model, drawingDoc)
      } else if (kind === 'all') {
        const all = structuredClone(drawingDoc); for (const key of DRAWING_LAYERS) all.layers[key].visible = true
        const pages = [...DRAWING_LAYERS.flatMap(key => buildDrawingSheets(model, all, key)), ...buildDrawingSheets(model, all, 'coordination')]
        await downloadVectorSheets(pages, `${drawingDoc.settings.projectCode}-utility-sheet-set`)
      } else {
        const pages = sheetOpen ? sheetResult.pages : buildDrawingSheets(model, drawingDoc, drawingDoc.activeLayer)
        const currentSheet = pages[page] ?? pages[0]
        if (!currentSheet) throw new Error(sheetResult.error || 'There are no sheets to export.')
        if (kind === 'pdf') await downloadVectorSheets(pages, currentSheet.number)
        else if (kind === 'png') await downloadSheetPng(currentSheet, drawingDoc.settings.dpi)
        else downloadSheetSvg(currentSheet)
      }
    } catch (e) { setError((e as Error).message || 'The drawing could not be exported. Please try a smaller sheet or SVG.') } finally { setExportBusy('') }
  }
  useEffect(() => {
    const shortcut = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement)?.closest('input,textarea,select,[contenteditable=true]')
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); saveProject(); return }
      if (typing || document.querySelector('dialog[open]')) return
      if ((e.ctrlKey || e.metaKey) && ['z', 'y'].includes(e.key.toLowerCase())) { e.preventDefault(); if (e.key.toLowerCase() === 'y' || e.shiftKey) drawing.redo(); else drawing.undo(); return }
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if (/^[1-4]$/.test(e.key)) { const key = DRAWING_LAYERS[Number(e.key) - 1]; changeDrawing(d => { d.layers[key].visible = !d.layers[key].visible }); select(null) }
      else if (e.key.toLowerCase() === 'g') changeDrawing(d => { d.grid = !d.grid })
      else if (e.key === '?') setHelpOpen(true)
      else if (e.key === 'Escape') { setPanelsOpen(false); setPlacing(false); pickPosition.current = null; select(null) }
    }
    window.addEventListener('keydown', shortcut); return () => window.removeEventListener('keydown', shortcut)
  })
  const printDrawing = (page: number) => { setPrintPage(page); requestAnimationFrame(() => requestAnimationFrame(() => window.print())) }
  const printed = sheetResult.pages[Math.min(printPage, Math.max(0, sheetResult.pages.length - 1))]
  return <div className="utility-workspace mt-5" data-theme={drawingDoc.theme}>
    {drawing.imported && <div className="mb-4 flex flex-wrap items-center gap-3 border border-line bg-bg-inset p-4 text-xs"><p className="flex-1">{t('Viewing a saved utility snapshot. Your Formstead building and BOQ have not been replaced.')}</p><button className={button} onClick={() => { drawing.returnToLive(); setRoom('all'); setCircuit('all'); setZone('all'); setWater('all'); select(null); setBox(null) }}>{t('Return to live plan')}</button></div>}
    {drawing.sourceChanged && drawingDoc.annotations.length > 0 && <p className="mb-4 border border-line p-3 text-xs">{t('The source plan changed. Review annotation positions before issuing this drawing.')}</p>}
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div className="flex flex-wrap gap-2" role="group" aria-label={t('Utility views')}>
      <button className={`${button} ${!sheetOpen && !riserOpen ? 'bg-accent text-bg hover:text-bg' : ''}`} aria-pressed={!sheetOpen && !riserOpen} onClick={() => { setSheetOpen(false); setRiserOpen(false) }}>{t('Floor plan')}</button>
      <button className={`${button} ${riserOpen ? 'bg-accent text-bg hover:text-bg' : ''}`} aria-pressed={riserOpen} onClick={() => { setRiserOpen(true); setSheetOpen(false) }}>{t('Between floors')}</button>
      <button className={`${button} ${sheetOpen ? 'bg-accent text-bg hover:text-bg' : ''}`} aria-pressed={sheetOpen} onClick={() => { setSheetOpen(true); setRiserOpen(false); setPanelsOpen(false) }}>{t('Drawing sheets')}</button>
    </div>
      <ExportDropdown label="Download utility plan" title="Download utility plan" items={[{ id: 'pdf', label: 'Vector sheet PDF', ext: '.pdf', onExport: () => exportDrawing('pdf') }, { id: 'png', label: 'Export PNG', ext: '.png', onExport: () => exportDrawing('png') }, { id: 'svg', label: 'Export SVG', ext: '.svg', onExport: () => exportDrawing('svg') }, { id: 'dxf', label: 'Export DXF', ext: '.dxf', onExport: () => exportDrawing('dxf') }, { id: 'all', label: 'Export all sheets PDF', ext: '.pdf', onExport: () => exportDrawing('all') }]} />
    </div>
    <details className="mb-4 border border-line bg-bg-raised p-4" onToggle={event => setReviewOpen(event.currentTarget.open)}>
      <summary className="cursor-pointer text-sm font-medium">Coordination review{reviewOpen ? ` · ${clashes.length} checks to review` : ''}</summary>
      {reviewOpen && (clashes.length ? <div className="mt-3 grid gap-3">
        <label className="grid gap-1 text-xs text-ink-dim">Choose an issue to locate it on the plan
          <select value={activeClash?.id ?? ''} className="min-w-0 border border-line bg-bg px-3 py-2 text-ink" onChange={e => focusClash(e.target.value)}>
            <option value="">Select a clash</option>
            {clashes.map(issue => <option key={issue.id} value={issue.id}>{issue.severity} · {clashTypeLabel(issue.type)} · {issue.rule}</option>)}
          </select>
        </label>
        {activeClash && <div className="space-y-3">
          <p className="text-sm text-ink-dim">{activeClash.suggestion}</p>
          <dl className="grid gap-2 sm:grid-cols-2">{([activeClash.itemA, activeClash.itemB]).map((id, index) => {
            const layer = index === 0 ? activeClash.layerA : activeClash.layerB
            const elevation = elevations[index]
            const wall = model.wallSections.find(item => item.id === id)
            const symbol = model.symbols.find(item => item.id === id)
            const route = model.utilities.find(item => item.id === id)
            const value = wall ? `${Math.round(wall.base)}–${Math.round(wall.base+wall.height)} mm wall extent` :
              typeof elevation === 'number' ? `${Math.round(elevation).toLocaleString()} mm relative to the floor datum` :
              symbol ? 'Verify the fixture or device mounting height.' :
              route?.layer === 'drainage' ? 'Verify the pipe invert elevation at the crossing.' :
              route ? 'Verify the run height at the crossing.' : 'Verify the elevation at this location.'
            return <div key={id} className="border-l-4 bg-bg-inset p-3 text-xs" style={{ borderColor: index === 0 ? '#a05e3d' : '#586992' }}>
              <dt>{wall ? 'Wall section' : `${t(UTILITY_LAYERS[layer].label)} · ${symbol?.type ?? (route ? 'Route' : 'Building element')}`}</dt>
              <dd className="mt-1 text-ink-dim">{value}</dd>
            </div>
          })}</dl>
          <div className="flex flex-wrap items-center gap-2">
            <button className={button} type="button" onClick={() => host.current?.scrollIntoView({ block: 'center' })}>View highlighted objects</button>
            {activeClash.certainty === 'concept-model' && !candidate && <button className={button} type="button" onClick={() => {
              const value = evaluateDetour(activeClash)
              setDetour(value ? { model, value } : null)
              setSessionMessage(value ? '' : 'No checked detour is available within this room.')
            }}>Preview detour</button>}
            {candidate && <>
              <button className={button} type="button" onClick={() => {
                const checked = evaluateDetour(activeClash)
                if (!checked) return
                changeDrawing(doc => { doc.planning = checked.input })
                setDetour(null); setClashId(''); setSessionMessage('Detour applied. Use drawing undo to revert.')
              }}>Apply detour</button>
              <button className={button} type="button" onClick={() => setDetour(null)}>Cancel preview</button>
              <span className="text-xs text-ink-dim">Dashed green route · {candidate.remaining} checks remain across this floor</span>
            </>}
          </div>
        </div>}
        {sessionMessage && <p role="status" className="text-xs text-ink-dim">{sessionMessage}</p>}
      </div> : <p className="mt-2 text-sm text-ink-dim">No clashes flagged on this floor.{sessionMessage && ` ${sessionMessage}`}</p>)}
    </details>
    {riserOpen && <div className="mb-3 flex flex-wrap gap-2">{DRAWING_LAYERS.map(key => <button key={key} className={`${button} ${visible[key] ? 'bg-accent text-bg' : ''}`} aria-pressed={visible[key]} onClick={() => changeDrawing(d => { d.layers[key].visible = !d.layers[key].visible })}>{t(UTILITY_LAYERS[key].label)}</button>)}</div>}
    {riserOpen && <UtilityRiserDiagram models={drawing.imported ? [model] : models.map(m => m.floor.level === model.floor.level ? model : m)} visible={visible} currentLevel={model.floor.level} project={project} />}
    {sheetOpen && <UtilityDrawingWorkbench model={model} document={drawingDoc} change={changeDrawing} sheets={sheetResult.pages} sheetError={sheetResult.error} busy={exportBusy} onExport={exportDrawing} onSave={saveProject} onLoad={loadProject} onHelp={() => setHelpOpen(true)} undo={drawing.undo} redo={drawing.redo} canUndo={drawing.canUndo} canRedo={drawing.canRedo} onPrint={printDrawing} />}
    {!sheetOpen && !riserOpen && <button className={`${button} fixed bottom-4 left-1/2 z-30 -translate-x-1/2 bg-accent text-bg shadow-lg lg:hidden`} aria-expanded={panelsOpen} onClick={() => setPanelsOpen(v => !v)}>{t('Utility panels')} {panelsOpen ? '−' : '+'}</button>}
    {panelsOpen && !sheetOpen && !riserOpen && <button aria-label={t('Close utility panels')} className="fixed inset-0 z-30 bg-black/30 lg:hidden" onClick={() => setPanelsOpen(false)} />}
    {!sheetOpen && !riserOpen && <div className="mb-3 flex flex-wrap gap-2 lg:hidden">{DRAWING_LAYERS.map(key => <button key={key} className={`${button} ${visible[key] ? 'bg-accent text-bg' : 'bg-bg'}`} aria-pressed={visible[key]} onClick={() => { changeDrawing(d => { d.layers[key].visible = !d.layers[key].visible }); select(null) }}><span className="mr-2 inline-block h-2 w-2" style={{ background: UTILITY_LAYERS[key].color }} />{t(UTILITY_LAYERS[key].label)}</button>)}</div>}
    {!sheetOpen && !riserOpen && <div className="mb-3 flex flex-wrap items-center gap-x-6 gap-y-2 border border-line bg-bg-raised px-4 py-3 text-xs text-ink-dim"><span><span className="mr-2 font-mono text-ink-faint">01</span>{t('Choose a service')}</span><span><span className="mr-2 font-mono text-ink-faint">02</span>{t('Focus a room')}</span><span><span className="mr-2 font-mono text-ink-faint">03</span>{t('Select a point to trace or edit')}</span><div className="ml-auto flex gap-2"><button className={button} disabled={!drawing.canUndo} onClick={drawing.undo}>{t('Undo')}</button><button className={button} disabled={!drawing.canRedo} onClick={drawing.redo}>{t('Redo')}</button></div></div>}
    <div className={`${sheetOpen || riserOpen ? 'hidden' : 'grid'} gap-5 lg:grid-cols-[230px_minmax(0,1fr)]`}>
      <aside className={`${panelsOpen ? 'fixed inset-x-0 bottom-0 z-40 max-h-[80dvh] overflow-y-auto' : 'hidden'} order-2 border border-line bg-bg p-4 lg:static lg:order-none lg:block lg:max-h-none`} aria-label={t('Utility controls')}>
        <button className={`${button} mb-3 w-full lg:hidden`} onClick={() => setPanelsOpen(false)}>{t('Close utility panels')}</button>
        <UtilityLayerPanel document={drawingDoc} change={changeDrawing} onSelectClear={() => select(null)} />
        {!DRAWING_LAYERS.some(key => visible[key]) && <p role="status" className="mt-3 text-xs leading-relaxed text-ink-dim">{t('Choose a utility layer to view its connections.')}</p>}
        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3 lg:grid-cols-1"><label className="block text-xs text-ink-dim">{t('Room filter')}<select className="mt-2 min-h-11 w-full border border-line bg-bg px-2 text-ink" value={room} onChange={e => {
          const id = e.target.value, focused = model.floor.rooms.find(rm => rm.id === id)
          setRoom(id); select(null)
          if (!focused) { setBox(null); return }
          const r = focused.rect, w = Math.max(r.w + 1800, (r.h + 1800) * width / height), h = w * height / width
          setBox({ x: r.x + r.w / 2 - w / 2, y: r.y + r.h / 2 - h / 2, w, h })
        }}><option value="all">{t('All rooms')}</option>{model.floor.rooms.map(rm => <option key={rm.id} value={rm.id}>{t(rm.name)}</option>)}</select></label>
        {visible.electrical && <label className="block text-xs text-ink-dim">{t('Circuit filter')}<select aria-label={t('Circuit filter')} className="mt-2 min-h-11 w-full border border-line bg-bg px-2 text-ink" value={circuit} disabled={!visible.electrical} onChange={e => { setCircuit(e.target.value); select(null) }}><option value="all">{t('All circuits')}</option>{model.circuits.map(c => <option key={c.id} value={c.id}>{c.tag} · {t(c.name)}</option>)}</select></label>}
        {visible.fire_alarm && <label className="block text-xs text-ink-dim">{t('Zone filter')}<select aria-label={t('Zone filter')} className="mt-2 min-h-11 w-full border border-line bg-bg px-2 text-ink" value={zone} disabled={!visible.fire_alarm} onChange={e => { setZone(e.target.value); select(null) }}><option value="all">{t('All zones')}</option>{model.zones.map(z => <option key={z.id} value={z.id}>{z.tag} · {t(z.name)}</option>)}</select></label>}</div>
        {visible.fire_alarm && <div className="mt-4 border-y border-line py-2">{([[showCoverage, setShowCoverage, 'Show coverage'], [showEvacuation, setShowEvacuation, 'Show evacuation routes']] as const).map(([value, setter, label]) => <label key={label} className="flex min-h-11 items-center gap-2 text-xs"><input type="checkbox" className="accent-accent" checked={value} disabled={!visible.fire_alarm} onChange={e => { setter(e.target.checked); select(null); setTooltip(null);  }} />{t(label)}</label>)}</div>}
        {visible.water_supply && <label className="mt-4 block text-xs text-ink-dim">{t('Water supply filter')}<select className="mt-2 min-h-11 w-full border border-line bg-bg px-2" value={water} onChange={e => { setWater(e.target.value); select(null) }}><option value="all">{t('All supplies')}</option>{model.waterNetworks.map(n => <option key={n.id} value={n.id}>{n.tag} · {t(n.name)}</option>)}</select></label>}
        <label className="mt-4 block text-xs text-ink-dim">{t('Select a connection')}<select className="mt-2 min-h-11 w-full border border-line bg-bg px-2 text-ink" value={run?.id ?? shown.find(u => selectionForRun(u) === selected)?.id ?? ''} onChange={e => { const selectedRun = shown.find(u => u.id === e.target.value); select(selectedRun ? selectionForRun(selectedRun) : null) }}><option value="">{t('No selection')}</option>{shown.map(u => <option key={u.id} value={u.id}>{selectedName(u)}</option>)}</select></label>
        {run && run.layer !== 'drainage' && <div aria-live="polite" className="mt-4 border-t border-line pt-4 text-xs"><p className="break-all font-mono text-[10px]">{run.id}</p><p className="mt-2">{selectedName(run)}</p>{runInfo(model, run).lines.slice(2).map((line, i) => <p key={i} className="mt-2 text-ink-dim">{line}</p>)}<button className={`${button} mt-3 w-full`} onClick={() => select(null)}>{t('Clear selection')}</button></div>}
        {selectedCircuit && <section aria-label={t('Circuit details')} aria-live="polite" className="mt-4 border-t border-line pt-4 text-xs">
          <h3 className="font-display text-lg" style={{ color: selectedCircuit.color }}>{selectedCircuit.tag} · {t(selectedCircuit.name)}</h3>
          <dl className="mt-3 grid grid-cols-2 gap-2"><dt className="text-ink-faint">{t('Breaker rating')}</dt><dd>{selectedCircuit.breaker}</dd><dt className="text-ink-faint">{t('Wire size')}</dt><dd>{wireLabel(selectedCircuit.wireSize)}</dd><dt className="text-ink-faint">{t('Connected loads')}</dt><dd>{connected.length} / {selectedCircuit.loads.length} {t('planned')}</dd></dl>
          <p className="mt-3 text-ink-dim">{t(selectedCircuit.status === 'needs-review' ? 'Some loads need a door/routing review.' : 'Concept circuit · not an electrical design approval.')}</p>
          <ul className="mt-3 space-y-2">{selectedCircuit.loads.map(id => { const symbol = model.symbols.find(s => s.id === id); return symbol?.layer === 'electrical' && <li key={id}>{t(symbol.label)} · {t(model.floor.rooms.find(rm => rm.id === symbol.roomId)?.name)}{!connected.includes(id) && ` · ${t('Routing pending')}`}</li> })}</ul>
          <button className={`${button} mt-3 w-full`} onClick={() => select(null)}>{t('Clear selection')}</button>
        </section>}
        {selectedZone && <section aria-label={t('Zone details')} aria-live="polite" className="mt-4 border-t border-line pt-4 text-xs">
          <h3 className="font-display text-lg" style={{ color: selectedZone.color }}>{selectedZone.tag} · {t(selectedZone.name)}</h3>
          <dl className="mt-3 grid grid-cols-2 gap-2"><dt className="text-ink-faint">{t('Device count')}</dt><dd>{selectedZone.devices.length}</dd><dt className="text-ink-faint">{t('Cable type')}</dt><dd>{selectedZone.cableType}</dd><dt className="text-ink-faint">{t('Loop status')}</dt><dd>{t(selectedZone.loopStatus === 'closed' ? 'Closed concept loop' : 'Incomplete · review doors')}</dd></dl>
          <ul className="mt-3 space-y-2">{selectedZone.devices.map(id => { const s = model.symbols.find(s => s.id === id); return s?.layer === 'fire_alarm' && <li key={id}>{t(s.label)} · {t(model.floor.rooms.find(r => r.id === s.roomId)?.name)}</li> })}</ul>
          <p className="mt-3 text-ink-dim">{t('Sprinklers, extinguishers and exit signs are standalone safety equipment, not alarm-loop devices.')}</p>
          <button className={`${button} mt-3 w-full`} onClick={() => select(null)}>{t('Clear selection')}</button>
        </section>}
        {selectedExit && <section aria-label={t('Evacuation route details')} aria-live="polite" className="mt-4 border-t border-line pt-4 text-xs"><h3 className="font-display text-lg">{t('Evacuation route')} · {t(model.floor.rooms.find(r => r.id === selectedExit.fromRoomId)?.name)}</h3><p className="mt-3">{t(selectedExit.status === 'concept' ? 'Door-connected concept route' : selectedExit.reason ?? 'Route needs review')}</p>{selectedExit.status === 'concept' && <p className="mt-2">{(pathLength(selectedExit.path) / 1000).toFixed(1)} m · {t('Along represented doors')}</p>}<button className={`${button} mt-3 w-full`} onClick={() => select(null)}>{t('Clear selection')}</button></section>}
        {selectedCoverage && <section aria-label={t('Coverage details')} aria-live="polite" className="mt-4 border-t border-line pt-4 text-xs"><h3 className="font-display text-lg">{t('Coverage details')} · {t(model.floor.rooms.find(r => r.id === selectedCoverage.roomId)?.name)}</h3><p className="mt-3">{t(selectedCoverage.status === 'partial' ? 'Partial concept coverage' : 'Not covered')}</p><p className="mt-2 text-ink-dim">{t('Concept coverage only; professional fire design required.')}</p><button className={`${button} mt-3 w-full`} onClick={() => select(null)}>{t('Clear selection')}</button></section>}
        {visible.fire_alarm && <details className="mt-4 border-t border-line pt-2 text-[11px] text-ink-dim"><summary className="min-h-11 cursor-pointer py-3">{t('Fire concept assumptions')}</summary><p>{t('Fire coverage: smoke 7.5 m / heat 5 m. Concept radii only; walls limit coverage.')}</p><p className="mt-2">{t('Wet-area exemption and evacuation routes are concept assumptions; professional review required.')}</p><p className="mt-2">{t('Sprinkler hydraulics, alarm engineering, exit widths and stair discharge are not validated.')}</p><a className="mt-3 inline-block min-h-11 underline" href="https://www.usfa.fema.gov/prevention/home-fires/prepare-for-fire/home-fire-escape-plans/index.html" target="_blank" rel="noopener noreferrer">{t('General fire escape guidance')} ↗</a></details>}
        {selectedWater && <section aria-label={t('Water supply details')} aria-live="polite" className="mt-4 border-t border-line pt-4 text-xs"><h3 className="font-display text-lg" style={{ color: selectedWater.color }}>{selectedWater.tag} · {t(selectedWater.name)}</h3><dl className="mt-3 grid grid-cols-2 gap-2"><dt>{t('Branch pipe')}</dt><dd>Ø{selectedWater.branchDiameterMm} mm</dd><dt>{t('Main / riser')}</dt><dd>Ø{selectedWater.riserDiameterMm} mm</dd><dt>{t('Material')}</dt><dd>{t(selectedWater.material)}</dd><dt>{t('Source status')}</dt><dd>{t('Source unverified')}</dd></dl>{selectedWater.heatSource && <p className="mt-3">{t('Heater specification')}: {t(selectedWater.heatSource)} · {t('Position unverified')}</p>}<p className="mt-3 text-ink-dim">{t('Water routes are proposals. Upstream supply, heater location and hydraulic design require review.')}</p>{selectedWater.unroutedFixtures.length > 0 && <p className="mt-2">{selectedWater.unroutedFixtures.length} · {t('Routing pending')}</p>}<button className={`${button} mt-3 w-full`} onClick={() => select(null)}>{t('Clear selection')}</button></section>}
        {(visible.drainage || visible.electrical || planning.reviews.length > 0) && <details className="mt-4 border-t border-line text-xs"><summary className="min-h-11 cursor-pointer py-3">{t('Review needed')}</summary><p className="mb-3 leading-relaxed text-ink-dim">{t('Open Technical settings & review below the plan for missing inputs, locations and suggested corrections.')}</p>{[...new Set([...(visible.drainage ? model.drainageDesign?.checks.filter(c => c.status !== 'Pass').map(c => c.category) ?? [] : []), ...(visible.electrical ? model.electricalDesign?.checks.filter(c => c.status !== 'Pass').map(c => c.category) ?? [] : [])])].map(category => <p key={category} className="border-t border-line py-2 text-ink-dim">{t(category)}</p>)}{planning.reviews.map(r => <p key={r.id} className="mb-2 break-words text-ink-dim">{t(r.reason)}</p>)}</details>}
        {visible.water_supply && <p className="mt-2 text-[11px] leading-relaxed text-ink-faint">{t('Water routes are proposals. Upstream supply, heater location and hydraulic design require review.')}</p>}
      </aside>
      <div className="min-w-0 self-start border border-line">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-bg px-4 py-3 text-xs"><span>{t(model.floor.name)} · {t('Utility plan')}</span><span className="text-ink-dim">{shown.length} {t('connections')}</span><label className="flex min-h-11 items-center gap-2"><input type="checkbox" className="accent-accent" checked={drainageTechnical} onChange={e => setDrainageTechnical(e.target.checked)} />{t('Technical view')}</label></div>
        {visible.drainage && model.drainageDesign && <div className="border-b border-line bg-bg-raised p-3 sm:px-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-1 font-mono text-[9px] uppercase tracking-widest text-ink-faint">{t('Focus drains')}</span>
            <button className={`${button} ${room === 'all' ? 'border-line-strong bg-bg-inset' : ''}`} aria-pressed={room === 'all'} onClick={() => focusRoom('all')}>{t('Whole floor')}</button>
            {drainageRooms.map(r => <button key={r.id} className={`${button} ${room === r.id ? 'border-line-strong bg-bg-inset' : ''}`} aria-pressed={room === r.id} onClick={() => focusRoom(r.id)}>{t(r.name)}</button>)}
          </div>
          <div className="mt-2.5 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-line pt-2.5 text-[11px] text-ink-dim">
            {Object.entries(DRAINAGE_DISPLAY).filter(([key]) => model.drainageDesign!.input.visible[key as keyof typeof DRAINAGE_DISPLAY] && model.drainageDesign!.pipes.some(p => p.service === key)).map(([key, style]) => (
              <span key={key} className="flex items-center gap-1.5">
                <svg width="22" height="6" aria-hidden="true"><path d="M0 3H22" stroke={DRAINAGE_COLORS[key as keyof typeof DRAINAGE_COLORS]} strokeWidth={style.width} strokeDasharray={style.dash} /></svg>
                <strong className="font-medium text-ink">{t(style.label)}</strong>
                <span className="text-[10px] text-ink-faint">({t(style.description)})</span>
              </span>
            ))}
            <span className="flex items-center gap-1.5">
              <svg width="16" height="16" viewBox="-8 -8 16 16" aria-hidden="true">
                <circle r="7" fill="white" stroke={DRAINAGE_COLORS.waste} strokeWidth="1.4" />
                <circle r="3.5" fill="none" stroke={DRAINAGE_COLORS.waste} strokeWidth="0.8" strokeDasharray="1.5 1.5" />
                <path d="M-2.5 0h5M0 -2.5v5" stroke={DRAINAGE_COLORS.waste} strokeWidth="0.8" strokeLinecap="round" />
              </svg>
              <strong className="font-medium text-ink">{t('Trap / Floor Drain')}</strong>
              <span className="text-[10px] text-ink-faint">({t('Water seal blocks odor')})</span>
            </span>
            <span className="flex items-center gap-1.5">
              <svg width="16" height="16" viewBox="-8 -8 16 16" aria-hidden="true">
                <circle r="7" fill="white" stroke={DRAINAGE_COLORS.soil} strokeWidth="1.5" />
                <circle r="3.5" fill={DRAINAGE_COLORS.soil} fillOpacity="0.18" stroke={DRAINAGE_COLORS.soil} strokeWidth="0.8" />
                <path d="M0 -2.2v4.2m-1.6 -1.4l1.6 1.4l1.6 -1.4" fill="none" stroke={DRAINAGE_COLORS.soil} strokeWidth="1.1" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <strong className="font-medium text-ink">{t('Vertical Stack (↓)')}</strong>
              <span className="text-[10px] text-ink-faint">({t('Drop to ground sewer')})</span>
            </span>
          </div>
        </div>}
        <div ref={host} className="relative h-[480px] overflow-hidden bg-bg-inset sm:h-[580px]" style={{ touchAction: 'none' }}>
          <div className="absolute inset-0 bg-white">
            {placing && <div role="status" className="absolute left-3 top-3 z-10 max-w-[65%] border border-line bg-bg p-3 text-xs shadow-sm">{t('Click the plan to place the point. Escape cancels.')}<button className="ml-2 min-h-11 underline" onClick={() => { setPlacing(false); pickPosition.current = null }}>{t('Cancel')}</button></div>}
            <div className="h-full w-full" tabIndex={0} role="region" aria-label={t('Interactive utility plan')} onKeyDown={e => { if (e.target !== e.currentTarget && e.key !== 'Escape') return; if (e.key === 'Escape') select(null); else if (e.key === '+' || e.key === '=') { e.preventDefault(); zoom(.8) } else if (e.key === '-') { e.preventDefault(); zoom(1.25) } else if (e.key.startsWith('Arrow')) { e.preventDefault(); setBox(b => { const old = b ?? fit; return { ...old, x: old.x + (e.key === 'ArrowRight' ? .05 : e.key === 'ArrowLeft' ? -.05 : 0) * old.w, y: old.y + (e.key === 'ArrowDown' ? .05 : e.key === 'ArrowUp' ? -.05 : 0) * old.h } }) } }}
              onPointerDown={e => { pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); gesture.current = { ...gestureNow(), travel: 0, moved: false, run: (e.target as Element).closest('[data-run-id]')?.getAttribute('data-run-id') ?? null }; e.currentTarget.setPointerCapture(e.pointerId); setTooltip(null) }}
              onPointerMove={e => { if (!pointers.current.has(e.pointerId) || !gesture.current) return; const before = gesture.current; pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); const now = gestureNow(), dx = now.x - before.x, dy = now.y - before.y; setBox(b => { const old = b ?? fit; return { ...old, x: old.x - dx * old.w / width, y: old.y - dy * old.h / height } }); if (now.distance && before.distance) zoom(before.distance / now.distance); gesture.current = { ...before, ...now, travel: before.travel + Math.hypot(dx, dy), moved: before.moved || before.travel + Math.hypot(dx, dy) > 5 || pointers.current.size > 1 } }}
              onPointerUp={e => { const g = gesture.current; pointers.current.delete(e.pointerId); if (g && !g.moved) { if (placing && pickPosition.current) { const bounds = e.currentTarget.getBoundingClientRect(); pickPosition.current({ x: Math.round(current.x + (e.clientX - bounds.left) / bounds.width * current.w), y: Math.round(current.y + (e.clientY - bounds.top) / bounds.height * current.h) }); setPlacing(false); pickPosition.current = null; document.getElementById('utility-point-editor')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }) } else select(g.run) }; gesture.current = pointers.current.size ? { ...gestureNow(), travel: 0, moved: true, run: null } : null }} onPointerCancel={e => { pointers.current.delete(e.pointerId); gesture.current = null }}>
              <UtilitySheet {...sheet} review={activeClash ? { clash: activeClash, path: candidate?.path } : undefined} box={current} scale={scale} onSelect={select} onHover={hover} />
            </div>
            <div className="absolute right-3 top-3 flex gap-1">{[['−', 'Zoom out', 1.25], ['+', 'Zoom in', .8], ['↗', 'Fit drawing', 0]].map(([label, name, factor]) => <button key={String(name)} className={`${button} min-w-11 bg-bg-raised`} aria-label={t(String(name))} onClick={() => factor ? zoom(Number(factor)) : setBox(null)}>{label}</button>)}</div>
            <details className="absolute bottom-3 right-3 max-h-[300px] max-w-[250px] overflow-y-auto border border-line bg-bg-raised p-3 text-xs"><summary className="flex min-h-11 cursor-pointer items-center">{t('Legend')}</summary><div className="mt-3 space-y-2">{legend.map((entry, i) => <div key={i} className="flex items-center gap-2"><svg viewBox="-14 -14 28 28" width={24} height={24} aria-hidden="true">{entry.symbol ? <UtilitySymbolGlyph type={entry.symbol} color={entry.color} /> : <path d="M-12 0h24" stroke={entry.color} strokeWidth={2} strokeDasharray={entry.dash ?? undefined} />}</svg><span style={{ color: entry.color }}>{t(entry.label)}</span></div>)}<p className="text-ink-faint">{t('Drainage arrows show flow; wire bridges show crossings without junctions.')}</p></div></details>
            {tooltip && <UtilityHoverCard info={tooltip.info} x={tooltip.x} y={tooltip.y} width={width} height={height} />}

          </div>
        </div>
        {trace.runs.length > 0 && <div className="flex flex-wrap items-center gap-3 border-t border-line bg-bg-raised px-4 py-3 text-xs" role="status"><span>{t('Connection trace')} · {trace.runs.length} {t('connections')} · {trace.lengthM.toFixed(1)} m</span><span className="text-ink-dim">{t('Highlighted routes belong to the selected circuit or service.')}</span>{selected?.startsWith('point:') && <a className={`${button} ml-auto`} href="#utility-point-editor">{t('Edit a point')}</a>}<button className={button} onClick={() => select(null)}>{t('Clear selection')}</button></div>}
        {visible.drainage && <DrainageMapDetails model={model} selected={selected} scale={scale} select={select} />}
      </div>
    </div>
    {!sheetOpen && !riserOpen && <UtilityPointEditor base={drawing.model} model={model} document={drawingDoc} room={room} selected={selected} change={changeDrawing} select={select} requestPick={callback => { pickPosition.current = callback; setPlacing(true); host.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }) }} />}
    {!sheetOpen && !riserOpen && <details className="mt-5 border border-line bg-bg"><summary className="min-h-11 cursor-pointer px-4 py-3 font-display text-lg">{t('Technical settings & review')}</summary><div className="p-3 sm:p-5">    {visible.drainage && model.drainageDesign && <DrainageWorkbench model={drawing.model} design={model.drainageDesign} change={edit => { const next = structuredClone(drawingDoc.drainage); edit(next); const parsed = drainageInputsSchema.safeParse(next); if (!parsed.success) { setError('This drainage input is outside the supported range. No data was changed.'); return } changeDrawing(doc => { doc.drainage = parsed.data }); setError('') }} focus={(p, id) => { setSheetOpen(false); setSelected(model.drainageDesign?.pipes.find(pipe => pipe.from === id)?.id ?? id); if (p) setBox({ x: p.x - 3000, y: p.y - 3000 * height / width, w: 6000, h: 6000 * height / width }) }} />}
    {visible.electrical && model.electricalDesign && <ElectricalWorkbench model={model} design={model.electricalDesign} apply={input => changeDrawing(doc => { doc.electrical = input })} focus={(p, selection) => { setSheetOpen(false); const run = model.utilities.find(r => r.id === selection); setSelected(run ? selectionForRun(run) : selection || null); if (p) setBox({ x: p.x - 3000, y: p.y - 3000 * height / width, w: 6000, h: 6000 * height / width }) }} />}
</div></details>}
    {printed && <><style>{`@media print { .utility-export-sheet { width: ${printed.w}mm !important; height: ${printed.h}mm !important; } .utility-export-sheet svg { width: ${printed.w}mm !important; height: ${printed.h}mm !important; } @page utility-sheet { size: ${printed.w}mm ${printed.h}mm; margin: 0; } }`}</style><div className="utility-export-sheet hidden" dangerouslySetInnerHTML={{ __html: serializeDrawingSheet(printed) }} /></>}
    <dialog ref={helpDialog} onCancel={() => setHelpOpen(false)} className="m-auto max-h-[90dvh] w-[min(500px,94vw)] overflow-y-auto border border-line bg-bg p-6 text-ink backdrop:bg-black/40" aria-labelledby="utility-shortcut-title"><div className="flex items-center justify-between gap-3"><h2 id="utility-shortcut-title" className="font-display text-2xl">{t('Keyboard shortcuts')}</h2><button className={button} onClick={() => setHelpOpen(false)}>{t('Close')}</button></div><dl className="mt-5 grid grid-cols-[90px_1fr] gap-3 text-sm">{[['1–4', 'Toggle service layers'], ['G', 'Show grid'], ['Ctrl+Z/Y', 'Undo / redo drawing'], ['Ctrl+S', 'Save project JSON'], ['?', 'Shortcut help'], ['Esc', 'Close panels or clear selection']].map(([key, value]) => <div key={key} className="contents"><dt className="font-mono text-xs">{key}</dt><dd>{t(value)}</dd></div>)}</dl></dialog>
    {sessionMessage && <p role="status" className="mt-3 text-xs text-ink-faint">{t(sessionMessage)}</p>}
    {error && <p role="alert" className="mt-3 text-sm text-bad">{t(error)}</p>}
    {!model.utilities.length && <p role="status" className="mt-4 border border-line p-4 text-sm">{t('No routable wet-room fixtures on this floor. Choose another floor or edit the 2D plan.')}</p>}
  </div>
}
