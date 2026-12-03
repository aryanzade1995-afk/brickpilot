export type CopilotEmotion = 'excited' | 'teasing' | 'dramatic' | 'thinking' | 'warm' | 'confused'
export type CompanionState = CopilotEmotion | 'listening' | 'standing'
export type CharacterId = 'momo'

export interface ReactionMeta {
  badge: string
  label: string
  rate: number
  pitch: number
}

export interface CharacterProfile {
  id: CharacterId
  name: string
  title: string
  greeting: string
  fullBodySrc: string
  reactions: Record<CompanionState, ReactionMeta>
}

export const CHARACTERS: Record<CharacterId, CharacterProfile> = {
  momo: {
    id: 'momo',
    name: 'Momo',
    title: 'Blueprint Buddy',
    greeting: 'Heya!! I am Momo! Ready to draw something awesome—what should we name your villa?',
    fullBodySrc: '/copilot/momo-fullbody.webp',
    reactions: {
      standing: { badge: '✎', label: 'Ready!', rate: 1.04, pitch: 1.24 },
      listening: { badge: '◉', label: 'Listening…', rate: 1.02, pitch: 1.24 },
      thinking: { badge: '···', label: 'Brainstorming…', rate: 0.98, pitch: 1.2 },
      excited: { badge: '✦ !!', label: 'Hyped!', rate: 1.09, pitch: 1.32 },
      teasing: { badge: '♪', label: 'Playful', rate: 1.05, pitch: 1.28 },
      dramatic: { badge: '!?', label: 'Whoa!!', rate: 1.02, pitch: 1.36 },
      warm: { badge: '♥', label: 'Happy', rate: 1.03, pitch: 1.24 },
      confused: { badge: '?', label: 'Wait huh?', rate: 0.99, pitch: 1.3 },
    },
  },
}

/** Resolves the active static emotion state with zero continuous animation loops. */
export function resolveCompanionState(input: {
  listening: boolean
  busy: boolean
  speaking: boolean
  emotion: CopilotEmotion
  justConfirmed: boolean
}): CompanionState {
  if (input.listening) return 'listening'
  if (input.busy) return 'thinking'
  if (input.speaking || input.justConfirmed) return input.emotion
  return 'standing'
}

const FEMALE_VOICE_HINTS: Record<string, RegExp[]> = {
  en: [/neerja/i, /heera/i, /veena/i, /lekha/i, /raveena/i, /aditi/i, /aria|jenny|sonia|libby|zira/i, /female|natural/i],
  hi: [/swara/i, /kalpana/i, /google.*हिन्दी|hindi/i, /female|natural/i],
  mr: [/aarohi/i, /google.*मराठी|marathi/i, /swara/i, /female|natural/i],
}

export function pickPreferredFemaleVoice<T extends { lang: string; name: string }>(
  voices: readonly T[],
  language: string,
): T | null {
  if (!voices.length) return null
  const prefix = language === 'hi' ? 'hi' : language === 'mr' ? 'mr' : 'en'
  const langMatches = voices.filter((v) => v.lang.toLowerCase().startsWith(prefix))
  const pool = langMatches.length ? langMatches : voices
  const hints = FEMALE_VOICE_HINTS[prefix] || FEMALE_VOICE_HINTS.en
  for (const pattern of hints) {
    const match = pool.find((v) => pattern.test(v.name))
    if (match) return match
  }
  const indianFallback = pool.find((v) => /-in\b/i.test(v.lang))
  return indianFallback || pool[0] || null
}
