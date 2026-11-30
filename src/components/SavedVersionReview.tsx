import { useState } from 'react'
import { Link } from 'react-router-dom'
import type { Project, Version } from '@/state/projects.ts'

const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0, signDisplay: 'exceptZero' })

function VersionChanges({ current, previous }: { current: Version; previous?: Version }) {
  if (!current.summary || !previous?.summary) return null
  const keyRooms = (version: Version) => new Map(version.summary?.floors.flatMap(f => f.rooms.map(r => [`${f.level}:${r.id}`,r] as const)))
  const before = keyRooms(previous), after = keyRooms(current)
  const geometry = (room: ReturnType<typeof before.get>) => room && [room.x, room.y, room.w, room.h].join(',')
  const changed = new Set([...new Set([...before.keys(), ...after.keys()])].filter(key => geometry(before.get(key)) !== geometry(after.get(key))))
  const floor = current.summary.floors.find(f => f.rooms.some(r => changed.has(`${f.level}:${r.id}`))) ?? current.summary.floors[0]
  const roofChanged = current.summary.design?.roof !== previous.summary.design?.roof ||
    current.core.brief.facadeDesign?.facadeStyle !== previous.core.brief.facadeDesign?.facadeStyle
  const finishChanged = current.core.brief.finish !== previous.core.brief.finish ||
    JSON.stringify(current.core.brief.specs.overrides) !== JSON.stringify(previous.core.brief.specs.overrides)
  const cost = current.review && previous.review ? current.review.estimatedCost-previous.review.estimatedCost : 0
  const description = [
    changed.size && `${changed.size} room footprints changed`, roofChanged && 'Exterior changed',
    finishChanged && 'Specifications changed', Math.abs(cost)>=1 && `${money.format(cost)} estimate`,
  ].filter(Boolean)
  if (!description.length) return null
  return <div className="mt-1 flex items-center gap-2 text-xs text-ink-dim">
    {floor && changed.size > 0 && <svg viewBox={`0 0 ${current.summary.plot.widthM*1000} ${current.summary.plot.depthM*1000}`} className="h-10 w-12 shrink-0 bg-bg-inset" role="img" aria-label={`Changed rooms on ${floor.name}`}>
      {floor.rooms.map(r => <rect key={r.id} x={r.x} y={r.y} width={r.w} height={r.h} stroke="#58665e" strokeWidth={75} fill={changed.has(`${floor.level}:${r.id}`) ? '#759786' : '#dedfd9'} />)}
      {previous.summary.floors.find(f => f.level===floor.level)?.rooms.filter(r => changed.has(`${floor.level}:${r.id}`) && !after.has(`${floor.level}:${r.id}`))
        .map(r => <rect key={r.id} x={r.x} y={r.y} width={r.w} height={r.h} stroke="#94705c" strokeWidth={100} strokeDasharray="220 140" fill="none" />)}
    </svg>}
    <span>{description.join(' · ')}</span>
  </div>
}

export function SavedVersionReview({ project, version, previous }: { project: Project; version: Version; previous?: Version }) {
  const storageKey = `formstead.version-review:${project.id}:${version.id}:${version.at}`
  const [link, setLink] = useState(() => {
    try {
      const saved = localStorage.getItem(storageKey)
      return saved && /^\/share\/project\/[a-f0-9]{64}$/.test(saved) ? saved : ''
    } catch { return '' }
  })
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const share = async () => {
    if (!version.review || busy) return
    setBusy(true); setStatus('')
    try {
      const response = await fetch('/api/project-reviews', { method:'POST', headers:{'content-type':'application/json'},
        body:JSON.stringify({...version.review, project:project.name, revision:version.label, date:version.at}) })
      const data = await response.json()
      if (!response.ok || typeof data.path !== 'string') throw new Error(data.error)
      setLink(data.path)
      try { localStorage.setItem(storageKey, data.path) } catch { /* The link is still usable. */ }
    } catch {
      setStatus('Could not create a review link. Try again when the project server is available.')
    } finally { setBusy(false) }
  }
  return <div>
    <VersionChanges current={version} previous={previous} />
    {version.review && <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
      {!link ? <button type="button" disabled={busy} onClick={() => void share()} className="border border-line px-2 py-1 hover:border-line-strong">{busy ? 'Creating link…' : 'Create review link'}</button>
      : <>
        <Link to={link} target="_blank" rel="noopener noreferrer" className="underline">Open review</Link>
        <button className="border border-line px-2 py-1" type="button" onClick={async () => {
          try { await navigator.clipboard.writeText(new URL(link,window.location.origin).href); setStatus('Link copied.') }
          catch { setStatus(new URL(link,window.location.origin).href) }
        }}>Copy link</button>
        <span className="text-ink-dim">Anyone with the link can view and comment.</span>
      </>}
      {status && <span role="status" className="break-all text-ink-dim">{status}</span>}
    </div>}
  </div>
}
