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
  CHARACTERS,
  pickPreferredFemaleVoice,
  resolveCompanionState,
  type CopilotEmotion,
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

  // Show only on main from-scratch workspace routes (exclude Start from my plan)
  const isVisible = pathname.startsWith('/workspace') && !pathname.startsWith('/workspace/existing')
  const character = CHARACTERS.momo

  const step = Number(searchParams.get('step') ?? 0) || 0
  const sub = Number(searchParams.get('sub') ?? 0) || 0

  const [open, setOpen] = useState(false)
  const [guidedActive, setGuidedActive] = useState(false)
  const [muted, setMuted] = useState(false)
  const [listening, setListening] = useState(false)
  const [busy, setBusy] = useState(false)
  const [speaking, setSpeaking] = useState(false)
  const [emotion, setEmotion] = useState<CopilotEmotion>('warm')
  const [justConfirmed, setJustConfirmed] = useState(false)
  const [interimText, setInterimText] = useState('')
  const [textInput, setTextInput] = useState('')
  const [caption, setCaption] = useState(character.greeting)
  const [chips, setChips] = useState<string[]>([])
  const [error, setError] = useState('')
  const [questionIndex, setQuestionIndex] = useState(0)

  const lastPromptRef = useRef<string>('')
  const lastSignatureRef = useRef<string>('')
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null)
  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const mediaChunksRef = useRef<Blob[]>([])
  const skipWatcherRef = useRef(false)
  const confirmTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const latestTranscriptRef = useRef('')
  const ttsAbortRef = useRef<AbortController | null>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const clientAudioCacheRef = useRef<Map<string, string>>(new Map())

  const activeState = useMemo(
    () => resolveCompanionState({ listening, busy, speaking, emotion, justConfirmed }),
    [listening, busy, speaking, emotion, justConfirmed],
  )
  const reaction = character.reactions[activeState]

  const stopSpeech = useCallback(() => {
    if (ttsAbortRef.current) {
      ttsAbortRef.current.abort()
      ttsAbortRef.current = null
    }
    if (audioRef.current) {
      audioRef.current.pause()
      audioRef.current.src = ''
      audioRef.current = null
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel()
    }
    setSpeaking(false)
  }, [])

  const triggerReaction = useCallback((nextEmotion: CopilotEmotion = 'excited') => {
    if (confirmTimerRef.current) clearTimeout(confirmTimerRef.current)
    setEmotion(nextEmotion)
    setJustConfirmed(true)
    confirmTimerRef.current = setTimeout(() => setJustConfirmed(false), 3000)
  }, [])

  useEffect(() => {
    if (!isVisible || typeof window === 'undefined') return
    const img = new Image()
    img.src = character.fullBodySrc
  }, [isVisible, character.fullBodySrc])

  useEffect(() => {
    return () => {
      if (confirmTimerRef.current) clearTimeout(confirmTimerRef.current)
      stopSpeech()
    }
  }, [stopSpeech])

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

  useEffect(() => {
    if (pathname !== '/workspace') return
    const current = BRIEF_QUESTIONS[questionIndex]
    if (current && current.step === step && (current.sub ?? 0) === sub) return
    const matchingIdx = BRIEF_QUESTIONS.findIndex(
      (q) => q.step === step && (q.sub ?? 0) === sub,
    )
    if (matchingIdx >= 0) setQuestionIndex(matchingIdx)
  }, [pathname, step, sub, questionIndex])

  const speakBrowserFallback = useCallback(
    (text: string, targetEmotion: CopilotEmotion) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        setSpeaking(false)
        return
      }
      try {
        window.speechSynthesis.cancel()
        const utter = new SpeechSynthesisUtterance(text)
        utter.lang = SPEECH_LANG[language] || 'en-IN'
        const voice = pickPreferredFemaleVoice(window.speechSynthesis.getVoices(), language)
        if (voice) utter.voice = voice
        const meta = character.reactions[targetEmotion] || character.reactions.warm
        utter.rate = meta.rate
        utter.pitch = meta.pitch
        utter.onstart = () => setSpeaking(true)
        utter.onend = () => setSpeaking(false)
        utter.onerror = () => setSpeaking(false)
        setSpeaking(true)
        window.speechSynthesis.speak(utter)
      } catch {
        setSpeaking(false)
      }
    },
    [language, character.reactions],
  )

  const speak = useCallback(
    (text: string, targetEmotion: CopilotEmotion = 'warm') => {
      setCaption(text)
      setEmotion(targetEmotion)
      stopSpeech()
      if (muted || typeof window === 'undefined') return

      const cacheKey = `${character.id}|${language}|${targetEmotion}|${text}`
      const playAudioDataUrl = (dataUrl: string) => {
        const audio = new Audio(dataUrl)
        audioRef.current = audio
        audio.onended = () => setSpeaking(false)
        audio.onerror = () => {
          setSpeaking(false)
          speakBrowserFallback(text, targetEmotion)
        }
        setSpeaking(true)
        void audio.play().catch(() => {
          setSpeaking(false)
          speakBrowserFallback(text, targetEmotion)
        })
      }

      const cached = clientAudioCacheRef.current.get(cacheKey)
      if (cached) {
        playAudioDataUrl(cached)
        return
      }

      const controller = new AbortController()
      ttsAbortRef.current = controller
      void (async () => {
        try {
          const res = await fetch('/api/copilot/speak', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              text,
              emotion: targetEmotion,
              language,
              characterId: character.id,
            }),
            signal: controller.signal,
          })
          const data = await res.json().catch(() => ({}))
          if (!res.ok || !data?.ok || !data?.audioBase64) {
            throw new Error(data?.error || 'TTS unavailable')
          }
          if (controller.signal.aborted) return
          const mime = String(data.mimeType || 'audio/wav')
          const dataUrl = `data:${mime};base64,${data.audioBase64}`
          if (clientAudioCacheRef.current.size >= 30) {
            const firstKey = clientAudioCacheRef.current.keys().next().value
            if (firstKey) clientAudioCacheRef.current.delete(firstKey)
          }
          clientAudioCacheRef.current.set(cacheKey, dataUrl)
          playAudioDataUrl(dataUrl)
        } catch (err) {
          if ((err as Error)?.name === 'AbortError' || controller.signal.aborted) return
          speakBrowserFallback(text, targetEmotion)
        }
      })()
    },
    [character.id, language, muted, speakBrowserFallback, stopSpeech],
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

  useEffect(() => {
    if (!isVisible || !guidedActive) return
    if (pathname === '/workspace' && currentQuestion) {
      lastSignatureRef.current = currentQuestion.signature(brief)
      const prompt = pickRandomVariation(currentQuestion.prompts, lastPromptRef.current)
      lastPromptRef.current = prompt
      speak(prompt, 'excited')
    } else if (pathname !== '/workspace') {
      const prompt = getWorkspacePrompt(pathname, lastPromptRef.current)
      lastPromptRef.current = prompt
      speak(prompt, 'warm')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isVisible, guidedActive, pathname, currentQuestion?.id])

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
        triggerReaction('excited')
        speak(confirmText, 'excited')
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
  }, [isVisible, guidedActive, pathname, currentQuestion, brief, step, sub, setBriefStep, speak, triggerReaction])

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

        const nextEmotion: CopilotEmotion = (data.emotion as CopilotEmotion) || 'excited'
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
          triggerReaction(nextEmotion)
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
        } else {
          setEmotion(nextEmotion)
        }
        if (data.replyText) speak(data.replyText, nextEmotion)
      } catch (err) {
        setEmotion('confused')
        setError(String((err as Error)?.message || err))
      } finally {
        setBusy(false)
      }
    },
    [pathname, language, currentQuestion, questionIndex, stateSnapshot, step, sub, setBriefStep, navigate, speak, triggerReaction],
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
      if (data.speechText) speak(data.speechText, (data.emotion as CopilotEmotion) || 'warm')
    } catch (err) {
      setEmotion('confused')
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
        setError('Microphone recording is not supported in this browser. Type below instead!')
        return
      }
      stopSpeech()
      setError('')
      setInterimText('Momo is listening… tap mic when done!')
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
      stopSpeech()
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
  }, [listening, language, runCommand, sendCommand, stopSpeech])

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
      className="fixed bottom-3 right-3 sm:bottom-4 sm:right-4 z-50 flex items-end justify-end max-w-[calc(100vw-1rem)]"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          setOpen(false)
          setGuidedActive(false)
          stopSpeech()
        }
      }}
    >
      {open ? (
        <section
          aria-label="Momo, Anime Architect Companion"
          className="flex items-end gap-2 sm:gap-3 max-w-full"
        >
          {/* Left Column: Anime Chat Cloud + Mic/Text Bar */}
          <div className="flex flex-col gap-2 w-[min(calc(100vw-7.5rem),340px)] min-w-0">
            <div className="relative rounded-2xl border border-line-strong bg-bg-raised p-3.5 sm:p-4 shadow-2xl space-y-2.5">
              {/* Cloud Header */}
              <div className="flex items-center justify-between gap-2 border-b border-line pb-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-mono text-[0.68rem] font-semibold uppercase tracking-wider text-ink truncate">
                    {character.name} · {character.title}
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-bg-inset border border-line font-mono text-[0.65rem] text-ink-dim flex-none">
                    {reaction.badge} {reaction.label}
                  </span>
                </div>
                <div className="flex items-center gap-1 flex-none">
                  <button
                    type="button"
                    onClick={() => {
                      const nextMuted = !muted
                      setMuted(nextMuted)
                      if (nextMuted) stopSpeech()
                    }}
                    aria-label={muted ? 'Unmute Momo voice' : 'Mute Momo voice'}
                    className="p-1.5 rounded hover:bg-bg-inset text-ink-dim hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
                  >
                    {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false)
                      setGuidedActive(false)
                      stopSpeech()
                    }}
                    aria-label="Minimize Momo"
                    className="p-1.5 rounded hover:bg-bg-inset text-ink-dim hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
                  >
                    <X size={16} />
                  </button>
                </div>
              </div>

              {/* Speech Cloud Message */}
              <div
                role="status"
                className="rounded-xl bg-bg-inset/80 border border-line px-3 py-2 text-[0.78rem] leading-relaxed text-ink"
              >
                {caption}
              </div>

              {/* Executed action badges */}
              {chips.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {chips.map((c, i) => (
                    <span
                      key={i}
                      className="text-[0.65rem] font-mono px-2 py-0.5 rounded-full bg-bg text-ink border border-line-strong"
                    >
                      ✓ {c}
                    </span>
                  ))}
                </div>
              )}

              {/* Quick-tap chips */}
              {quickChips.length > 0 && !listening && (
                <div className="flex flex-wrap gap-1.5">
                  {quickChips.map((q) => (
                    <button
                      key={q}
                      type="button"
                      disabled={busy}
                      onClick={() => void runCommand(q)}
                      className="px-2.5 py-1 rounded-full border border-line bg-bg hover:bg-bg-inset hover:border-line-strong text-[0.7rem] text-ink-dim hover:text-ink transition-colors disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-accent"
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

              {/* Live listening indicator bubble */}
              {listening && (
                <div
                  aria-live="polite"
                  className="flex items-center gap-2 rounded-xl border border-line-strong bg-bg px-3 py-2 text-xs text-ink"
                >
                  <span className="h-2 w-2 rounded-full bg-ink flex-none" />
                  <span className="min-w-0 truncate">
                    {interimText || 'Listening… speak right ahead!'}
                  </span>
                </div>
              )}

              {/* Guide / Page Controls */}
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={() => setGuidedActive((v) => !v)}
                  className={cx(
                    'px-2.5 py-1.5 rounded-lg text-[0.72rem] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent',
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
                  className="px-2.5 py-1.5 rounded-lg border border-line bg-bg text-[0.72rem] text-ink-dim hover:text-ink hover:bg-bg-inset disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-accent"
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

              {/* Rightward chat bubble tail pointing toward Momo */}
              <svg
                aria-hidden="true"
                width="14"
                height="24"
                viewBox="0 0 14 24"
                className="hidden sm:block absolute bottom-12 -right-[13px] text-bg-raised drop-shadow-sm pointer-events-none"
              >
                <path d="M0 2 L0 22 L13 13 Z" fill="currentColor" />
                <path d="M0 2 L13 13 L0 22" fill="none" stroke="rgba(23,23,23,0.28)" strokeWidth="1.2" />
              </svg>
            </div>

            {/* Voice / Text Input Pill */}
            <form
              onSubmit={(e) => {
                e.preventDefault()
                const val = textInput.trim()
                if (!val || busy) return
                setTextInput('')
                void runCommand(val)
              }}
              className="flex items-center gap-1.5 rounded-full border border-line-strong bg-bg-raised p-1.5 shadow-xl"
            >
              <button
                type="button"
                disabled={busy}
                onClick={toggleMic}
                aria-label={listening ? 'Stop listening' : 'Speak to Momo'}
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
                placeholder={busy ? 'Momo is brainstorming…' : 'Speak or type here…'}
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
          </div>

          {/* Right Column: Full-Body Standing Anime Figure + Static Emotion Marker */}
          <div className="relative flex-none flex flex-col items-center">
            <span
              aria-hidden="true"
              className="mb-1 px-2 py-0.5 rounded-full border border-line-strong bg-bg-raised font-mono text-[0.65rem] font-semibold text-ink shadow-sm"
            >
              {reaction.badge}
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label={`Momo (${reaction.label}), click to minimize`}
              className="relative flex-none select-none rounded-2xl focus-visible:outline-2 focus-visible:outline-accent"
            >
              <img
                src={character.fullBodySrc}
                alt={`Momo full-body anime architect companion — ${reaction.label}`}
                className="h-[196px] sm:h-[296px] w-auto object-contain object-bottom drop-shadow-lg pointer-events-none"
              />
            </button>
          </div>
        </section>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Talk with Momo, Blueprint Buddy"
          className="group flex items-center gap-2.5 rounded-full border border-line-strong bg-bg-raised pl-1.5 pr-4 py-1.5 text-xs font-medium text-ink shadow-xl hover:border-accent transition-colors focus-visible:outline-2 focus-visible:outline-accent"
        >
          <img
            src={character.fullBodySrc}
            alt="Momo"
            className="h-10 w-10 rounded-full object-cover object-[50%_12%] border border-line bg-bg-inset flex-none"
          />
          <span className="flex flex-col items-start leading-tight">
            <span className="font-semibold text-ink">Ask Momo</span>
            <span className="text-[0.68rem] text-ink-dim">Anime Guide</span>
          </span>
        </button>
      )}
    </div>
  )
}
