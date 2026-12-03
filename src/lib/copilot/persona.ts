import { create } from 'zustand'

export type CopilotEmotion = 'excited' | 'teasing' | 'dramatic' | 'thinking' | 'warm' | 'confused'
export type CompanionState = CopilotEmotion | 'listening' | 'standing'
export type CharacterId = 'momo' | 'riya' | 'kiki' | 'aria'

export interface ReactionMeta {
  badge: string
  label: string
  /** Short comic mark rendered next to the character portrait on active expressions */
  mark: string
  /** Subtle GPU transform when expressing (returns cleanly to rest on standing) */
  poseClass: string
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
  id: CharacterId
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
      standing: { badge: '✎', label: 'Ready', mark: '', poseClass: 'translate-y-0 rotate-0 scale-100', rate: 1.0, pitch: 1.06 },
      listening: { badge: '◉', label: 'Listening', mark: '♪', poseClass: '-translate-y-0.5 -rotate-1 scale-[1.02]', rate: 1.0, pitch: 1.06 },
      thinking: { badge: '···', label: 'Sketching', mark: '···', poseClass: 'rotate-1 scale-100', rate: 0.98, pitch: 1.03 },
      excited: { badge: '✦', label: 'Hyped!', mark: '✦!', poseClass: '-translate-y-1.5 scale-[1.03]', rate: 1.03, pitch: 1.1 },
      teasing: { badge: '♪', label: 'Cheeky', mark: '♪~', poseClass: '-rotate-2 scale-[1.01]', rate: 1.01, pitch: 1.08 },
      dramatic: { badge: '!?', label: 'Whoa!!', mark: '!?', poseClass: '-translate-y-1 rotate-2 scale-[1.04]', rate: 0.99, pitch: 1.12 },
      warm: { badge: '♥', label: 'Happy', mark: '♥', poseClass: '-translate-y-0.5 scale-[1.01]', rate: 1.0, pitch: 1.05 },
      confused: { badge: '?', label: 'Wait?', mark: '?', poseClass: 'rotate-3 scale-95', rate: 0.98, pitch: 1.08 },
    },
  },
  riya: {
    id: 'riya',
    name: 'Riya-senpai',
    title: 'Lead Architect',
    tagline: 'Dry witty senior architect',
    greeting: 'Riya here. Give me your project name and plot numbers cleanly—I hate wasting setbacks.',
    fullBodySrc: '/copilot/riya-fullbody.webp',
    reactions: {
      standing: { badge: '📐', label: 'On duty', mark: '', poseClass: 'translate-y-0 rotate-0 scale-100', rate: 0.97, pitch: 0.96 },
      listening: { badge: '◉', label: 'All ears', mark: '◉', poseClass: '-rotate-1 scale-[1.01]', rate: 0.97, pitch: 0.96 },
      thinking: { badge: '···', label: 'Auditing', mark: '···', poseClass: 'rotate-1 scale-100', rate: 0.95, pitch: 0.95 },
      excited: { badge: '✦', label: 'Solid call', mark: '✓!', poseClass: '-translate-y-1 scale-[1.02]', rate: 1.0, pitch: 1.0 },
      teasing: { badge: '¬_¬', label: 'Deadpan', mark: '¬_¬', poseClass: '-rotate-1 scale-100', rate: 0.96, pitch: 0.94 },
      dramatic: { badge: '!', label: 'Seriously?', mark: '💢', poseClass: '-translate-y-0.5 rotate-1 scale-[1.03]', rate: 0.98, pitch: 0.99 },
      warm: { badge: '☕', label: 'Approved', mark: '☕', poseClass: '-translate-y-0.5 scale-[1.01]', rate: 0.97, pitch: 0.98 },
      confused: { badge: '?', label: 'Clarify', mark: '?!', poseClass: 'rotate-2 scale-95', rate: 0.96, pitch: 0.97 },
    },
  },
  kiki: {
    id: 'kiki',
    name: 'Kiki',
    title: 'Space Tinkerer',
    tagline: 'Bouncy comedic 17yo helper',
    greeting: 'Kiki online!! Drop a tricky plot and watch me squeeze an extra courtyard out of it!',
    fullBodySrc: '/copilot/kiki-fullbody.webp',
    reactions: {
      standing: { badge: '⚡', label: 'Charged', mark: '', poseClass: 'translate-y-0 rotate-0 scale-100', rate: 1.05, pitch: 1.12 },
      listening: { badge: '◉', label: 'Tuning in', mark: '⚡', poseClass: '-translate-y-1 -rotate-2 scale-[1.02]', rate: 1.04, pitch: 1.1 },
      thinking: { badge: '···', label: 'Tiling', mark: '?!', poseClass: 'rotate-2 scale-100', rate: 1.02, pitch: 1.08 },
      excited: { badge: '★', label: 'Genius!!', mark: '★!', poseClass: '-translate-y-2 scale-[1.04]', rate: 1.08, pitch: 1.16 },
      teasing: { badge: '😜', label: 'Smug', mark: '✨', poseClass: '-rotate-3 scale-[1.02]', rate: 1.05, pitch: 1.14 },
      dramatic: { badge: '‼', label: 'Plot twist!', mark: '‼', poseClass: '-translate-y-1.5 rotate-3 scale-[1.05]', rate: 1.06, pitch: 1.18 },
      warm: { badge: '☀', label: 'Breezy', mark: '☀', poseClass: '-translate-y-1 scale-[1.02]', rate: 1.04, pitch: 1.12 },
      confused: { badge: '¿?', label: 'Huh?!', mark: '¿?', poseClass: 'rotate-3 scale-95', rate: 1.02, pitch: 1.14 },
    },
  },
  aria: {
    id: 'aria',
    name: 'Aria',
    title: 'Studio Mentor',
    tagline: 'Calm warm daylight guide',
    greeting: 'Hello! I am Aria. Let us shape a calm, sun-lit home your family loves waking up in.',
    fullBodySrc: '/copilot/aria-fullbody.webp',
    reactions: {
      standing: { badge: '🌿', label: 'Calm', mark: '', poseClass: 'translate-y-0 rotate-0 scale-100', rate: 0.96, pitch: 1.02 },
      listening: { badge: '◉', label: 'Listening', mark: '✿', poseClass: '-translate-y-0.5 scale-[1.01]', rate: 0.96, pitch: 1.02 },
      thinking: { badge: '···', label: 'Picturing', mark: '···', poseClass: 'rotate-1 scale-100', rate: 0.94, pitch: 1.0 },
      excited: { badge: '✧', label: 'Lovely', mark: '✧', poseClass: '-translate-y-1 scale-[1.02]', rate: 0.99, pitch: 1.05 },
      teasing: { badge: '✿', label: 'Fond', mark: '♪', poseClass: '-rotate-1 scale-[1.01]', rate: 0.97, pitch: 1.04 },
      dramatic: { badge: '!', label: 'Oh my!', mark: '!', poseClass: '-translate-y-1 rotate-1 scale-[1.02]', rate: 0.98, pitch: 1.07 },
      warm: { badge: '♥', label: 'Peaceful', mark: '♥', poseClass: '-translate-y-0.5 scale-[1.01]', rate: 0.96, pitch: 1.03 },
      confused: { badge: '?', label: 'Tell me', mark: '?', poseClass: 'rotate-2 scale-95', rate: 0.95, pitch: 1.03 },
    },
  },
}

/** Ordered roster including sprite readiness so UI switcher shows only backed characters cleanly. */
export const CHARACTER_ROSTER: PlannedCharacterSlot[] = [
  { id: 'momo', name: 'Momo', title: 'Blueprint Buddy', tagline: 'Upbeat anime studio intern', available: true },
  { id: 'riya', name: 'Riya-senpai', title: 'Lead Architect', tagline: 'Dry witty senior architect', available: true },
  { id: 'kiki', name: 'Kiki', title: 'Space Tinkerer', tagline: 'Fast comedic helper (pending sprite)', available: false },
  { id: 'aria', name: 'Aria', title: 'Studio Mentor', tagline: 'Warm calm guide (pending sprite)', available: false },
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
