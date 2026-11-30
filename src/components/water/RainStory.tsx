import { useEffect, useState } from 'react'
import { rainfallYield, tankStep } from '@/lib/water/engineering.ts'
import type { RainCollection } from '@/lib/water/simpleSystem.ts'

const stages = ['Roof', 'Gutters', 'Downpipe and filter', 'Tank', 'Overflow']
const litres = (value: number) => `${Math.round(value).toLocaleString('en-IN')} L`

export function RainStory({ rain, rainfall, capacity, onRainfall, stage, onStage }: {
  rain: RainCollection; rainfall: number | null; capacity: number; onRainfall: (value: number) => void
  stage: number | null; onStage: (stage: number | null) => void
}) {
  const [playing, setPlaying] = useState(false)
  const [alternate, setAlternate] = useState(1000)
  const yieldForStorm = rainfall === null ? null : rainfallYield(rainfall, rain.areaM2, .85, .9)
  const stored = yieldForStorm ? tankStep(capacity, 0, yieldForStorm.collectedLitres, 0) : null
  const proposed = yieldForStorm ? tankStep(alternate, 0, yieldForStorm.collectedLitres, 0) : null
  const count = stored?.overflowLitres === 0 ? 4 : 5
  useEffect(() => {
    if (stage !== null && stage >= count) onStage(count-1)
  }, [count, stage, onStage])
  useEffect(() => {
    if (!playing || stage === null || stage >= count - 1) return
    const timer = window.setTimeout(() => onStage(stage + 1), 1500)
    return () => window.clearTimeout(timer)
  }, [playing, stage, count, onStage])
  return <article className="space-y-3 rounded-xl border border-line p-4">
    <h3 className="font-display text-lg">Follow a storm</h3>
    <div className="flex flex-wrap gap-2">{[10, 25, 50].map(mm => <button key={mm} type="button" aria-pressed={rainfall === mm} className="min-h-11 border border-line px-3 text-xs aria-pressed:bg-bg-inset" onClick={() => onRainfall(mm)}>{mm} mm</button>)}</div>
    {!rain.ready && <p className="text-xs text-ink-dim">The sequence shows typical rainwater flow. The 3D route needs a tank location on this plot.</p>}
    <ol className="flex flex-wrap gap-2">{stages.slice(0, count).map((name, index) => <li key={name}>
      <button type="button" aria-current={stage === index ? 'step' : undefined} onClick={() => {setPlaying(false);onStage(index)}} className="min-h-10 border border-line px-2 text-xs aria-[current=step]:border-accent aria-[current=step]:bg-bg-inset disabled:opacity-50">{name}</button>
    </li>)}</ol>
    <div className="flex gap-3"><button type="button" disabled={rainfall === null} className="min-h-11 border border-line px-3 text-xs disabled:opacity-50" onClick={() => {setPlaying(true);onStage(0)}}>Play storm</button>
      {stage !== null && <button type="button" className="min-h-11 text-xs underline" onClick={() => {setPlaying(false);onStage(null)}}>Clear highlight</button>}</div>
    {stored && proposed && <div className="space-y-2 border-t border-line pt-3 text-xs">
      <label className="flex items-center gap-2">Compare tank capacity
        <select value={alternate} onChange={e => setAlternate(+e.target.value)} className="min-h-10 border border-line bg-bg px-2">
          {[500,1000,1500,2000,3000,5000].map(size => <option key={size} value={size}>{litres(size)}</option>)}
        </select>
      </label>
      <table aria-live="polite" className="w-full text-right">
        <thead><tr><th className="text-left">Tank</th><th>Stored</th><th>Overflow</th></tr></thead>
        <tbody>
          <tr className="border-t border-line"><th className="py-2 text-left font-normal">Current · {litres(capacity)}</th><td>{litres(stored.storageLitres)}</td><td>{litres(stored.overflowLitres)}</td></tr>
          <tr><th className="py-2 text-left font-normal">Compare · {litres(alternate)}</th><td>{litres(proposed.storageLitres)}</td><td>{litres(proposed.overflowLitres)}</td></tr>
        </tbody>
      </table>
    </div>}
    <p className="text-xs text-ink-dim">Single storm, empty tank, 85% runoff and 90% collection efficiency. The overflow path is a concept layout.</p>
  </article>
}
