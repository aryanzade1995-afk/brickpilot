import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { issueAnchor, roomAnchor, routeAnchor, type ProjectReview, type ReviewComment } from '@/lib/projectReview.ts'

const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })

export function ProjectReviewPage() {
  const { token } = useParams()
  const [review, setReview] = useState<ProjectReview | null>(null)
  const [comments, setComments] = useState<ReviewComment[]>([])
  const [level, setLevel] = useState(0)
  const [anchor, setAnchor] = useState('project')
  const [name, setName] = useState('')
  const [message, setMessage] = useState('')
  const [loadError, setLoadError] = useState('')
  const [error, setError] = useState('')
  const [posting, setPosting] = useState(false)
  const endpoint = `/api/project-reviews/${token}`
  useEffect(() => {
    const controller = new AbortController()
    setReview(null); setLoadError(''); setAnchor('project'); setComments([])
    fetch(endpoint, { signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error()
      return await response.json() as { review: ProjectReview; comments: ReviewComment[] }
    }).then(data => { setReview(data.review); setComments(data.comments); setLevel(data.review.floors[0].level) })
      .catch(() => { if (!controller.signal.aborted) setLoadError('This project review is unavailable.') })
    return () => controller.abort()
  }, [endpoint])
  if (!review) return <main className="p-10 text-ink-dim" role="status">{loadError || 'Opening project review…'}</main>
  const floor = review.floors.find(item => item.level === level) ?? review.floors[0]
  const floorIssues = review.issues.filter(issue => issue.level === floor.level)
  const selectedIssue = floorIssues.find(issue => issueAnchor(issue.level, issue.id) === anchor)
  const routes = review.routes ?? []
  const floorRoutes = routes.filter(route => route.level === floor.level)
  const colors = { electrical: '#a57648', water_supply: '#426f91', drainage: '#526d61', fire_alarm: '#9d6555' }
  const anchoredComments = comments.filter(comment => comment.anchor === anchor)
  const selectAnchor = (value: string, floorLevel?: number) => {
    setAnchor(value)
    if (floorLevel !== undefined) setLevel(floorLevel)
  }
  return <main className="mx-auto max-w-6xl space-y-5 px-5 py-10 md:px-10">
    <meta name="referrer" content="no-referrer" />
    <meta name="robots" content="noindex,nofollow" />
    <header className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
      <div><p className="label">Formstead project review</p><h1 className="mt-2 font-display text-4xl">{review.project}</h1><p className="mt-1 text-sm text-ink-dim">{review.revision} · {new Date(review.date).toLocaleString()}</p></div>
      <div><p className="label">Concept estimate</p><p className="mt-1 font-display text-2xl">{currency.format(review.estimatedCost)}</p><p className="text-xs text-ink-dim">{review.rateVersion}</p></div>
    </header>
    <div className="grid gap-5 lg:grid-cols-2">
      <section className="border border-line bg-bg-raised p-4">
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-display text-xl">Selected plan</h2>
          <label className="text-xs">Floor <select value={floor.level} onChange={e => selectAnchor('project',+e.target.value)} className="border border-line bg-bg px-2 py-1">{review.floors.map(f => <option key={f.level} value={f.level}>{f.name}</option>)}</select></label>
        </div>
        <svg role="group" aria-label={floor.name} viewBox={`-180 -180 ${review.plot.widthM*1000+360} ${review.plot.depthM*1000+360}`} className="mx-auto my-3 max-h-80 w-full bg-bg-inset">
          <rect width={review.plot.widthM*1000} height={review.plot.depthM*1000} fill="none" stroke="#96988f" strokeWidth={24} strokeDasharray="70 65" />
          {floor.rooms.map(room => {
            const id = roomAnchor(floor.level,room.id)
            return <g key={id} role="button" tabIndex={0} aria-label={room.name} aria-pressed={anchor===id} className="cursor-pointer focus-visible:outline-accent" onClick={() => selectAnchor(id)}
              onKeyDown={e => { if (e.key==='Enter' || e.key===' ') {e.preventDefault();selectAnchor(id)} }}>
              <title>{room.name} · {room.areaSqm.toFixed(1)} m²</title>
              <rect x={room.x} y={room.y} width={room.w} height={room.h} fill={anchor===id ? '#9ab0a3' : '#dce5df'} stroke="#405248" strokeWidth={38} />
            </g>
          })}
          {floorRoutes.map(route => {
            const id = routeAnchor(floor.level,route.id)
            const active = anchor===id || selectedIssue?.routeIds?.includes(route.id)
            const points = route.path.map(p => `${p.x},${p.y}`).join(' ')
            return <g key={id} role="button" tabIndex={0} aria-label={route.label} aria-pressed={anchor===id} className="cursor-pointer focus-visible:outline-accent" onClick={() => selectAnchor(id)}
              onKeyDown={e => { if (e.key==='Enter' || e.key===' ') { e.preventDefault(); selectAnchor(id) } }}>
              <polyline points={points} fill="none" stroke="transparent" strokeWidth={150} />
              <polyline points={points} fill="none" stroke={colors[route.layer]} strokeWidth={active ? 100 : 45} opacity={active ? 1 : .4} pointerEvents="none" />
            </g>
          })}
          {selectedIssue && <circle cx={selectedIssue.x} cy={selectedIssue.y} r={240} fill="#9c6147" stroke="white" strokeWidth={48} pointerEvents="none" />}
        </svg>
        <p className="text-xs text-ink-dim">Select a room, utility route or issue to leave a comment in context.</p>
      </section>
      <section className="border border-line bg-bg-raised p-4">
        <h2 className="font-display text-xl">3D view</h2>
        {review.hero && <img src={review.hero} alt="Rendered view of the saved design" className="mt-3 max-h-80 w-full object-contain" />}
        {review.model && <a className="mt-3 inline-block text-sm underline" href={review.model}>Download 3D model</a>}
        {!review.hero && !review.model && <p className="mt-3 text-sm text-ink-dim">This version was saved without a matching 3D render.</p>}
      </section>
    </div>
    <div className="grid gap-5 lg:grid-cols-2">
      <section className="border border-line p-4"><h2 className="font-display text-xl">Utility issues · {review.totalIssues}</h2>
        <div className="mt-3 max-h-64 space-y-1 overflow-auto">
          {review.issues.map(issue => <button key={issueAnchor(issue.level,issue.id)} type="button" aria-pressed={anchor===issueAnchor(issue.level,issue.id)} onClick={() => selectAnchor(issueAnchor(issue.level,issue.id),issue.level)} className="block w-full border border-line px-3 py-2 text-left text-xs aria-pressed:bg-bg-inset">
            {review.floors.find(f => f.level===issue.level)?.name} · {issue.room ? `${issue.room} · ` : ''}{issue.label}
          </button>)}
          {!review.totalIssues && <p className="text-sm text-ink-dim">No issues flagged in the saved concept checks.</p>}
          {review.totalIssues>review.issues.length && <p className="text-xs text-ink-dim">Showing the first {review.issues.length} checks.</p>}
        </div>
      </section>
      <section className="border border-line p-4"><h2 className="font-display text-xl">Review comments</h2>
        <label className="mt-3 block text-xs">Comment on <select className="mt-1 block w-full border border-line bg-bg px-2 py-2" value={anchor} onChange={e => {
          const value = e.target.value
          const linkedFloor = value.split(':')[1]
          selectAnchor(value, linkedFloor !== undefined ? Number(linkedFloor) : undefined)
        }}>
          <option value="project">Whole project</option>
          {review.floors.map(f => <optgroup key={f.level} label={f.name}>{f.rooms.map(r => <option key={r.id} value={roomAnchor(f.level,r.id)}>{r.name}</option>)}</optgroup>)}
          {review.floors.map(floor => {
            const options = routes.filter(route => route.level===floor.level)
            return options.length > 0 && <optgroup key={`routes:${floor.level}`} label={`${floor.name} utility routes`}>
              {options.map((r,i) => <option key={routeAnchor(r.level,r.id)} value={routeAnchor(r.level,r.id)}>{r.label} · {i+1}</option>)}
            </optgroup>
          })}
          <optgroup label="Utility issues">{review.issues.map(i => <option key={issueAnchor(i.level,i.id)} value={issueAnchor(i.level,i.id)}>{i.room ? `${i.room} · ` : ''}{i.label}</option>)}</optgroup>
        </select></label>
        <ul className="mt-3 max-h-48 divide-y divide-line overflow-auto">{anchoredComments.map(comment => <li className="py-2 text-sm" key={comment.id}><strong>{comment.name}</strong><p className="whitespace-pre-wrap break-words text-ink-dim">{comment.message}</p></li>)}</ul>
        <form className="mt-3 grid gap-2" onSubmit={async e => {
          e.preventDefault()
          if (posting) return
          setPosting(true); setError('')
          try {
            const response = await fetch(`${endpoint}/comments`, { method: 'POST', headers: {'content-type':'application/json'}, body: JSON.stringify({anchor,name,message}) })
            const data = await response.json()
            if (!response.ok) throw new Error(data.error || 'Comment could not be posted.')
            setComments(current => [...current,data as ReviewComment]); setMessage('')
          } catch (err) { setError(err instanceof Error ? err.message : 'Comment could not be posted.') }
          finally { setPosting(false) }
        }}>
          <input className="border border-line bg-bg p-2 text-sm" aria-label="Your name" placeholder="Your name" required maxLength={80} value={name} onChange={e => setName(e.target.value)} />
          <textarea className="border border-line bg-bg p-2 text-sm" aria-label="Comment" placeholder="Comment" required maxLength={1600} value={message} onChange={e => setMessage(e.target.value)} />
          <button className="justify-self-start border border-line-strong px-3 py-2 text-sm" disabled={posting}>{posting ? 'Posting…' : 'Post comment'}</button>
          {error && <p role="alert" className="text-xs text-bad">{error}</p>}
        </form>
      </section>
    </div>
  </main>
}
