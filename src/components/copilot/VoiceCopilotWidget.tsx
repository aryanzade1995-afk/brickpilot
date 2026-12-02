import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import {
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Sparkles,
  SkipForward,
  Send,
  X,
  MessageSquare,
} from 'lucide-react'
import { useStudio } from '@/state/studio.ts'
import { useLanguage } from '@/lib/i18n/index.ts'
import {
  BRIEF_QUESTIONS,
  getQuestionForLocation,
  getWorkspacePrompt,
  pickRandomVariation,
  resolveNextQuestionIndex,
} from '@/lib/copilot/questionBank.ts'
import { executeCopilotActions, type CopilotAction } from '@/lib/copilot/actionExecutor.ts'
import { cx } from '@/lib/cx.ts'

interface SpeechRecognitionEventLike {
  results: ArrayLike<ArrayLike<{ transcript: string }>>
}

interface SpeechRecognitionLike {
  lang: string
  interimResults: boolean
  maxAlternatives: number
  onresult: ((e: SpeechRecognitionEventLike) => void) | null
  onerror: ((e: { error?: string }) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
}

const SPEECH_LANG: Record<string, string> = {
  en: 'en-IN',
  hi: 'hi-IN',
  mr: 'mr-IN',
}

export function VoiceCopilotWidget() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const brief = useStudio((s) => s.brief)
  const language = useLanguage((s) => s.language)

  // Only show on main from-scratch workspace routes (exclude Start from my plan)
  const isVisible = pathname.startsWith('/workspace') && !pathname.startsWith('/workspace/existing')

  const step = Number(searchParams.get('step') ?? 0) || 0
  const sub = Number(searchParams.get('sub') ?? 0) || 0

  const [open, setOpen] = useState(false)
  const [guidedActive, setGuidedActive] = useState(false)
  const [muted, setMuted] = useState(false)
  const [listening, setListening] = useState(false)
  const [busy, setBusy] = useState(false)
  const [textInput, setTextInput] = useState('')
  const [caption, setCaption] = useState('Click "Start Guide" for 1-by-1 voice & click assistance.')
  const [chips, setChips] = useState<string[]>([])
  const [error, setError] = useState('')
  const [questionIndex, setQuestionIndex] = useState(0)

