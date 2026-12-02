import { translate as translateUi, useLanguage } from '@/lib/i18n/index.ts'
import { HouseIdeaPreview } from './brief/HouseIdeaPreview.tsx'
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight, RotateCcw, Sparkles } from 'lucide-react'
import { BRIEF_STEPS } from '@/lib/model/brief.ts'
import { useStudio } from '@/state/studio.ts'
import { Button } from '@/components/ui/Button.tsx'
import { cx } from '@/lib/cx.ts'
import { useConceptProgress } from '@/state/directionsWorkerClient.ts'
import { CAPACITY_GUIDANCE } from '@/lib/engine/planner/fit.ts'
import { useBriefValidation } from '@/state/briefValidation.ts'
import { FitMeter } from '@/routes/brief/FitMeter.tsx'
import {
  EntryStep,
  FamilyStep,
  LevelsStep,
  LifestyleStep,
  ProjectStep,
  ReviewStep,
  RoomsStep,
  SiteStep,
  StyleStep,
} from './brief/steps.tsx'

const STEP_BODIES = [
  ProjectStep,
  SiteStep,
  FamilyStep,
  LevelsStep,
  RoomsStep,
  StyleStep,
  EntryStep,
  ReviewStep,
]

const STEP_TITLES = [
  'What are we planning?',
  'What controls the plot?',
  'Who lives here?',
  'How should the house stack?',
  'Which rooms, and what matters most?',
  'What character should shape it?',
  'How do you arrive?',
  'Review the brief',
]

type SubStep = { label: string; title: string; Body: () => React.JSX.Element; isNew?: boolean }

/** sub-tabs inside a top-level step — walked in order by Confirm / Back */
const SUBSTEPS: Partial<Record<number, SubStep[]>> = {
  2: [
    { label: 'Family', title: 'Who lives here?', Body: FamilyStep },
    { label: 'Lifestyle', title: 'How do you live day to day?', Body: LifestyleStep, isNew: true },
  ],
}

