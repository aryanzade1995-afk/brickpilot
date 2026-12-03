import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { Mic, MicOff, Volume2, VolumeX, SkipForward, Send, X } from 'lucide-react'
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
import {
  MEERA_POSE_LABEL,
  MEERA_POSE_SRC,
  pickPreferredFemaleVoice,
  resolveMeeraPose,
} from '@/lib/copilot/persona.ts'
import { cx } from '@/lib/cx.ts'

interface SpeechRecognitionEventLike {
  results: ArrayLike<{ isFinal?: boolean; [index: number]: { transcript: string } }>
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
  const [speaking, setSpeaking] = useState(false)
  const [justConfirmed, setJustConfirmed] = useState(false)
  const [interimText, setInterimText] = useState('')
  const [textInput, setTextInput] = useState('')
  const [caption, setCaption] = useState(
    'Hi, I am Meera. Tap Start 1-by-1 Guide or just speak whenever you are ready.',
  )
  const [chips, setChips] = useState<string[]>([])
  const [error, setError] = useState('')
  const [questionIndex, setQuestionIndex] = useState(0)

  const lastPromptRef = useRef<string>('')
  const lastSignatureRef = useRef<string>('')
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null)
  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const mediaChunksRef = useRef<Blob[]>([])
  const skipWatcherRef = useRef(false)
  const smileTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const latestTranscriptRef = useRef('')

  const pose = useMemo(
    () => resolveMeeraPose({ listening, busy, speaking, justConfirmed }),
    [listening, busy, speaking, justConfirmed],
  )

  const triggerSmile = useCallback(() => {
    if (smileTimerRef.current) clearTimeout(smileTimerRef.current)
    setJustConfirmed(true)
    smileTimerRef.current = setTimeout(() => setJustConfirmed(false), 2600)
  }, [])

  // Preload all 5 static WebP poses once so pose switches are instant
  useEffect(() => {
    if (!isVisible || typeof window === 'undefined') return
    for (const src of Object.values(MEERA_POSE_SRC)) {
      const img = new Image()
      img.src = src
    }
  }, [isVisible])

  useEffect(() => {
    return () => {
      if (smileTimerRef.current) clearTimeout(smileTimerRef.current)
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel()
    }
  }, [])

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
      if (muted || typeof window === 'undefined' || !('speechSynthesis' in window)) {
        setSpeaking(false)
        return
      }
      try {
        window.speechSynthesis.cancel()
        const utter = new SpeechSynthesisUtterance(text)
        utter.lang = SPEECH_LANG[language] || 'en-IN'
        const voice = pickPreferredFemaleVoice(window.speechSynthesis.getVoices(), language)
        if (voice) utter.voice = voice
        utter.rate = 0.96
        utter.pitch = 1.04
        utter.onstart = () => setSpeaking(true)
        utter.onend = () => setSpeaking(false)
        utter.onerror = () => setSpeaking(false)
        setSpeaking(true)
        window.speechSynthesis.speak(utter)
      } catch {
        setSpeaking(false)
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
      const timer = setTimeout(() => {
        const confirmText = pickRandomVariation(currentQuestion.confirmations)
        setChips([`Selected: ${currentQuestion.fieldKey}`])
        triggerSmile()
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
  }, [isVisible, guidedActive, pathname, currentQuestion, brief, step, sub, setBriefStep, speak, triggerSmile])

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
          triggerSmile()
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
    [pathname, language, currentQuestion, questionIndex, stateSnapshot, step, sub, setBriefStep, navigate, speak, triggerSmile],
  )

  const runCommand = useCallback((transcript: string) => sendCommand({ transcript }), [sendCommand])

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
      setInterimText('')
      return
    }
    if (listening && mediaRecorderRef.current?.state === 'recording') {
      mediaRecorderRef.current.stop()
      setListening(false)
      setInterimText('')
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
      setSpeaking(false)
      setError('')
      setInterimText('Listening via mic… tap mic again when done')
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
            setInterimText('')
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
          setInterimText('')
          setError(String((err as Error)?.message || 'Microphone permission denied.'))
        })
      return
    }
    try {
      if ('speechSynthesis' in window) window.speechSynthesis.cancel()
      setSpeaking(false)
      const rec = new SpeechRec()
      rec.lang = SPEECH_LANG[language] || 'en-IN'
      rec.interimResults = true
      rec.maxAlternatives = 1
      latestTranscriptRef.current = ''
      rec.onresult = (e) => {
        let full = ''
        let hasFinal = false
        for (let i = 0; i < e.results.length; i++) {
          const r = e.results[i]
          if (r?.[0]?.transcript) full += (full ? ' ' : '') + r[0].transcript
          if (r?.isFinal) hasFinal = true
        }
        latestTranscriptRef.current = full.trim()
        setInterimText(latestTranscriptRef.current)
        if (hasFinal && latestTranscriptRef.current) {
          const finalSpoken = latestTranscriptRef.current
          latestTranscriptRef.current = ''
          setInterimText('')
          void runCommand(finalSpoken)
        }
      }
      rec.onerror = (e) => {
        setListening(false)
        setInterimText('')
        if (e?.error && e.error !== 'no-speech') setError(`Mic error: ${e.error}`)
      }
      rec.onend = () => {
        setListening(false)
        const leftover = latestTranscriptRef.current
        latestTranscriptRef.current = ''
        setInterimText('')
        if (leftover) void runCommand(leftover)
      }
      recognitionRef.current = rec
      setError('')
      setListening(true)
      rec.start()
    } catch (err) {
      setListening(false)
      setInterimText('')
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

  const quickChips = useMemo(() => {
    if (pathname === '/workspace' && currentQuestion?.quickChips?.length) {
      return currentQuestion.quickChips
    }
    return pathname === '/workspace/massing'
      ? ['Open finishes', 'Explain 3D view']
      : pathname === '/workspace/directions'
        ? ['Open 2D plan', 'Open 3D massing']
        : []
  }, [pathname, currentQuestion])

  if (!isVisible) return null

  return (
    <div
      className="fixed bottom-4 right-4 z-50 flex flex-col items-end gap-2 max-w-[calc(100vw-2rem)]"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          setOpen(false)
          setGuidedActive(false)
          if ('speechSynthesis' in window) window.speechSynthesis.cancel()
        }
      }}
    >
      {open ? (
        <section
          aria-label="Meera, BrickPilot Studio Companion"
          className="relative flex flex-col items-end w-[min(calc(100vw-2rem),384px)]"
        >
          {/* Floating Editorial Chat Cloud */}
          <div className="relative w-full rounded-2xl border border-line-strong bg-bg-raised p-4 shadow-2xl space-y-3">
            <div className="flex items-center justify-between gap-2 border-b border-line pb-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="h-2 w-2 rounded-full bg-accent flex-none" />
                <span className="font-mono text-[0.7rem] font-semibold uppercase tracking-wider text-ink truncate">
                  Meera · Studio Architect
                </span>
                <span className="text-[0.68rem] text-ink-faint truncate">
                  {MEERA_POSE_LABEL[pose]}
                </span>
              </div>
              <div className="flex items-center gap-1 flex-none">
                <button
                  type="button"
                  onClick={() => {
                    const nextMuted = !muted
                    setMuted(nextMuted)
                    if (nextMuted && 'speechSynthesis' in window) {
                      window.speechSynthesis.cancel()
                      setSpeaking(false)
                    }
                  }}
                  aria-label={muted ? 'Unmute Meera voice' : 'Mute Meera voice'}
                  className="p-1.5 rounded hover:bg-bg-inset text-ink-dim hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
                >
                  {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false)
                    setGuidedActive(false)
                    if ('speechSynthesis' in window) window.speechSynthesis.cancel()
                    setSpeaking(false)
                  }}
                  aria-label="Minimize Meera"
                  className="p-1.5 rounded hover:bg-bg-inset text-ink-dim hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            {/* Meera Speech Cloud Message */}
            <div
              role="status"
              className="rounded-xl bg-bg-inset/80 border border-line px-3 py-2.5 text-[0.8rem] leading-relaxed text-ink"
            >
              {caption}
            </div>

            {/* Updated action confirmation pills */}
            {chips.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {chips.map((c, i) => (
                  <span
                    key={i}
                    className="text-[0.68rem] font-mono px-2 py-0.5 rounded-full bg-bg text-ink border border-line-strong"
                  >
                    ✓ {c}
                  </span>
                ))}
              </div>
            )}

            {/* Quick-reply chips inside cloud so users can tap or speak */}
            {quickChips.length > 0 && !listening && (
              <div className="flex flex-wrap gap-1.5">
                {quickChips.map((q) => (
                  <button
                    key={q}
                    type="button"
                    disabled={busy}
                    onClick={() => void runCommand(q)}
                    className="px-2.5 py-1 rounded-full border border-line bg-bg hover:bg-bg-inset hover:border-line-strong text-[0.72rem] text-ink-dim hover:text-ink transition-colors disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-accent"
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}

            {error && (
              <p role="alert" className="text-xs text-bad bg-bad/5 border border-line-strong rounded-lg p-2">
                {error}
              </p>
            )}

            {/* Listening-to-you user cloud when microphone is open */}
            {listening && (
              <div
                aria-live="polite"
                className="flex items-center gap-2 rounded-xl border border-line-strong bg-bg px-3 py-2 text-xs text-ink"
              >
                <span className="h-2 w-2 rounded-full bg-ink flex-none" />
                <span className="min-w-0 truncate">
                  {interimText || 'Listening softly… speak now'}
                </span>
              </div>
            )}

            {/* Controls Row */}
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
                {guidedActive ? 'Pause Guide' : 'Start 1-by-1 Guide'}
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
                  aria-label="Next question"
                  title="Next question"
                >
                  <SkipForward size={16} />
                </button>
              )}
            </div>

            {/* Speech Bubble Pointer Tail toward Meera */}
            <svg
              aria-hidden="true"
              width="24"
              height="14"
              viewBox="0 0 24 14"
              className="absolute -bottom-[13px] right-12 text-bg-raised drop-shadow-sm pointer-events-none"
            >
              <path d="M2 0 L22 0 L15 13 Z" fill="currentColor" />
              <path d="M2 0 L15 13 L22 0" fill="none" stroke="rgba(23,23,23,0.28)" strokeWidth="1.2" />
            </svg>
          </div>

          {/* Bottom Anchor: Input Pill + Static Human Character Figure */}
          <div className="mt-2 flex items-end justify-end gap-3 w-full">
            <form
              onSubmit={(e) => {
                e.preventDefault()
                const val = textInput.trim()
                if (!val || busy) return
                setTextInput('')
                void runCommand(val)
              }}
              className="flex-1 min-w-0 flex items-center gap-1.5 rounded-full border border-line-strong bg-bg-raised p-1.5 shadow-lg mb-2"
            >
              <button
                type="button"
                disabled={busy}
                onClick={toggleMic}
                aria-label={listening ? 'Stop listening' : 'Speak to Meera'}
                className={cx(
                  'p-2 rounded-full flex-none transition-colors focus-visible:outline-2 focus-visible:outline-accent',
                  listening ? 'bg-ink text-white' : 'bg-accent text-white hover:opacity-90',
                )}
              >
                {listening ? <MicOff size={16} /> : <Mic size={16} />}
              </button>

              <input
                type="text"
                value={textInput}
                onChange={(e) => setTextInput(e.target.value)}
                placeholder={busy ? 'Meera is thinking…' : 'Say or type here…'}
                disabled={busy}
                className="flex-1 min-w-0 bg-transparent px-2 py-1 text-xs text-ink outline-none placeholder:text-ink-faint"
              />

              <button
                type="submit"
                disabled={busy || !textInput.trim()}
                aria-label="Send message"
                className="p-2 rounded-full border border-line bg-bg text-ink hover:bg-bg-inset disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-accent"
              >
                <Send size={16} />
              </button>
            </form>

            {/* Static State-Swapped Character Portrait (0 animation loops) */}
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label={`Meera (${MEERA_POSE_LABEL[pose]}), click to minimize`}
              className="relative flex-none select-none rounded-2xl focus-visible:outline-2 focus-visible:outline-accent"
            >
              <img
                src={MEERA_POSE_SRC[pose]}
                alt={`Meera architect companion — ${pose}`}
                className="h-[136px] sm:h-[164px] w-auto object-contain object-bottom drop-shadow-md pointer-events-none"
              />
            </button>
          </div>
        </section>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Talk with Meera, Studio Architect"
          className="group flex items-center gap-2.5 rounded-full border border-line-strong bg-bg-raised pl-1.5 pr-4 py-1.5 text-xs font-medium text-ink shadow-xl hover:border-accent transition-colors focus-visible:outline-2 focus-visible:outline-accent"
        >
          <img
            src={MEERA_POSE_SRC.smile}
            alt="Meera"
            className="h-10 w-10 rounded-full object-cover object-top border border-line bg-bg-inset flex-none"
          />
          <span className="flex flex-col items-start leading-tight">
            <span className="font-semibold text-ink">Ask Meera</span>
            <span className="text-[0.68rem] text-ink-dim">Studio Guide</span>
          </span>
        </button>
      )}
    </div>
  )
}