  const lastPromptRef = useRef<string>('')
  const lastSignatureRef = useRef<string>('')
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null)
  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const mediaChunksRef = useRef<Blob[]>([])
  const skipWatcherRef = useRef(false)

  const setBriefStep = useCallback(
    (nextStep: number, nextSub = 0) => {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev)
        next.set('step', String(nextStep))
        next.set('sub', String(nextSub))
        return next
      })
    },
    [setSearchParams],
  )

  const currentQuestion = useMemo(() => {
    if (pathname !== '/workspace') return null
    const byIndex = BRIEF_QUESTIONS[questionIndex]
    if (byIndex && byIndex.step === step && (byIndex.sub ?? 0) === sub) return byIndex
    return getQuestionForLocation(pathname, step, sub)
  }, [pathname, step, sub, questionIndex])

  // Keep questionIndex synchronized when user clicks step tabs manually in Brief.tsx
  useEffect(() => {
    if (pathname !== '/workspace') return
    const current = BRIEF_QUESTIONS[questionIndex]
    if (current && current.step === step && (current.sub ?? 0) === sub) return
    const matchingIdx = BRIEF_QUESTIONS.findIndex(
      (q) => q.step === step && (q.sub ?? 0) === sub,
    )
    if (matchingIdx >= 0) setQuestionIndex(matchingIdx)
  }, [pathname, step, sub, questionIndex])

  const speak = useCallback(
    (text: string) => {
      setCaption(text)
      if (muted || typeof window === 'undefined' || !('speechSynthesis' in window)) return
      try {
        window.speechSynthesis.cancel()
        const utter = new SpeechSynthesisUtterance(text)
        utter.lang = SPEECH_LANG[language] || 'en-IN'
        utter.rate = 1.0
        window.speechSynthesis.speak(utter)
      } catch {
        // Ignore speech synthesis errors on unsupported browsers
      }
    },
    [muted, language],
  )

  const stateSnapshot = useMemo(
    () => ({
      projectName: brief.project.name,
      plotWidthM: brief.site.plotWidth,
      plotDepthM: brief.site.plotDepth,
      roadEdges: brief.site.roadEdges,
      facing: brief.site.facing,
      climate: brief.site.climate,
      storeys: brief.levels.storeys,
      floorToFloor: brief.levels.floorToFloor,
      bedroomsWithBath: brief.rooms.bedroomsWithBath,
      bedroomsNoBath: brief.rooms.bedroomsNoBath,
      sharedBaths: brief.rooms.sharedBaths,
      pooja: brief.rooms.priorities.pooja,
      parking: brief.rooms.priorities.coveredParking,
      style: brief.style.character,
      vastu: brief.lifestyle.vastu,
    }),
    [brief],
  )

  // Ask randomized question whenever guided mode is active and location/question changes
  useEffect(() => {
    if (!isVisible || !guidedActive) return
    if (pathname === '/workspace' && currentQuestion) {
      lastSignatureRef.current = currentQuestion.signature(brief)
      const prompt = pickRandomVariation(currentQuestion.prompts, lastPromptRef.current)
      lastPromptRef.current = prompt
      speak(prompt)
    } else if (pathname !== '/workspace') {
      const prompt = getWorkspacePrompt(pathname, lastPromptRef.current)
      lastPromptRef.current = prompt
      speak(prompt)
    }
    // Intentionally trigger on route/question transitions only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isVisible, guidedActive, pathname, currentQuestion?.id])

  // Dual-input watcher: if user manually clicks/types the current question's field, confirm & advance!
  useEffect(() => {
    if (!isVisible || !guidedActive || pathname !== '/workspace' || !currentQuestion) return
    const nextSig = currentQuestion.signature(brief)
    if (!lastSignatureRef.current) {
      lastSignatureRef.current = nextSig
      return
    }
    if (nextSig !== lastSignatureRef.current) {
      lastSignatureRef.current = nextSig
      if (skipWatcherRef.current) {
        skipWatcherRef.current = false
        return
      }
      // User answered manually on screen! Cancel listening and advance after a brief debounce
      const timer = setTimeout(() => {
        const confirmText = pickRandomVariation(currentQuestion.confirmations)
        setChips([`Selected: ${currentQuestion.fieldKey}`])
        speak(confirmText)
        const idx = BRIEF_QUESTIONS.findIndex((q) => q.id === currentQuestion.id)
        const nextQ = idx >= 0 && idx + 1 < BRIEF_QUESTIONS.length ? BRIEF_QUESTIONS[idx + 1] : null
        if (nextQ) {
          setQuestionIndex(idx + 1)
          if (nextQ.step !== step || (nextQ.sub ?? 0) !== sub) {
            setBriefStep(nextQ.step, nextQ.sub ?? 0)
          }
        }
      }, 900)
      return () => clearTimeout(timer)
    }
  }, [isVisible, guidedActive, pathname, currentQuestion, brief, step, sub, setBriefStep, speak])

  const sendCommand = useCallback(
    async (payload: { transcript?: string; audioBase64?: string; mimeType?: string }) => {
      if (!payload.transcript?.trim() && !payload.audioBase64) return
      setBusy(true)
      setError('')
      try {
        const res = await fetch('/api/copilot/command', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            ...payload,
            route: pathname,
            language,
            currentQuestion: currentQuestion ? lastPromptRef.current : getWorkspacePrompt(pathname),
            stateSnapshot,
          }),
        })
        const data = await res.json()
        if (!res.ok || !data.ok) throw new Error(data?.error || 'Could not process voice command.')

        const actions: CopilotAction[] = Array.isArray(data.actions) ? data.actions : []
        if (actions.length > 0) {
          skipWatcherRef.current = true
          const labels = executeCopilotActions(actions, {
            pathname,
            step,
            sub,
            setBriefStep,
            navigate,
          })
          setChips(labels)
          // Deterministically advance 1-by-1 questionIndex & sync Brief step/sub
          if (pathname === '/workspace') {
            const activeIdx = currentQuestion
              ? BRIEF_QUESTIONS.findIndex((q) => q.id === currentQuestion.id)
              : questionIndex
            const nextIdx = resolveNextQuestionIndex(actions, Math.max(0, activeIdx))
            if (nextIdx !== activeIdx) {
              setQuestionIndex(nextIdx)
              const nextQ = BRIEF_QUESTIONS[nextIdx]
              if (nextQ && (nextQ.step !== step || (nextQ.sub ?? 0) !== sub)) {
                setBriefStep(nextQ.step, nextQ.sub ?? 0)
              }
            }
          }
        }
        if (data.replyText) speak(data.replyText)
      } catch (err) {
        setError(String((err as Error)?.message || err))
      } finally {
        setBusy(false)
      }
    },
    [pathname, language, currentQuestion, stateSnapshot, step, sub, setBriefStep, navigate, speak],
  )

  const runCommand = useCallback(
    (transcript: string) => sendCommand({ transcript }),
    [sendCommand],
  )

  const narratePage = useCallback(async () => {
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/api/copilot/narrate', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          route: pathname,
          language,
          currentQuestion: currentQuestion ? lastPromptRef.current : '',
          stateSnapshot,
        }),
      })
      const data = await res.json()
      if (!res.ok || !data.ok) throw new Error(data?.error || 'Narration unavailable.')
      if (data.speechText) speak(data.speechText)
    } catch (err) {
      setError(String((err as Error)?.message || err))
    } finally {
      setBusy(false)
    }
  }, [pathname, language, currentQuestion, stateSnapshot, speak])

  const toggleMic = useCallback(() => {
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop()
      setListening(false)
      return
    }
    if (listening && mediaRecorderRef.current?.state === 'recording') {
      mediaRecorderRef.current.stop()
      setListening(false)
      return
    }
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike
      webkitSpeechRecognition?: new () => SpeechRecognitionLike
    }
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition
    if (!SpeechRec) {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
        setError('Microphone recording is not supported in this browser. Use the text box below.')
        return
      }
      if ('speechSynthesis' in window) window.speechSynthesis.cancel()
      setError('')
      void navigator.mediaDevices
        .getUserMedia({ audio: true })
        .then((stream) => {
          const mimeType = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : ''
          const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream)
          mediaChunksRef.current = []
          recorder.ondataavailable = (e) => {
            if (e.data.size > 0) mediaChunksRef.current.push(e.data)
          }
          recorder.onstop = () => {
            stream.getTracks().forEach((t) => t.stop())
            const resolvedMime = recorder.mimeType || 'audio/webm'
            const blob = new Blob(mediaChunksRef.current, { type: resolvedMime })
            mediaChunksRef.current = []
            if (blob.size === 0) return
            const reader = new FileReader()
            reader.onloadend = () => {
              const result = typeof reader.result === 'string' ? reader.result : ''
              const audioBase64 = result.includes(',') ? result.split(',')[1] : ''
              if (audioBase64) void sendCommand({ audioBase64, mimeType: resolvedMime })
            }
            reader.readAsDataURL(blob)
          }
          mediaRecorderRef.current = recorder
          setListening(true)
          recorder.start()
        })
        .catch((err) => {
          setListening(false)
          setError(String((err as Error)?.message || 'Microphone permission denied.'))
        })
      return
    }
    try {
      if ('speechSynthesis' in window) window.speechSynthesis.cancel()
      const rec = new SpeechRec()
      rec.lang = SPEECH_LANG[language] || 'en-IN'
      rec.interimResults = false
      rec.maxAlternatives = 1
      rec.onresult = (e) => {
        const spoken = e.results?.[0]?.[0]?.transcript || ''
        if (spoken) void runCommand(spoken)
      }
      rec.onerror = (e) => {
        setListening(false)
        if (e?.error && e.error !== 'no-speech') setError(`Mic error: ${e.error}`)
      }
      rec.onend = () => setListening(false)
      recognitionRef.current = rec
      setError('')
      setListening(true)
      rec.start()
    } catch (err) {
      setListening(false)
      setError(String((err as Error)?.message || err))
    }
  }, [listening, language, runCommand, sendCommand])

  const skipQuestion = () => {
    if (pathname !== '/workspace') return
    const idx = currentQuestion ? BRIEF_QUESTIONS.findIndex((q) => q.id === currentQuestion.id) : questionIndex
    const nextIdx = Math.min(BRIEF_QUESTIONS.length - 1, idx + 1)
    const nextQ = BRIEF_QUESTIONS[nextIdx]
    setQuestionIndex(nextIdx)
    if (nextQ) setBriefStep(nextQ.step, nextQ.sub ?? 0)
  }

  if (!isVisible) return null

  return (
    <div className="fixed bottom-6 right-6 z-50 flex flex-col items-end gap-2">
      {open && (
        <section
          aria-label="Gemini Voice Co-Pilot"
          className="w-[min(calc(100vw-2rem),380px)] rounded-xl border border-line-strong bg-bg-raised p-4 shadow-2xl space-y-3"
        >
          <div className="flex items-center justify-between gap-2 border-b border-line pb-2">
            <div className="flex items-center gap-2 min-w-0">
              <Sparkles size={15} className="text-accent flex-none" />
              <span className="font-mono text-xs font-semibold uppercase tracking-wider text-ink truncate">
                Gemini Voice Guide
              </span>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  const nextMuted = !muted
                  setMuted(nextMuted)
                  if (nextMuted && 'speechSynthesis' in window) window.speechSynthesis.cancel()
                }}
                aria-label={muted ? 'Unmute voice' : 'Mute voice'}
                className="p-1.5 rounded hover:bg-bg-inset text-ink-dim hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
              >
                {muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpen(false)
                  setGuidedActive(false)
                  if ('speechSynthesis' in window) window.speechSynthesis.cancel()
                }}
                aria-label="Close voice guide"
                className="p-1.5 rounded hover:bg-bg-inset text-ink-dim hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
              >
                <X size={14} />
              </button>
            </div>
          </div>

          <p role="status" className="text-xs leading-relaxed text-ink bg-bg-inset p-3 rounded-lg border border-line">
            {caption}
          </p>

          {chips.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {chips.map((c, i) => (
                <span
                  key={i}
                  className="text-[0.68rem] font-mono px-2 py-0.5 rounded-full bg-accent/10 text-accent border border-accent/20"
                >
                  ✓ {c}
                </span>
              ))}
            </div>
          )}

          {error && (
            <p role="alert" className="text-xs text-bad bg-bad/5 border border-bad/20 rounded-md p-2">
              {error}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setGuidedActive((v) => !v)}
              className={cx(
                'px-3 py-1.5 rounded-lg text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent',
                guidedActive
                  ? 'bg-accent text-white'
                  : 'border border-line bg-bg text-ink hover:bg-bg-inset',
              )}
            >
              {guidedActive ? 'Pause 1-by-1 Guide' : 'Start 1-by-1 Guide'}
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => void narratePage()}
              className="px-2.5 py-1.5 rounded-lg border border-line bg-bg text-xs text-ink-dim hover:text-ink hover:bg-bg-inset disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-accent"
            >
              Read Page
            </button>

            {pathname === '/workspace' && (
              <button
                type="button"
                onClick={skipQuestion}
                className="p-1.5 rounded-lg border border-line bg-bg text-ink-dim hover:text-ink hover:bg-bg-inset focus-visible:outline-2 focus-visible:outline-accent"
                title="Next question"
              >
                <SkipForward size={13} />
              </button>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault()
              const val = textInput.trim()
              if (!val || busy) return
              setTextInput('')
              void runCommand(val)
            }}
            className="flex items-center gap-2 pt-1"
          >
            <button
              type="button"
              disabled={busy}
              onClick={toggleMic}
              aria-label={listening ? 'Stop listening' : 'Speak command'}
              className={cx(
                'p-2.5 rounded-lg flex-none transition-colors focus-visible:outline-2 focus-visible:outline-accent',
                listening
                  ? 'bg-bad text-white animate-pulse'
                  : 'bg-accent text-white hover:opacity-90',
              )}
            >
              {listening ? <MicOff size={15} /> : <Mic size={15} />}
            </button>

            <input
              type="text"
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              placeholder={busy ? 'Thinking with Gemini…' : 'Speak or type (e.g. "2 Guntha, East road")'}
              disabled={busy}
              className="flex-1 min-w-0 rounded-lg border border-line bg-bg px-3 py-2 text-xs text-ink outline-none focus:border-accent"
            />

            <button
              type="submit"
              disabled={busy || !textInput.trim()}
              aria-label="Send command"
              className="p-2 rounded-lg border border-line bg-bg text-ink hover:bg-bg-inset disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-accent"
            >
              <Send size={14} />
            </button>
          </form>
        </section>
      )}

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 rounded-full border border-line-strong bg-bg-raised px-4 py-2.5 text-xs font-medium text-ink shadow-lg hover:border-accent focus-visible:outline-2 focus-visible:outline-accent"
      >
        <MessageSquare size={15} className="text-accent" />
        <span>{open ? 'Hide AI Guide' : 'AI Voice Guide'}</span>
      </button>
    </div>
  )
}
