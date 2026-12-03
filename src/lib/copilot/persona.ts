export type MeeraPose = 'standing' | 'speaking' | 'listening' | 'thinking' | 'smile'

export const MEERA_POSE_SRC: Record<MeeraPose, string> = {
  standing: '/copilot/meera-standing.webp',
  speaking: '/copilot/meera-speaking.webp',
  listening: '/copilot/meera-listening.webp',
  thinking: '/copilot/meera-thinking.webp',
  smile: '/copilot/meera-smile.webp',
}

export const MEERA_POSE_LABEL: Record<MeeraPose, string> = {
  standing: 'Here with you',
  speaking: 'Speaking',
  listening: 'Listening…',
  thinking: 'Thinking…',
  smile: 'Updated',
}

/** Deterministic static pose selector — swaps strictly on state changes with zero loop load. */
export function resolveMeeraPose(state: {
  listening: boolean
  busy: boolean
  speaking: boolean
  justConfirmed: boolean
}): MeeraPose {
  if (state.listening) return 'listening'
  if (state.busy) return 'thinking'
  if (state.speaking) return 'speaking'
  if (state.justConfirmed) return 'smile'
  return 'standing'
}

const FEMALE_VOICE_HINTS: Record<string, RegExp[]> = {
  en: [/neerja/i, /heera/i, /veena/i, /lekha/i, /raveena/i, /aditi/i, /libby|sonia|aria|jenny|zira/i, /female|natural/i],
  hi: [/swara/i, /kalpana/i, /hemant/i, /google.*हिन्दी|hindi/i, /female|natural/i],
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
