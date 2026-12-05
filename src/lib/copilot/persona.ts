import { create } from 'zustand'

export type CopilotEmotion = 'excited' | 'teasing' | 'dramatic' | 'thinking' | 'warm' | 'confused'
export type CompanionState = CopilotEmotion | 'listening' | 'standing'
export type CharacterId = 'momo' | 'riya' | 'kiki' | 'aria' | 'lloyd'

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

export interface AudioPlaybackProfile {
  rate: number
  preservesPitch: boolean
}

export interface CharacterProfile {
  id: CharacterId
  name: string
  title: string
  tagline: string
  gender?: 'female' | 'male'
  accentHex?: string
  audioPlayback: AudioPlaybackProfile
  greeting: string
  fullBodySrc: string
  expressionSprites?: Partial<Record<CompanionState, string>>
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
    accentHex: '#D95D39',
    audioPlayback: { rate: 1.07, preservesPitch: false },
    greeting: 'Heya!! I am Momo! Let us name your dream home first—something iconic please!',
    fullBodySrc: '/copilot/momo-fullbody.webp',
    reactions: {
      standing: { badge: '✎', label: 'Ready', mark: '', poseClass: 'translate-y-0 rotate-0 scale-100', rate: 1.08, pitch: 1.18 },
      listening: { badge: '◉', label: 'Listening', mark: '♪', poseClass: '-translate-y-0.5 -rotate-1 scale-[1.02]', rate: 1.06, pitch: 1.18 },
      thinking: { badge: '···', label: 'Sketching', mark: '···', poseClass: 'rotate-1 scale-100', rate: 1.02, pitch: 1.14 },
      excited: { badge: '✦', label: 'Hyped!', mark: '✦!', poseClass: '-translate-y-1.5 scale-[1.03]', rate: 1.12, pitch: 1.24 },
      teasing: { badge: '♪', label: 'Cheeky', mark: '♪~', poseClass: '-rotate-2 scale-[1.01]', rate: 1.08, pitch: 1.2 },
      dramatic: { badge: '!?', label: 'Whoa!!', mark: '!?', poseClass: '-translate-y-1 rotate-2 scale-[1.04]', rate: 1.06, pitch: 1.24 },
      warm: { badge: '♥', label: 'Happy', mark: '♥', poseClass: '-translate-y-0.5 scale-[1.01]', rate: 1.06, pitch: 1.18 },
      confused: { badge: '?', label: 'Wait?', mark: '?', poseClass: 'rotate-3 scale-95', rate: 1.02, pitch: 1.2 },
    },
  },
  riya: {
    id: 'riya',
    name: 'Rei-senpai',
    title: 'Lead Architect',
    tagline: 'Cool deadpan senior architect',
    accentHex: '#C8323C',
    audioPlayback: { rate: 1.01, preservesPitch: true },
    greeting: 'Rei here. Give me your project name and plot numbers cleanly—I hate wasting setbacks.',
    fullBodySrc: '/copilot/riya-fullbody.webp',
    expressionSprites: {
      teasing: '/copilot/riya-smug.webp',
      excited: '/copilot/riya-smug.webp',
      warm: '/copilot/riya-smug.webp',
    },
    reactions: {
      standing: { badge: '📐', label: 'On duty', mark: '', poseClass: 'translate-y-0 rotate-0 scale-100', rate: 0.99, pitch: 0.92 },
      listening: { badge: '◉', label: 'All ears', mark: '◉', poseClass: '-rotate-1 scale-[1.01]', rate: 0.99, pitch: 0.92 },
      thinking: { badge: '···', label: 'Auditing', mark: '···', poseClass: 'rotate-1 scale-100', rate: 0.96, pitch: 0.9 },
      excited: { badge: '✦', label: 'Solid call', mark: '✓!', poseClass: '-translate-y-1 scale-[1.02]', rate: 1.02, pitch: 0.96 },
      teasing: { badge: '¬_¬', label: 'Deadpan', mark: '¬_¬', poseClass: '-rotate-1 scale-100', rate: 0.97, pitch: 0.88 },
      dramatic: { badge: '!', label: 'Seriously?', mark: '💢', poseClass: '-translate-y-0.5 rotate-1 scale-[1.03]', rate: 1.0, pitch: 0.95 },
      warm: { badge: '☕', label: 'Approved', mark: '☕', poseClass: '-translate-y-0.5 scale-[1.01]', rate: 0.98, pitch: 0.93 },
      confused: { badge: '?', label: 'Clarify', mark: '?!', poseClass: 'rotate-2 scale-95', rate: 0.97, pitch: 0.92 },
    },
  },
  kiki: {
    id: 'kiki',
    name: 'Nemu',
    title: 'Sleepy Intern',
    tagline: 'Shy lazy slacker intern',
    accentHex: '#4E7A65',
    audioPlayback: { rate: 0.9, preservesPitch: true },
    greeting: 'U-um… hi, I am Nemu. Tell me what to name your home so I can wrap up before my coffee gets cold…?',
    fullBodySrc: '/copilot/kiki-fullbody.webp',
    reactions: {
      standing: { badge: '☕', label: 'Sleepy', mark: '', poseClass: 'translate-y-0 rotate-0 scale-100', rate: 0.86, pitch: 1.08 },
      listening: { badge: '◉', label: 'Listening…', mark: '!', poseClass: '-rotate-1 scale-100', rate: 0.88, pitch: 1.1 },
      thinking: { badge: '💤', label: 'Dozing…', mark: '💤', poseClass: 'rotate-2 scale-95', rate: 0.82, pitch: 1.04 },
      excited: { badge: '✨', label: 'P-perked!', mark: '✨!', poseClass: '-translate-y-1 scale-[1.02]', rate: 0.92, pitch: 1.15 },
      teasing: { badge: '😳', label: 'Bashful', mark: '//', poseClass: '-rotate-2 scale-100', rate: 0.87, pitch: 1.12 },
      dramatic: { badge: '💦', label: 'Eek?!', mark: '💦', poseClass: '-translate-y-0.5 rotate-2 scale-[0.98]', rate: 0.94, pitch: 1.16 },
      warm: { badge: '☕', label: 'Cozy', mark: '♥', poseClass: '-translate-y-0.5 scale-100', rate: 0.85, pitch: 1.09 },
      confused: { badge: '?', label: 'U-um…?', mark: '?!', poseClass: 'rotate-3 scale-95', rate: 0.84, pitch: 1.1 },
    },
  },
  aria: {
    id: 'aria',
    name: 'Vivienne',
    title: 'Studio CEO',
    tagline: 'Alluring luxury studio CEO',
    accentHex: '#8B1E3F',
    audioPlayback: { rate: 0.92, preservesPitch: false },
    greeting: 'Hello, darling. I am Vivienne—name your dream estate and let us make every line unforgettable.',
    fullBodySrc: '/copilot/aria-fullbody.webp',
    reactions: {
      standing: { badge: '🖋️', label: 'Poised', mark: '', poseClass: 'translate-y-0 rotate-0 scale-100', rate: 0.9, pitch: 0.84 },
      listening: { badge: '◉', label: 'All yours', mark: '✦', poseClass: '-translate-y-0.5 scale-[1.01]', rate: 0.9, pitch: 0.84 },
      thinking: { badge: '···', label: 'Curating', mark: '···', poseClass: 'rotate-1 scale-100', rate: 0.88, pitch: 0.82 },
      excited: { badge: '✦', label: 'Exquisite', mark: '✦', poseClass: '-translate-y-1 scale-[1.02]', rate: 0.94, pitch: 0.88 },
      teasing: { badge: '♡', label: 'Charmed', mark: '♡~', poseClass: '-rotate-1 scale-[1.01]', rate: 0.89, pitch: 0.8 },
      dramatic: { badge: '!', label: 'Bold choice', mark: '!', poseClass: '-translate-y-1 rotate-1 scale-[1.03]', rate: 0.92, pitch: 0.88 },
      warm: { badge: '♥', label: 'Devoted', mark: '♥', poseClass: '-translate-y-0.5 scale-[1.01]', rate: 0.9, pitch: 0.83 },
      confused: { badge: '?', label: 'Indulge me?', mark: '?', poseClass: 'rotate-2 scale-[0.98]', rate: 0.88, pitch: 0.85 },
    },
  },
  lloyd: {
    id: 'lloyd',
    name: 'Lloyd Frontera',
    title: 'Estate Schemer',
    tagline: 'Greedy civil engineer noble',
    gender: 'male',
    accentHex: '#B47B2B',
    audioPlayback: { rate: 1.06, preservesPitch: true },
    greeting: 'Heh… Lloyd Frontera, civil engineer! Name this estate—something worth at least a small fortune please!',
    fullBodySrc: '/copilot/lloyd-fullbody.webp',
    expressionSprites: {
      thinking: '/copilot/lloyd-scheming.webp',
      listening: '/copilot/lloyd-scheming.webp',
      confused: '/copilot/lloyd-scheming.webp',
    },
    reactions: {
      standing: { badge: '⛏️', label: 'Calculating', mark: '', poseClass: 'translate-y-0 rotate-0 scale-100', rate: 1.06, pitch: 0.82 },
      listening: { badge: '◉', label: 'Hearing pitch', mark: '🪙', poseClass: '-rotate-1 scale-[1.02]', rate: 1.06, pitch: 0.82 },
      thinking: { badge: '···', label: 'Scheming…', mark: '💰', poseClass: 'rotate-1 scale-100', rate: 1.02, pitch: 0.78 },
      excited: { badge: '😈', label: 'Profit!!', mark: '✨💰', poseClass: '-translate-y-1.5 scale-[1.04]', rate: 1.12, pitch: 0.9 },
      teasing: { badge: '😏', label: 'Devious', mark: 'heh~', poseClass: '-rotate-2 scale-[1.02]', rate: 1.08, pitch: 0.85 },
      dramatic: { badge: '‼', label: 'Jackpot!!', mark: '‼💰', poseClass: '-translate-y-1 rotate-2 scale-[1.05]', rate: 1.1, pitch: 0.94 },
      warm: { badge: '🪙', label: 'Approved', mark: '✦', poseClass: '-translate-y-0.5 scale-[1.01]', rate: 1.04, pitch: 0.82 },
      confused: { badge: '?', label: 'Excuse me?!', mark: '💢?', poseClass: 'rotate-3 scale-95', rate: 1.04, pitch: 0.88 },
    },
  },
}