export function Brief() {
  useLanguage(s => s.language);

  const rail = useRef<HTMLDivElement>(null)
  const [railHeight,setRailHeight] = useState(150)
  useEffect(() => {
    if (!rail.current || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(([entry]) => setRailHeight(entry.contentRect.height))
    observer.observe(rail.current)
    return () => observer.disconnect()
  }, [])
  const [searchParams, setSearchParams] = useSearchParams()
  const rawStep = Number(searchParams.get('step') ?? 0)
  const rawSub = Number(searchParams.get('sub') ?? 0)
  const step = Number.isInteger(rawStep) && rawStep >= 0 && rawStep < BRIEF_STEPS.length ? rawStep : 0
  const sub = Number.isInteger(rawSub) && rawSub >= 0 ? rawSub : 0
  useLayoutEffect(()=>{window.scrollTo({top:0,behavior:'instant'})},[step,sub])
  /** changing the top-level step always starts at its first sub-step */
  const setStep = (s: number, subStep = 0) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev)
      next.set('step', String(s))
      next.set('sub', String(subStep))
      return next
    })
  }
  const setSub = (subStep: number) => setStep(step, subStep)
  const reset = useStudio((s) => s.reset)
  const brief = useStudio((s) => s.brief)
  const briefChoiceIssue = useStudio(s => s.briefChoiceIssue)
  const [formError, setFormError] = useState<string | null>(null)
  const navigate = useNavigate()

  const validation=useBriefValidation(brief)
  const {checking,fit}=validation
  const last = step === BRIEF_STEPS.length - 1
  const subs = SUBSTEPS[step]
  const active = subs?.[sub]
  const Body = active?.Body ?? STEP_BODIES[step]
  const title = active?.title ?? STEP_TITLES[step]
  const atStart = step === 0 && sub === 0

  const next = () => {
    if (subs && sub < subs.length - 1) {
      setSub(sub + 1)
    } else if (last) {
      // The worker result is keyed to these exact geometry inputs.
      if(!fit||validation.error)return
      const issues = fit.fits ? [] : [CAPACITY_GUIDANCE, ...fit.issues.slice(0, 2)]
      if (checking || issues.length) { setFormError(issues.join(' ')); return }
      setFormError(null)
      useConceptProgress.setState({active:true,error:undefined,value:0,label:'Preparing your brief'})
      // a fresh brief leaves any Existing Structure Mode project behind; the directions are made in the background
      useStudio.getState().clearExisting()
      void useStudio.getState().exploreInBackground().finally(()=>useConceptProgress.setState({active:false}))
      navigate('/workspace/directions')
    } else {
      setStep(step + 1)
    }
  }

  const back = () => {
    if (sub > 0) setSub(sub - 1)
    else if (step > 0) setStep(step - 1, Math.max(0, (SUBSTEPS[step - 1]?.length ?? 1) - 1))
  }

  return (
    <div style={{ "--brief-rail-height": `${railHeight}px` } as CSSProperties}>
      {briefChoiceIssue && <p role="status" className="mx-auto max-w-[1400px] px-6 py-3 text-sm text-ink-dim md:px-10">{translateUi(briefChoiceIssue)}</p>}
      {/* wizard rail */}
      <div ref={rail} className="sticky top-0 z-10 border-b border-line bg-bg/90 backdrop-blur">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center gap-3 px-6 py-3 md:px-10">
          <span className="label text-accent">{translateUi("Guided Residential Brief")}</span>

          <div className="order-3 flex w-full items-center gap-1 overflow-x-auto md:order-2 md:w-auto md:flex-1 md:justify-center">
            {BRIEF_STEPS.map((s, i) => (
              <button
                key={s.key}
                type="button"
                onClick={() => setStep(i)}
                aria-current={i===step?'step':undefined}
                className={cx(
                  'flex flex-none items-center gap-1.5 border px-2 py-1.5 font-mono text-[0.7rem] uppercase tracking-[0.1em] transition-colors',
                  i === step
                    ? 'border-accent text-accent'
                    : i < step
                      ? 'border-line-strong text-ink-dim'
                      : 'border-line text-ink-faint',
                )}
              >
                <span>{translateUi(String(i + 1).padStart(2, '0'))}</span>
                <span>{translateUi(s.label)}</span>
              </button>
            ))}
          </div>

          <div className="order-2 ml-auto flex items-center gap-3 md:order-3">
            <button
              type="button"
              onClick={() => {
                reset()
                setStep(0)
              }}
              className="inline-flex items-center gap-1.5 font-mono text-[0.7rem] uppercase tracking-[0.1em] text-ink-dim hover:text-ink"
            >
              <RotateCcw size={12} />
              {translateUi("Reset")}</button>
            <Button size="sm" onClick={next} disabled={last && (checking || !fit?.fits)}>
              {last ? (
                <>
                  {translateUi("Generate concept")}<Sparkles size={13} />
                </>
              ) : (
                <>
                  {translateUi("Confirm & continue")}<ArrowRight size={13} />
                </>
              )}
            </Button>
          </div>
        </div>
      </div>

      {/* step body */}
      <div className="mx-auto max-w-[1400px] px-6 py-12 md:px-10 md:py-16">
        <FitMeter validation={validation} visible={step!==0}/>
        {formError && <p role="alert" className="mb-6 border-l-2 border-bad bg-bad/5 px-4 py-3 text-sm text-bad">{translateUi(formError)}</p>}
        <p className="label">{translateUi("Step ")}{translateUi(step + 1)} {translateUi(" of ")}{translateUi(BRIEF_STEPS.length)}</p>
        <h1 className="mt-3 font-display text-[clamp(2rem,4vw,3rem)]">{translateUi(title)}</h1>

        {subs && (
          <div className="mt-6 flex gap-1 overflow-x-auto border-b border-line pb-px">
            {subs.map((s, i) => (
              <button
                key={s.label}
                type="button"
                onClick={() => setSub(i)}
                className={cx(
                  'flex flex-none items-center gap-2 border-b-2 px-3 py-2.5 font-mono text-[0.7rem] uppercase tracking-[0.1em] transition-colors',
                  i === sub ? 'border-accent text-accent' : 'border-transparent text-ink-faint hover:text-ink-dim',
                )}
              >
                <span>{translateUi(String(step + 1).padStart(2, '0'))}.{translateUi(i + 1)}</span>
                {translateUi(s.label)}
                {s.isNew && (
                  <span className="border border-accent px-1 py-px text-[0.55rem] leading-none text-accent">{translateUi("New")}</span>
                )}
              </button>
            ))}
          </div>
        )}

        <div className={cx("mt-10 brief-step-content", [4,5,7].includes(step) && "grid items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]")}><section className="order-2 min-w-0 lg:order-1">
          <div key={`${step}:${sub}`} className="brief-step-enter"><Body /></div>

        <div className="mt-14 flex items-center justify-between border-t border-line pt-6">
          <button
            type="button"
            onClick={back}
            disabled={atStart}
            className="inline-flex items-center gap-2 font-mono text-xs uppercase tracking-[0.12em] text-ink-dim hover:text-ink disabled:opacity-30"
          >
            <ArrowLeft size={13} />
            {translateUi("Back")}</button>
          <Button onClick={next} disabled={last && (checking || !fit?.fits)}>
            {last ? (
              <>
                {translateUi("Generate verified concept")}<Sparkles size={14} />
              </>
            ) : (
              <>
                {translateUi("Confirm & continue")}<ArrowRight size={14} />
              </>
            )}
          </Button>
        </div>
        </section>{[5,7].includes(step) && <div className="order-1 z-[5] min-w-0 self-start lg:sticky lg:top-[calc(var(--brief-rail-height)+16px)] lg:order-2">{step === 5 ? <HouseIdeaPreview /> : null}</div>}
        </div>
      </div>
    </div>
  )
}
