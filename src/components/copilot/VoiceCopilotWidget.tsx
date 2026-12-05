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
  MessageSquareText,
} from 'lucide-react'
import { useStudio } from '@/state/studio.ts'
import { useLanguage } from '@/lib/i18n/index.ts'
import {
  BRIEF_QUESTIONS,
  getConfirmForCharacter,
  getPromptForCharacter,
  getQuestionForLocation,
  getWorkspacePromptForCharacter,
  resolveNextQuestionIndex,
} from '@/lib/copilot/questionBank.ts'
import { executeCopilotActions, type CopilotAction } from '@/lib/copilot/actionExecutor.ts'
import {
  CHARACTERS,
  CHARACTER_ROSTER,
  pickPreferredVoice,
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

// 44-byte header + 4 bytes silence (8kHz 8-bit mono PCM) to synchronously bless a persistent Audio element on user click
const SILENT_WAV_DATA_URL =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQQAAACAgICA'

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
  const hasBriefRail = pathname === '/workspace'

  const step = Number(searchParams.get('step') ?? 0) || 0
  const sub = Number(searchParams.get('sub') ?? 0) || 0

  const [menuOpen, setMenuOpen] = useState(false)
  const [showDialogue, setShowDialogue] = useState(false)
  const [guidedActive, setGuidedActive] = useState(false)
  const [muted, setMuted] = useState(false)
  const [listening, setListening] = useState(false)
  const [busy, setBusy] = useState(false)
  const [ttsPending, setTtsPending] = useState(false)
  const [speaking, setSpeaking] = useState(false)
  const [emotion, setEmotion] = useState<CopilotEmotion>('warm')
  const [justConfirmed, setJustConfirmed] = useState(false)
  const [interimText, setInterimText] = useState('')
  const [textInput, setTextInput] = useState('')
  const [history, setHistory] = useState<ChatTurn[]>([])
  const [error, setError] = useState('')
  const [usingBrowserFallback, setUsingBrowserFallback] = useState(false)
  const [questionIndex, setQuestionIndex] = useState(0)

  const lastPromptRef = useRef<string>('')
  const lastSignatureRef = useRef<string>('')
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null)
  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const mediaChunksRef = useRef<Blob[]>([])
  const skipWatcherRef = useRef(false)
  const suppressNextPromptRef = useRef(false)
  const confirmTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const latestTranscriptRef = useRef('')
  const ttsAbortRef = useRef<AbortController | null>(null)
  const unlockedAudioRef = useRef<HTMLAudioElement | null>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const speechSeqRef = useRef(0)
  const clientAudioCacheRef = useRef<Map<string, string>>(new Map())
  const threadEndRef = useRef<HTMLDivElement | null>(null)

  const activeState = useMemo(
    () => resolveCompanionState({ listening, busy: busy || ttsPending, speaking, emotion, justConfirmed }),
    [listening, busy, ttsPending, speaking, emotion, justConfirmed],
  )
  const reaction = character.reactions[activeState]
  const activeSpriteSrc = character.expressionSprites?.[activeState] || character.fullBodySrc

  const recentHistory = useMemo(() => {
    if (history.length) return history.slice(-6)
    return [{ id: 'greeting', role: 'assistant' as const, text: character.greeting, emotion: 'excited' as const }]
  }, [history, character.greeting])

  useEffect(() => {
    if (showDialogue) {
      threadEndRef.current?.scrollIntoView({ behavior: 'auto', block: 'end' })
    }
  }, [history.length, showDialogue])

  const pushTurn = useCallback((turn: Omit<ChatTurn, 'id'>) => {
    setHistory((prev) => [...prev.slice(-11), { ...turn, id: `${Date.now()}-${Math.random()}` }])
  }, [])

  const unlockAudio = useCallback(() => {
    if (typeof window === 'undefined') return null
    const audio = unlockedAudioRef.current || new Audio()
    unlockedAudioRef.current = audio
    if (audio.paused) {
      audio.preload = 'auto'
      audio.muted = true
      audio.src = SILENT_WAV_DATA_URL
      void audio
        .play()
        .then(() => {
          if (audio.src === SILENT_WAV_DATA_URL) {
            audio.pause()
            audio.muted = false
          }
        })
        .catch(() => {
          audio.muted = false
        })
    }
    return audio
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
      audioRef.current = null
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel()
    }
    setTtsPending(false)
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
    for (const slot of CHARACTER_ROSTER) {
      if (!slot.available) continue
      const c = CHARACTERS[slot.id]
      if (!c) continue
      const urls = [c.fullBodySrc, ...Object.values(c.expressionSprites || {})]
      for (const src of urls) {
        if (!src) continue
        const img = new Image()
        img.src = src
      }
    }
  }, [isVisible])

  useEffect(() => {
    const cache = clientAudioCacheRef.current
    return () => {
      if (confirmTimerRef.current) clearTimeout(confirmTimerRef.current)
      stopSpeech()
      setOpen(false)
      for (const u of cache.values()) {
        if (u.startsWith('blob:')) URL.revokeObjectURL(u)
      }
      cache.clear()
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

  const activeQuestionIndex = useMemo(() => {
    if (pathname !== '/workspace') return 0
    const byIndex = BRIEF_QUESTIONS[questionIndex]
    if (byIndex && byIndex.step === step && (byIndex.sub ?? 0) === sub) return questionIndex
    const matchingIdx = BRIEF_QUESTIONS.findIndex(
      (q) => q.step === step && (q.sub ?? 0) === sub,
    )
    return matchingIdx >= 0 ? matchingIdx : 0
  }, [pathname, step, sub, questionIndex])

  const currentQuestion = useMemo(() => {
    if (pathname !== '/workspace') return null
    return BRIEF_QUESTIONS[activeQuestionIndex] ?? getQuestionForLocation(pathname, step, sub)
  }, [pathname, step, sub, activeQuestionIndex])

  const speakBrowserFallback = useCallback(
    (text: string, targetEmotion: CopilotEmotion, seq: number, targetChar = character) => {
      if (seq !== speechSeqRef.current || typeof window === 'undefined' || !('speechSynthesis' in window)) {
        return
      }
      try {
        window.speechSynthesis.cancel()
        const utter = new SpeechSynthesisUtterance(text)
        utter.lang = SPEECH_LANG[language] || 'en-IN'
        const voice = pickPreferredVoice(
          window.speechSynthesis.getVoices(),
          language,
          targetChar.gender || 'female',
          targetChar.id,
        )
        if (voice) utter.voice = voice
        const meta = targetChar.reactions[targetEmotion] || targetChar.reactions.warm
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
    [language, character],
  )

  const speak = useCallback(
    (text: string, targetEmotion: CopilotEmotion = 'warm', actionChips?: string[], overrideCharacterId?: string) => {
      stopSpeech()
      const mySeq = speechSeqRef.current
      const activeChar = (overrideCharacterId ? CHARACTERS[overrideCharacterId as keyof typeof CHARACTERS] : null) || character
      const activeCharId = activeChar.id
      setEmotion(targetEmotion)
      pushTurn({ role: 'assistant', text, emotion: targetEmotion, chips: actionChips })
      if (muted || typeof window === 'undefined') return

      const cacheKey = `${activeCharId}|${language}|${targetEmotion}|${text}`
      const playAudioUrl = (audioUrl: string) => {
        if (mySeq !== speechSeqRef.current) return
        const audio = unlockedAudioRef.current || new Audio()
        unlockedAudioRef.current = audio
        audioRef.current = audio
        audio.onended = null
        audio.onerror = null
        audio.pause()
        audio.muted = false
        audio.src = audioUrl
        audio.preservesPitch = activeChar.audioPlayback.preservesPitch
        audio.playbackRate = activeChar.audioPlayback.rate
        audio.onended = () => {
          if (mySeq === speechSeqRef.current) setSpeaking(false)
        }
        audio.onerror = () => {
          if (mySeq !== speechSeqRef.current) return
          setTtsPending(false)
          setSpeaking(false)
          setUsingBrowserFallback(true)
          speakBrowserFallback(text, targetEmotion, mySeq, activeChar)
        }
        setTtsPending(false)
        setUsingBrowserFallback(false)
        setSpeaking(true)
        void audio.play().catch((err: Error) => {
          if (mySeq !== speechSeqRef.current) return
          setTtsPending(false)
          setSpeaking(false)
          if (err?.name === 'AbortError') return
          if (err?.name === 'NotAllowedError') {
            setError('Browser paused autoplay—tap Speak or Book to play voice.')
          }
          setUsingBrowserFallback(true)
          speakBrowserFallback(text, targetEmotion, mySeq, activeChar)
        })
      }

      const cached = clientAudioCacheRef.current.get(cacheKey)
      if (cached) {
        playAudioUrl(cached)
        return
      }

      const controller = new AbortController()
      ttsAbortRef.current = controller
      setTtsPending(true)
      void (async () => {
        try {
          const res = await fetch('/api/copilot/speak', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              text,
              emotion: targetEmotion,
              language,
              characterId: activeCharId,
            }),
            signal: controller.signal,
          })
          const data = await res.json().catch(() => ({}))
          if (mySeq !== speechSeqRef.current || controller.signal.aborted) return
          if (!res.ok || !data?.ok || !data?.audioBase64) {
            throw new Error(data?.error || 'TTS unavailable')
          }
          const mime = String(data.mimeType || 'audio/wav')
          const raw = atob(String(data.audioBase64))
          const bytes = new Uint8Array(raw.length)
          for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i)
          const blobUrl = URL.createObjectURL(new Blob([bytes], { type: mime }))
          if (clientAudioCacheRef.current.size >= 30) {
            const firstKey = clientAudioCacheRef.current.keys().next().value
            if (firstKey) {
              const evicted = clientAudioCacheRef.current.get(firstKey)
              if (evicted?.startsWith('blob:')) URL.revokeObjectURL(evicted)
              clientAudioCacheRef.current.delete(firstKey)
            }
          }
          clientAudioCacheRef.current.set(cacheKey, blobUrl)
          playAudioUrl(blobUrl)
        } catch (err) {
          if (mySeq !== speechSeqRef.current || (err as Error)?.name === 'AbortError' || controller.signal.aborted) return
          setTtsPending(false)
          setUsingBrowserFallback(true)
          speakBrowserFallback(text, targetEmotion, mySeq, activeChar)
        }
      })()
    },
    [character, language, muted, pushTurn, speakBrowserFallback, stopSpeech],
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
      const prompt = getPromptForCharacter(currentQuestion, character.id, lastPromptRef.current)
      lastPromptRef.current = prompt
      speak(prompt, 'excited')
    } else if (pathname !== '/workspace') {
      const prompt = getWorkspacePromptForCharacter(pathname, character.id, lastPromptRef.current)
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
        const confirmText = getConfirmForCharacter(currentQuestion, character.id)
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
  }, [isVisible, open, guidedActive, pathname, currentQuestion, brief, step, sub, setBriefStep, speak, triggerReaction, character.id])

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
            currentQuestion: currentQuestion ? lastPromptRef.current : getWorkspacePromptForCharacter(pathname, character.id),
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
    unlockAudio()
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
  }, [pathname, language, character.id, currentQuestion, stateSnapshot, speak, unlockAudio])

  const toggleMic = useCallback(() => {
    unlockAudio()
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
        setError('Microphone not supported here. Open dialogue box below to type.')
        setShowDialogue(true)
        return
      }
      stopSpeech()
      setError('')
      setInterimText('Listening… tap mic when done')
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
  }, [listening, language, runCommand, sendCommand, stopSpeech, unlockAudio])

  const skipQuestion = () => {
    unlockAudio()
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
    unlockAudio()
    suppressNextPromptRef.current = false
    setError('')
    setOpen(true)
    setGuidedActive(true)
  }

  if (!isVisible) return null

  return (
    <div
      className={cx(
        'fixed right-4 z-40 pointer-events-none flex flex-col items-end gap-2 max-w-[calc(100vw-2rem)]',
        hasBriefRail ? 'top-[124px] sm:top-[132px]' : 'top-[72px] sm:top-[76px]',
      )}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          if (menuOpen) {
            setMenuOpen(false)
            return
          }
          if (showDialogue) {
            setShowDialogue(false)
            return
          }
          setOpen(false)
          setGuidedActive(false)
          stopSpeech()
        }
      }}
    >
      {open ? (
        <section
          aria-label={`${character.name}, Studio Voice Companion`}
          className="pointer-events-auto flex flex-col items-end gap-1.5"
        >
          {/* Minimal Top Header Bar (Character Switcher + Mute + Close) */}
          <div className="relative flex items-center gap-1 rounded-full border border-line-strong bg-bg-raised/95 px-2.5 py-1 shadow-sm">
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-expanded={menuOpen}
              aria-label="Switch companion character"
              className="flex items-center gap-1 text-left hover:text-accent focus-visible:outline-2 focus-visible:outline-accent"
            >
              <span className="font-mono text-[0.66rem] font-semibold uppercase tracking-wider text-ink">
                {character.name}
              </span>
              <span className="inline-flex items-center gap-1 font-mono text-[0.62rem] text-ink-dim">
                <span>{reaction.badge}</span>
                <span>{ttsPending && !speaking ? 'Warming voice…' : reaction.label}</span>
                {speaking && (
                  <span aria-hidden="true" className="inline-flex items-end gap-[2px] h-2.5 ml-0.5">
                    <span
                      className="w-[2px] rounded-full animate-pulse h-1.5"
                      style={{ backgroundColor: character.accentHex || 'currentColor' }}
                    />
                    <span
                      className="w-[2px] rounded-full animate-pulse h-2.5 [animation-delay:120ms]"
                      style={{ backgroundColor: character.accentHex || 'currentColor' }}
                    />
                    <span
                      className="w-[2px] rounded-full animate-pulse h-1 [animation-delay:240ms]"
                      style={{ backgroundColor: character.accentHex || 'currentColor' }}
                    />
                  </span>
                )}
              </span>
              <ChevronDown size={13} className="text-ink-dim flex-none" />
            </button>

            <button
              type="button"
              onClick={() => {
                const nextMuted = !muted
                setMuted(nextMuted)
                if (nextMuted) stopSpeech()
              }}
              aria-label={muted ? 'Unmute voice' : 'Mute voice'}
              title={muted ? 'Unmute' : 'Mute'}
              className="p-1 rounded-full hover:bg-bg-inset text-ink-dim hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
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
              className="p-1 rounded-full hover:bg-bg-inset text-ink-dim hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
            >
              <X size={14} />
            </button>

            {/* Character Switcher Dropdown */}
            {menuOpen && (
              <div
                role="menu"
                aria-label="Choose studio companion"
                className="absolute right-0 top-full mt-1.5 z-50 w-60 rounded-lg border border-line-strong bg-bg-raised p-1.5 shadow-xl space-y-0.5"
              >
                {CHARACTER_ROSTER.map((slot) => {
                  const active = slot.id === character.id
                  const profile = CHARACTERS[slot.id]
                  return (
                    <button
                      key={slot.id}
                      type="button"
                      disabled={!slot.available}
                      onClick={() => {
                        if (!slot.available || !profile) return
                        unlockAudio()
                        setError('')
                        setCharacterId(slot.id)
                        setMenuOpen(false)
                        const initialEmotion: CopilotEmotion =
                          slot.id === 'riya' || slot.id === 'aria' || slot.id === 'lloyd'
                            ? 'teasing'
                            : slot.id === 'kiki'
                              ? 'warm'
                              : 'excited'
                        speak(profile.greeting, initialEmotion, undefined, slot.id)
                      }}
                      className={cx(
                        'w-full flex items-center justify-between gap-2 rounded px-2 py-1.5 text-left text-xs transition-colors',
                        active
                          ? 'bg-ink text-white'
                          : slot.available
                            ? 'text-ink hover:bg-bg-inset'
                            : 'text-ink-faint opacity-60 cursor-not-allowed',
                      )}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        {slot.available && profile ? (
                          <img
                            src={profile.fullBodySrc}
                            alt=""
                            className="h-7 w-7 rounded-full object-cover object-[50%_12%] border border-line bg-bg-inset flex-none"
                          />
                        ) : (
                          <span className="h-7 w-7 rounded-full border border-line bg-bg-inset flex items-center justify-center text-[0.65rem] font-semibold flex-none">
                            {slot.name[0]}
                          </span>
                        )}
                        <span className="min-w-0 truncate">
                          <span className="font-semibold">{slot.name}</span>
                          <span className={cx('block text-[0.62rem] truncate', active ? 'text-white/80' : 'text-ink-dim')}>
                            {slot.tagline}
                          </span>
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

          {/* Full-Body Character Figure (Pure Voice Presence, Zero Cloud Box) */}
          <div className="relative flex flex-col items-center">
            {character.accentHex && (
              <div
                aria-hidden="true"
                className={cx(
                  'pointer-events-none absolute inset-x-2 top-3 bottom-9 rounded-full blur-xl transition-opacity duration-300',
                  activeState === 'standing' ? 'opacity-0' : 'opacity-20',
                )}
                style={{ backgroundColor: character.accentHex }}
              />
            )}
            {reaction.mark && (
              <span
                aria-hidden="true"
                className={cx(
                  'pointer-events-none absolute -top-1 left-0 z-10 rounded-full border px-1.5 py-0.5 font-mono text-[0.66rem] font-bold shadow-sm transition-all duration-200',
                  activeState === 'dramatic' || activeState === 'confused'
                    ? 'border-accent bg-accent text-white'
                    : 'border-line-strong bg-bg-raised/95 text-ink',
                )}
                style={
                  activeState === 'dramatic' || activeState === 'confused'
                    ? undefined
                    : character.accentHex
                      ? { borderColor: character.accentHex, color: character.accentHex }
                      : undefined
                }
              >
                {reaction.mark}
              </span>
            )}
            <img
              src={activeSpriteSrc}
              alt={`${character.name} full-body studio companion`}
              className={cx(
                'relative z-[1] h-[144px] sm:h-[172px] w-auto object-contain select-none drop-shadow-md pointer-events-none transition-transform duration-300 ease-out origin-bottom',
                reaction.poseClass,
              )}
            />

            {/* Compact Voice & Action Dock right under her feet */}
            <div className="mt-1 flex items-center gap-1 rounded-full border border-line-strong bg-bg-raised/95 p-1 shadow-md">
              <button
                type="button"
                disabled={busy}
                onClick={toggleMic}
                aria-label={listening ? 'Stop listening' : `Speak to ${character.name}`}
                className={cx(
                  'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-[0.7rem] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent',
                  listening ? 'bg-ink text-white' : 'bg-accent text-white hover:opacity-90',
                )}
              >
                {listening ? <MicOff size={14} /> : <Mic size={14} />}
                <span>{listening ? 'Listening…' : 'Speak'}</span>
              </button>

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
                onClick={() => setShowDialogue((v) => !v)}
                aria-expanded={showDialogue}
                aria-label={showDialogue ? 'Hide dialogue' : 'Show dialogue'}
                title={showDialogue ? 'Hide dialogue' : 'Show dialogue'}
                className={cx(
                  'p-1.5 rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-accent',
                  showDialogue ? 'bg-ink text-white' : 'hover:bg-bg-inset text-ink-dim hover:text-ink',
                )}
              >
                <MessageSquareText size={14} />
              </button>
            </div>
          </div>

          {usingBrowserFallback && !muted && (
            <p className="rounded border border-line bg-bg-raised/90 px-2 py-0.5 text-[0.62rem] text-ink-dim">
              Browser voice fallback (Gemini TTS quota reached)
            </p>
          )}
          {/* Live Mic Interim / Error Notice (only while actively listening or on error) */}
          {listening && interimText && !showDialogue && (
            <p aria-live="polite" className="max-w-[240px] truncate rounded border border-line-strong bg-bg-raised px-2.5 py-1 text-[0.68rem] text-ink shadow-sm">
              {interimText}
            </p>
          )}
          {error && !showDialogue && (
            <p role="alert" className="max-w-[240px] rounded border border-line-strong bg-bg-raised px-2.5 py-1 text-[0.68rem] text-bad shadow-sm">
              {error}
            </p>
          )}

          {/* Optional Compact Dialogue Rectangle below her (shown ONLY when toggled on) */}
          {showDialogue && (
            <div
              role="region"
              aria-label={`${character.name} dialogue`}
              className="w-[min(calc(100vw-2rem),268px)] rounded-md border border-line-strong bg-bg-raised p-2.5 shadow-lg space-y-2"
            >
              <div className="max-h-[140px] overflow-y-auto space-y-1.5 pr-0.5">
                {recentHistory.map((m) => (
                  <div
                    key={m.id}
                    className={cx(
                      'text-[0.72rem] leading-snug rounded px-2 py-1.5 border break-words',
                      m.role === 'user'
                        ? 'ml-4 bg-ink text-white border-ink'
                        : 'mr-2 bg-bg-inset text-ink border-line',
                    )}
                  >
                    <p>{m.text}</p>
                    {m.chips && m.chips.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-1">
                        {m.chips.map((c, i) => (
                          <span
                            key={i}
                            className="text-[0.6rem] font-mono px-1.5 py-0.5 rounded bg-bg text-ink border border-line"
                          >
                            ✓ {c}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
                <div ref={threadEndRef} />
              </div>

              {error && (
                <p role="alert" className="text-[0.68rem] text-bad bg-bg-inset border border-line rounded px-2 py-1">
                  {error}
                </p>
              )}

              {quickChips.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {quickChips.map((q) => (
                    <button
                      key={q}
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        unlockAudio()
                        void runCommand(q)
                      }}
                      className="px-2 py-0.5 rounded border border-line bg-bg hover:bg-bg-inset text-[0.66rem] text-ink disabled:opacity-50"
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
                  unlockAudio()
                  setTextInput('')
                  void runCommand(val)
                }}
                className="flex items-center gap-1 border border-line rounded bg-bg px-2 py-1"
              >
                <input
                  type="text"
                  value={textInput}
                  onChange={(e) => setTextInput(e.target.value)}
                  placeholder={busy ? 'Thinking…' : `Type to ${character.name}…`}
                  disabled={busy}
                  className="flex-1 min-w-0 bg-transparent text-xs text-ink outline-none placeholder:text-ink-faint"
                />
                <button
                  type="submit"
                  disabled={busy || !textInput.trim()}
                  aria-label="Send message"
                  className="p-1 text-ink hover:text-accent disabled:opacity-40"
                >
                  <Send size={14} />
                </button>
              </form>
            </div>
          )}
        </section>
      ) : (
        <button
          type="button"
          onClick={openAssistant}
          aria-label={`Talk with ${character.name}, ${character.title}`}
          className="pointer-events-auto group flex items-center gap-2 rounded-full border border-line-strong bg-bg-raised/95 pl-1 pr-3 py-1 text-xs font-medium text-ink shadow-md hover:border-accent transition-colors focus-visible:outline-2 focus-visible:outline-accent"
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