/** Ordered roster including sprite readiness across all studio companions. */
export const CHARACTER_ROSTER: PlannedCharacterSlot[] = [
  { id: 'momo', name: 'Momo', title: 'Blueprint Buddy', tagline: 'Bouncy playful studio intern', available: true },
  { id: 'riya', name: 'Rei-senpai', title: 'Lead Architect', tagline: 'Cool deadpan senior architect', available: true },
  { id: 'kiki', name: 'Nemu', title: 'Sleepy Intern', tagline: 'Shy lazy slacker intern', available: true },
  { id: 'aria', name: 'Vivienne', title: 'Studio CEO', tagline: 'Alluring luxury studio CEO', available: true },
  { id: 'lloyd', name: 'Lloyd Frontera', title: 'Estate Schemer', tagline: 'Greedy civil engineer noble', available: true },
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

const MALE_VOICE_HINTS: Record<string, RegExp[]> = {
  en: [/prabhat/i, /rishi/i, /guy|andrew|christopher|davis|ryan|george|david|daniel/i, /male|natural/i],
  hi: [/madhur/i, /hemant/i, /male|natural/i],
  mr: [/manohar/i, /madhur/i, /male|natural/i],
}

const CHARACTER_VOICE_HINTS: Record<string, RegExp[]> = {
  momo: [/neerja/i, /aria/i, /jenny/i, /google us english/i],
  riya: [/sonia/i, /libby/i, /hazel/i, /heera/i],
  kiki: [/google uk english female/i, /veena/i, /raveena/i, /zira/i],
  aria: [/susan/i, /natasha/i, /aditi/i, /lekha/i],
  lloyd: [/prabhat/i, /google uk english male/i, /guy|andrew|ryan|mark|david/i],
}

export function pickPreferredVoice<T extends { lang: string; name: string }>(
  voices: readonly T[],
  language: string,
  gender: 'female' | 'male' = 'female',
  characterId?: string,
): T | null {
  if (!voices.length) return null
  const prefix = language === 'hi' ? 'hi' : language === 'mr' ? 'mr' : 'en'
  const langMatches = voices.filter((v) => v.lang.toLowerCase().startsWith(prefix))
  const pool = langMatches.length ? langMatches : voices
  if (prefix === 'en' && characterId && CHARACTER_VOICE_HINTS[characterId]) {
    for (const pattern of CHARACTER_VOICE_HINTS[characterId]) {
      const charMatch = pool.find((v) => pattern.test(v.name))
      if (charMatch) return charMatch
    }
  }
  const table = gender === 'male' ? MALE_VOICE_HINTS : FEMALE_VOICE_HINTS
  const hints = table[prefix] || table.en
  const ranked: T[] = []
  for (const pattern of hints) {
    for (const v of pool) {
      if (pattern.test(v.name) && !ranked.includes(v)) ranked.push(v)
    }
  }
  const charSlots: Record<string, number> = { momo: 0, riya: 1, kiki: 2, aria: 3, lloyd: 4 }
  const slotIdx = characterId && characterId in charSlots ? charSlots[characterId] : 0
  if (ranked.length) return ranked[slotIdx % ranked.length] || ranked[0]
  const indianFallback = pool.filter((v) => /-in\b/i.test(v.lang))
  if (indianFallback.length) return indianFallback[slotIdx % indianFallback.length] || indianFallback[0]
  return pool[slotIdx % pool.length] || pool[0] || null
}

export function pickPreferredFemaleVoice<T extends { lang: string; name: string }>(
  voices: readonly T[],
  language: string,
): T | null {
  return pickPreferredVoice(voices, language, 'female')
}
