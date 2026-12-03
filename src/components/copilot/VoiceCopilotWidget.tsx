import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import {
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  SkipForward,
  Send,
  X,
  ChevronDown,
  BookOpen,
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
import {
  CHARACTERS,
  CHARACTER_ROSTER,
  pickPreferredFemaleVoice,
  resolveCompanionState,
  useCopilotUi,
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

interface ChatTurn {
  id: string
  role: 'user' | 'assistant'
  text: string
  emotion?: CopilotEmotion
  chips?: string[]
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

  const open = useCopilotUi((s) => s.open)
  const setOpen = useCopilotUi((s) => s.setOpen)
  const characterId = useCopilotUi((s) => s.characterId)
  const setCharacterId = useCopilotUi((s) => s.setCharacterId)
  const character = CHARACTERS[characterId] || CHARACTERS.momo

  // Show only on main from-scratch workspace routes (exclude Start from my plan)
  const isVisible = pathname.startsWith('/workspace') && !pathname.startsWith('/workspace/existing')

  const step = Number(searchParams.get('step') ?? 0) || 0
  const sub = Number(searchParams.get('sub') ?? 0) || 0

  const [menuOpen, setMenuOpen] = useState(false)
  const [guidedActive, setGuidedActive] = useState(false)
  const [muted, setMuted] = useState(false)
  const [listening, setListening] = useState(false)
  const [busy, setBusy] = useState(false)
  const [speaking, setSpeaking] = useState(false)
  const [emotion, setEmotion] = useState<CopilotEmotion>('warm')
  const [justConfirmed, setJustConfirmed] = useState(false)
  const [interimText, setInterimText] = useState('')
  const [textInput, setTextInput] = useState('')
  const [history, setHistory] = useState<ChatTurn[]>([])
  const [error, setError] = useState('')
  const [questionIndex, setQuestionIndex] = useState(0)

  const lastPromptRef = useRef<string>('')
  const lastSignatureRef = useRef<string>('')
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null)
  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const mediaChunksRef = useRef<Blob[]>([])
  const skipWatcherRef = useRef(false)
  const suppressNextPromptRef = useRef(false)
  const hasOpenedOnceRef = useRef(false)
  const confirmTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const latestTranscriptRef = useRef('')
  const ttsAbortRef = useRef<AbortController | null>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const speechSeqRef = useRef(0)
  const clientAudioCacheRef = useRef<Map<string, string>>(new Map())
  const threadEndRef = useRef<HTMLDivElement | null>(null)

  const activeState = useMemo(
    () => resolveCompanionState({ listening, busy, speaking, emotion, justConfirmed }),
    [listening, busy, speaking, emotion, justConfirmed],
  )
  const reaction = character.reactions[activeState]

  const latestTurn = useMemo<ChatTurn>(() => {
    for (let i = history.length - 1; i >= 0; i--) {
      if (history[i].role === 'assistant') return history[i]
    }
    return { id: 'fallback', role: 'assistant', text: character.greeting, emotion: 'excited' }
  }, [history, character.greeting])

  const olderHistory = useMemo(() => {
    const idx = history.lastIndexOf(latestTurn)
    return (idx > 0 ? history.slice(0, idx) : []).slice(-4)
  }, [history, latestTurn])

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'auto', block: 'end' })
  }, [history.length])

  const pushTurn = useCallback((turn: Omit<ChatTurn, 'id'>) => {
    setHistory((prev) => [...prev.slice(-11), { ...turn, id: `${Date.now()}-${Math.random()}` }])
  }, [])

  const stopSpeech = useCallback(() => {
    speechSeqRef.current += 1
    if (ttsAbortRef.current) {
      ttsAbortRef.current.abort()
      ttsAbortRef.current = null
    }
    if (audioRef.current) {
      audioRef.current.onended = null
      audioRef.current.onerror = null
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
    for (const c of Object.values(CHARACTERS)) {
      const img = new Image()
      img.src = c.fullBodySrc
    }
  }, [isVisible])

  useEffect(() => {
    return () => {
      if (confirmTimerRef.current) clearTimeout(confirmTimerRef.current)
      stopSpeech()
      setOpen(false)
    }
  }, [stopSpeech, setOpen])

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
    (text: string, targetEmotion: CopilotEmotion, seq: number) => {
      if (seq !== speechSeqRef.current || typeof window === 'undefined' || !('speechSynthesis' in window)) {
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
        utter.onstart = () => {
          if (seq === speechSeqRef.current) setSpeaking(true)
        }
        utter.onend = () => {
          if (seq === speechSeqRef.current) setSpeaking(false)
        }
        utter.onerror = () => {
          if (seq === speechSeqRef.current) setSpeaking(false)
        }
        setSpeaking(true)
        window.speechSynthesis.speak(utter)
      } catch {
        if (seq === speechSeqRef.current) setSpeaking(false)
      }
    },
    [language, character.reactions],
  )

  const speak = useCallback(
    (text: string, targetEmotion: CopilotEmotion = 'warm', actionChips?: string[]) => {
      stopSpeech()
      const mySeq = speechSeqRef.current
      setEmotion(targetEmotion)
      pushTurn({ role: 'assistant', text, emotion: targetEmotion, chips: actionChips })
      if (muted || typeof window === 'undefined') return

      const cacheKey = `${character.id}|${language}|${targetEmotion}|${text}`
      const playAudioDataUrl = (dataUrl: string) => {
        if (mySeq !== speechSeqRef.current) return
        // Natural 1.0x playback — no pitch warping so Zephyr sounds smoothly like an 18yo teen
        const audio = new Audio(dataUrl)
        audioRef.current = audio
        audio.onended = () => {
          if (mySeq === speechSeqRef.current) setSpeaking(false)
        }
        audio.onerror = () => {
          if (mySeq !== speechSeqRef.current) return
          setSpeaking(false)
          speakBrowserFallback(text, targetEmotion, mySeq)
        }
        setSpeaking(true)
        void audio.play().catch((err: Error) => {
          if (mySeq !== speechSeqRef.current) return
          setSpeaking(false)
          if (err?.name !== 'AbortError' && err?.name !== 'NotAllowedError') {
            speakBrowserFallback(text, targetEmotion, mySeq)
          }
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
          if (mySeq !== speechSeqRef.current || controller.signal.aborted) return
          if (!res.ok || !data?.ok || !data?.audioBase64) {
            throw new Error(data?.error || 'TTS unavailable')
          }
          const mime = String(data.mimeType || 'audio/wav')
          const dataUrl = `data:${mime};base64,${data.audioBase64}`
          if (clientAudioCacheRef.current.size >= 30) {
            const firstKey = clientAudioCacheRef.current.keys().next().value
            if (firstKey) clientAudioCacheRef.current.delete(firstKey)
          }
          clientAudioCacheRef.current.set(cacheKey, dataUrl)
          playAudioDataUrl(dataUrl)
        } catch (err) {
          if (mySeq !== speechSeqRef.current || (err as Error)?.name === 'AbortError' || controller.signal.aborted) return
          speakBrowserFallback(text, targetEmotion, mySeq)
        }
      })()
    },
    [character.id, language, muted, pushTurn, speakBrowserFallback, stopSpeech],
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
    if (!isVisible || !open || !guidedActive) return
    if (suppressNextPromptRef.current) {
      suppressNextPromptRef.current = false
      if (pathname === '/workspace' && currentQuestion) {
        lastSignatureRef.current = currentQuestion.signature(brief)
      }
      return
    }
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
  }, [isVisible, open, guidedActive, pathname, currentQuestion?.id])

  useEffect(() => {
    if (!isVisible || !open || !guidedActive || pathname !== '/workspace' || !currentQuestion) return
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
        triggerReaction('excited')
        const idx = BRIEF_QUESTIONS.findIndex((q) => q.id === currentQuestion.id)
        const nextQ = idx >= 0 && idx + 1 < BRIEF_QUESTIONS.length ? BRIEF_QUESTIONS[idx + 1] : null
        if (nextQ) {
          suppressNextPromptRef.current = true
          setQuestionIndex(idx + 1)
          if (nextQ.step !== step || (nextQ.sub ?? 0) !== sub) {
            setBriefStep(nextQ.step, nextQ.sub ?? 0)
          }
        }
        speak(confirmText, 'excited', [`Selected: ${currentQuestion.fieldKey}`])
      }, 900)
      return () => clearTimeout(timer)
    }
  }, [isVisible, open, guidedActive, pathname, currentQuestion, brief, step, sub, setBriefStep, speak, triggerReaction])

  const sendCommand = useCallback(
    async (payload: { transcript?: string; audioBase64?: string; mimeType?: string }) => {
      if (!payload.transcript?.trim() && !payload.audioBase64) return
      if (payload.transcript?.trim()) {
        pushTurn({ role: 'user', text: payload.transcript.trim() })
      } else {
        pushTurn({ role: 'user', text: '🎤 Voice note' })
      }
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
            characterId: character.id,
            currentQuestion: currentQuestion ? lastPromptRef.current : getWorkspacePrompt(pathname),
            stateSnapshot,
          }),
        })
        const data = await res.json()
        if (!res.ok || !data.ok) throw new Error(data?.error || 'Could not process voice command.')

        const nextEmotion: CopilotEmotion = (data.emotion as CopilotEmotion) || 'excited'
        const actions: CopilotAction[] = Array.isArray(data.actions) ? data.actions : []
        let labels: string[] = []
        if (actions.length > 0) {
          skipWatcherRef.current = true
          labels = executeCopilotActions(actions, {
            pathname,
            step,
            sub,
            setBriefStep,
            navigate,
          })
          triggerReaction(nextEmotion)
          if (pathname === '/workspace') {
            const activeIdx = currentQuestion
              ? BRIEF_QUESTIONS.findIndex((q) => q.id === currentQuestion.id)
              : questionIndex
            const nextIdx = resolveNextQuestionIndex(actions, Math.max(0, activeIdx))
            if (nextIdx !== activeIdx) {
              suppressNextPromptRef.current = true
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
        if (data.replyText) {
          lastPromptRef.current = data.replyText
          speak(data.replyText, nextEmotion, labels.length ? labels : undefined)
        }
      } catch (err) {
        setEmotion('confused')
        setError(String((err as Error)?.message || err))
      } finally {
        setBusy(false)
      }
    },
    [pathname, language, character.id, currentQuestion, questionIndex, stateSnapshot, step, sub, setBriefStep, navigate, speak, triggerReaction, pushTurn],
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
          characterId: character.id,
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
  }, [pathname, language, character.id, currentQuestion, stateSnapshot, speak])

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
        setError('Microphone recording is not supported in this browser. Type below!')
        return
      }
      stopSpeech()
      setError('')
      setInterimText(`${character.name} is listening… tap mic when done!`)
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
  }, [character.name, listening, language, runCommand, sendCommand, stopSpeech])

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
      return currentQuestion.quickChips.slice(0, 3)
    }
    return pathname === '/workspace/massing'
      ? ['Open finishes', 'Explain 3D view']
      : pathname === '/workspace/directions'
        ? ['Open 2D plan', 'Open 3D massing']
        : []
  }, [pathname, currentQuestion])

  const openAssistant = () => {
    setOpen(true)
    if (!hasOpenedOnceRef.current) {
      hasOpenedOnceRef.current = true
      setGuidedActive(true)
    }
  }

  if (!isVisible) return null

  return (
    <div
      className="fixed bottom-3 right-3 sm:bottom-4 sm:right-4 z-40 pointer-events-none max-w-[calc(100vw-1.5rem)]"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          setMenuOpen(false)
          setOpen(false)
          setGuidedActive(false)
          stopSpeech()
        }
      }}
    >
      {open ? (
        <section
          aria-label={`${character.name}, Anime Studio Companion`}
          className="flex items-end gap-2 sm:gap-2.5 max-w-full"
        >
          {/* Left Stack: Top Bar + History + Shaped Cloud + Suggestions + Composer */}
          <div className="pointer-events-auto flex flex-col gap-2 w-[min(calc(100vw-7.25rem),308px)] min-w-0">
            {/* Single Clean Studio Header Pill */}
            <div className="relative flex items-center justify-between gap-2 rounded-full border border-line-strong bg-bg-raised px-3 py-1 shadow-sm">
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                aria-expanded={menuOpen}
                aria-label="Switch companion character"
                className="flex items-center gap-1.5 min-w-0 text-left hover:text-accent focus-visible:outline-2 focus-visible:outline-accent"
              >
                <span className="font-mono text-[0.68rem] font-semibold uppercase tracking-wider text-ink truncate">
                  {character.name}
                </span>
                <span className="text-[0.65rem] text-ink-dim truncate">· {reaction.label}</span>
                <ChevronDown size={13} className="text-ink-dim flex-none" />
              </button>

              <div className="flex items-center gap-0.5 flex-none">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void narratePage()}
                  aria-label="Explain this page"
                  title="Explain page"
                  className="p-1.5 rounded-full hover:bg-bg-inset text-ink-dim hover:text-ink disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-accent"
                >
                  <BookOpen size={14} />
                </button>
                {pathname === '/workspace' && (
                  <button
                    type="button"
                    onClick={skipQuestion}
                    aria-label="Next step question"
                    title="Next question"
                    className="p-1.5 rounded-full hover:bg-bg-inset text-ink-dim hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
                  >
                    <SkipForward size={14} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const nextMuted = !muted
                    setMuted(nextMuted)
                    if (nextMuted) stopSpeech()
                  }}
                  aria-label={muted ? 'Unmute voice' : 'Mute voice'}
                  title={muted ? 'Unmute' : 'Mute'}
                  className="p-1.5 rounded-full hover:bg-bg-inset text-ink-dim hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
                >
                  {muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false)
                    setOpen(false)
                    setGuidedActive(false)
                    stopSpeech()
                  }}
                  aria-label={`Minimize ${character.name}`}
                  title="Minimize"
                  className="p-1.5 rounded-full hover:bg-bg-inset text-ink-dim hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
                >
                  <X size={14} />
                </button>
              </div>

              {/* Character Switcher Dropdown */}
              {menuOpen && (
                <div
                  role="menu"
                  aria-label="Choose anime studio companion"
                  className="absolute left-0 top-full mt-1.5 z-50 w-60 rounded-xl border border-line-strong bg-bg-raised p-1.5 shadow-xl space-y-0.5"
                >
                  {CHARACTER_ROSTER.map((slot) => {
                    const active = slot.id === character.id
                    return (
                      <button
                        key={slot.id}
                        type="button"
                        disabled={!slot.available}
                        onClick={() => {
                          if (!slot.available) return
                          setCharacterId(slot.id)
                          setMenuOpen(false)
                          const chosen = CHARACTERS[slot.id as keyof typeof CHARACTERS]
                          if (chosen) speak(chosen.greeting, 'excited')
                        }}
                        className={cx(
                          'w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors',
                          active
                            ? 'bg-ink text-white'
                            : slot.available
                              ? 'text-ink hover:bg-bg-inset'
                              : 'text-ink-faint opacity-60 cursor-not-allowed',
                        )}
                      >
                        <span className="min-w-0 truncate">
                          <span className="font-semibold">{slot.name}</span>
                          <span className={cx('block text-[0.65rem] truncate', active ? 'text-white/80' : 'text-ink-dim')}>
                            {slot.tagline}
                          </span>
                        </span>
                        <span className="font-mono text-[0.6rem] uppercase flex-none">
                          {active ? 'Active' : slot.available ? 'Use' : 'Soon'}
                        </span>
                      </button>
                    )
                  })}
                </div>
              )}
            </div>

            {/* Conversation History Thread (appears cleanly after first exchange) */}
            {olderHistory.length > 0 && (
              <div className="max-h-[96px] overflow-y-auto flex flex-col gap-1 px-1">
                {olderHistory.map((m) => (
                  <div
                    key={m.id}
                    className={cx(
                      'text-[0.7rem] leading-snug px-2.5 py-1 rounded-xl border max-w-[92%] break-words',
                      m.role === 'user'
                        ? 'self-end bg-ink text-white border-ink'
                        : 'self-start bg-bg-raised text-ink-dim border-line',
                    )}
                  >
                    {m.role === 'user' ? m.text : `${character.name}: ${m.text}`}
                  </div>
                ))}
                <div ref={threadEndRef} />
              </div>
            )}

            {/* Pinched Comic Speech Cloud (safe padding so ink curves never clip text) */}
            <div className="relative px-7 py-5">
              <svg
                aria-hidden="true"
                viewBox="0 0 320 120"
                preserveAspectRatio="none"
                className="pointer-events-none absolute inset-0 h-full w-full drop-shadow-sm"
              >
                <path
                  d="M 24 14 C 90 4, 130 22, 175 18 C 222 14, 265 4, 296 14 C 314 20, 314 96, 296 102 C 260 112, 215 96, 172 99 C 128 102, 82 114, 24 102 C 6 96, 6 20, 24 14 Z"
                  fill="#ffffff"
                  stroke="#171717"
                  strokeWidth="2.2"
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                />
              </svg>
              {/* Pointed Comic Tail aimed at companion */}
              <svg
                aria-hidden="true"
                width="18"
                height="14"
                viewBox="0 0 18 14"
                className="pointer-events-none absolute -bottom-[10px] right-7"
              >
                <path d="M2 0 L16 13 L10 0 Z" fill="#ffffff" />
                <path d="M2 0 L16 13 L10 0" fill="none" stroke="#171717" strokeWidth="2.2" strokeLinejoin="round" />
              </svg>

              <div role="status" className="relative z-10 space-y-1.5">
                <p className="text-[0.78rem] font-medium leading-relaxed text-ink">
                  {latestTurn.text}
                </p>

                {latestTurn.chips && latestTurn.chips.length > 0 && (
                  <div className="flex flex-wrap gap-1 pt-0.5">
                    {latestTurn.chips.map((c, i) => (
                      <span
                        key={i}
                        className="text-[0.62rem] font-mono px-1.5 py-0.5 rounded bg-bg-inset text-ink border border-line"
                      >
                        ✓ {c}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {listening && (
              <div
                aria-live="polite"
                className="flex items-center gap-2 rounded-full border border-ink bg-bg-raised px-3 py-1.5 text-xs text-ink shadow-sm"
              >
                <span className="h-2 w-2 rounded-full bg-ink flex-none" />
                <span className="min-w-0 truncate">{interimText || 'Listening… speak right ahead!'}</span>
              </div>
            )}

            {error && (
              <p role="alert" className="text-[0.7rem] text-bad bg-bg-raised border border-line-strong rounded-xl px-3 py-1.5 shadow-sm">
                {error}
              </p>
            )}

            {/* Single Clean Suggestion + Mic/Input Row */}
            {quickChips.length > 0 && !listening && (
              <div className="flex flex-wrap items-center gap-1.5 px-1">
                {quickChips.map((q) => (
                  <button
                    key={q}
                    type="button"
                    disabled={busy}
                    onClick={() => void runCommand(q)}
                    className="px-2.5 py-1 rounded-full border border-line-strong bg-bg-raised hover:bg-bg-inset text-[0.68rem] text-ink transition-colors disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-accent"
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault()
                const val = textInput.trim()
                if (!val || busy) return
                setTextInput('')
                void runCommand(val)
              }}
              className="flex items-center gap-1 rounded-full border border-line-strong bg-bg-raised p-1 shadow-md"
            >
              <button
                type="button"
                disabled={busy}
                onClick={toggleMic}
                aria-label={listening ? 'Stop listening' : `Speak to ${character.name}`}
                className={cx(
                  'p-2 rounded-full flex-none transition-colors focus-visible:outline-2 focus-visible:outline-accent',
                  listening ? 'bg-ink text-white' : 'bg-accent text-white hover:opacity-90',
                )}
              >
                {listening ? <MicOff size={15} /> : <Mic size={15} />}
              </button>

              <input
                type="text"
                value={textInput}
                onChange={(e) => setTextInput(e.target.value)}
                placeholder={busy ? `${character.name} is thinking…` : `Message ${character.name}…`}
                disabled={busy}
                className="flex-1 min-w-0 bg-transparent px-2 py-1 text-xs text-ink outline-none placeholder:text-ink-faint"
              />

              <button
                type="submit"
                disabled={busy || !textInput.trim()}
                aria-label="Send message"
                className="p-2 rounded-full border border-line bg-bg text-ink hover:bg-bg-inset disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-accent"
              >
                <Send size={15} />
              </button>
            </form>
          </div>

          {/* Right Column: Compact Full-Body Companion inside Dedicated Studio Gutter */}
          <div className="pointer-events-auto relative flex-none flex flex-col items-center">
            <span
              aria-hidden="true"
              className="mb-1 px-1.5 py-0.5 rounded-full border border-line-strong bg-bg-raised font-mono text-[0.6rem] font-semibold text-ink shadow-xs"
            >
              {reaction.badge}
            </span>
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false)
                setOpen(false)
                stopSpeech()
              }}
              aria-label={`${character.name} (${reaction.label}), click to minimize`}
              className="relative flex-none select-none rounded-xl focus-visible:outline-2 focus-visible:outline-accent"
            >
              <img
                src={character.fullBodySrc}
                alt={`${character.name} full-body anime studio companion`}
                className="h-[116px] sm:h-[144px] w-auto object-contain object-bottom drop-shadow-md pointer-events-none"
              />
            </button>
          </div>
        </section>
      ) : (
        <button
          type="button"
          onClick={openAssistant}
          aria-label={`Talk with ${character.name}, ${character.title}`}
          className="pointer-events-auto group flex items-center gap-2 rounded-full border border-line-strong bg-bg-raised pl-1 pr-3 py-1 text-xs font-medium text-ink shadow-lg hover:border-accent transition-colors focus-visible:outline-2 focus-visible:outline-accent"
        >
          <img
            src={character.fullBodySrc}
            alt={character.name}
            className="h-8 w-8 rounded-full object-cover object-[50%_12%] border border-line bg-bg-inset flex-none"
          />
          <span className="flex flex-col items-start leading-tight">
            <span className="font-semibold text-ink">Ask {character.name}</span>
            <span className="text-[0.62rem] text-ink-dim">{character.title}</span>
          </span>
        </button>
      )}
    </div>
  )
}
