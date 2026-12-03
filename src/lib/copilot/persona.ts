import { create } from 'zustand'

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
  tagline: string
  greeting: string
  fullBodySrc: string
  reactions: Record<CompanionState, ReactionMeta>
}

export interface PlannedCharacterSlot {
  id: string
  name: string
  title: string
  tagline: string
  available: boolean
}

export const CHARACTERS: Record<CharacterId, CharacterProfile> = {
  momo: {
    id: 'momo',
    name: 'Momo',
    title: 'Blueprint Buddy',
    tagline: 'Playful 18yo anime intern',
    greeting: 'Heya!! I am Momo! Let us name your dream home first—something iconic please!',
    fullBodySrc: '/copilot/momo-fullbody.webp',
    reactions: {
      standing: { badge: '✎', label: 'Ready', rate: 1.0, pitch: 1.06 },
      listening: { badge: '◉', label: 'Listening', rate: 1.0, pitch: 1.06 },
      thinking: { badge: '···', label: 'Thinking', rate: 0.98, pitch: 1.03 },
      excited: { badge: '✦', label: 'Hyped', rate: 1.03, pitch: 1.1 },
      teasing: { badge: '♪', label: 'Playful', rate: 1.01, pitch: 1.08 },
      dramatic: { badge: '!?', label: 'Whoa', rate: 0.99, pitch: 1.12 },
      warm: { badge: '♥', label: 'Happy', rate: 1.0, pitch: 1.05 },
      confused: { badge: '?', label: 'Wait?', rate: 0.98, pitch: 1.08 },
    },
  },
}

/** Ordered roster including upcoming characters so UI switcher scales cleanly when added. */
export const CHARACTER_ROSTER: PlannedCharacterSlot[] = [
  { id: 'momo', name: 'Momo', title: 'Blueprint Buddy', tagline: 'Upbeat anime studio intern', available: true },
  { id: 'riya', name: 'Riya-senpai', title: 'Lead Architect', tagline: 'Dry deadpan senior (coming soon)', available: false },
  { id: 'kiki', name: 'Kiki', title: 'Space Tinkerer', tagline: 'Fast comedic helper (coming soon)', available: false },
  { id: 'aria', name: 'Aria', title: 'Studio Mentor', tagline: 'Warm calm guide (coming soon)', available: false },
]

export interface CopilotUiState {
  open: boolean
  characterId: CharacterId
  setOpen: (open: boolean) => void
  setCharacterId: (id: string) => void
}

export const useCopilotUi = create<CopilotUiState>((set) => ({
  open: false,
  characterId: 'momo',
  setOpen: (open) => set({ open }),
  setCharacterId: (id) => {
    if (id in CHARACTERS) set({ characterId: id as CharacterId })
  },
}))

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
