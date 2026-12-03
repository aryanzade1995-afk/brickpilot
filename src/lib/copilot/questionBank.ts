import type { Brief } from '@/lib/model/brief.ts'

export interface GuidedQuestion {
  id: string
  step: number
  sub?: number
  route: string
  fieldKey: string
  prompts: string[]
  confirmations: string[]
  quickChips?: string[]
  /** Returns a compact fingerprint of the field(s) so manual UI edits auto-advance the guide */
  signature: (brief: Brief) => string
}

export const BRIEF_QUESTIONS: GuidedQuestion[] = [
  {
    id: 'project-name',
    step: 0,
    sub: 0,
    route: '/workspace',
    fieldKey: 'project.name',
    prompts: [
      'Heya!! I am Momo! Let us name your dream home first—something iconic please!',
      'Blueprint unrolled, pencil behind my ear—what cool name goes on our title block?',
      'Every anime hero villa needs an epic title! What should we call yours?',
      'Quick! Name your future home before I write "Momo Castle" on it!',
      'Okay boss, step one—what are we calling this awesome house?',
    ],
    confirmations: [
      'Ooh, iconic name!! Next up—how much land are we playing with?',
      'Love it!! Now tell me how big your plot is!',
      'Pencil locked! Next—let us check those plot dimensions!',
    ],
    quickChips: ['Patil Villa', 'Cloud Nine Villa', 'Next step'],
    signature: (b) => b.project.name.trim(),
  },
  {
    id: 'plot-size',
    step: 1,
    sub: 0,
    route: '/workspace',
    fieldKey: 'site.plotSize',
    prompts: [
      'How big is our plot?! Tell me in Guntha, square feet, or feet by feet—I love fast math!',
      'Tape measure ready! Say something like 2 Guntha or 30 by 40 feet.',
      'How wide and deep is the land? Drop the numbers and watch me sketch!',
    ],
    confirmations: [
      'Boom! Plot size sketched cleanly onto my blueprint!',
      'Got the dimensions! Let us check where the road sits next!',
      'Area locked in—zero math tears today!',
    ],
    quickChips: ['1 Guntha', '2 Guntha', '30 by 40 feet'],
    signature: (b) => `${b.site.plotWidth}x${b.site.plotDepth}`,
  },
  {
    id: 'road-direction',
    step: 1,
    sub: 0,
    route: '/workspace',
    fieldKey: 'site.roadEdges',
    prompts: [
      'Which side does the road touch—North, East, South, or West? So I know where the dramatic front gate goes!',
      'Where do cars and guests pull up—which edge faces the main road?',
      'Tell me the road direction, or tap one right below!',
    ],
    confirmations: [
      'East, North, whatever you pick—road side locked!',
      'Main approach pinned on the map!',
      'Got it! Now I know where the front gate says hello.',
    ],
    quickChips: ['East road', 'North road', 'South road', 'West road'],
    signature: (b) => b.site.roadEdges.join(','),
  },
  {
    id: 'facing-climate',
    step: 1,
    sub: 0,
    route: '/workspace',
    fieldKey: 'site.facingClimate',
    prompts: [
      'Which way should your house face, and what is your climate—like warm humid or hot dry?',
      'Set your main house facing direction and climate context, or tell me both.',
      'Which compass direction should the home face?',
      'Tell me your preferred facing—North, East, South, or West—and your local climate.',
      'Almost done with the site—what facing and climate should we use?',
    ],
    confirmations: [
      'Site setup complete! Let us look at who will live here.',
      'Facing and climate saved! Moving to household.',
      'Great, site details are ready.',
      'Got it! Let us plan for your household next.',
      'Awesome, site preferences saved.',
    ],
    quickChips: ['East facing, warm humid', 'North facing, hot dry'],
    signature: (b) => `${b.site.facing}|${b.site.climate}`,
  },
  {
    id: 'family-household',
    step: 2,
    sub: 0,
    route: '/workspace',
    fieldKey: 'household.members',
    prompts: [
      'Who will live in this home? Adults, seniors, or children—and should we keep ground movement step-free?',
      'Tell me gently who we are designing for—adults, seniors needing ground rooms, or overnight guests.',
      'How many family members will share this home, and do we need step-free access?',
    ],
    confirmations: [
      'Saved—tailoring rooms around your family feels just right.',
      'Noted warmly—household profile is updated.',
      'Thank you, family and mobility needs are saved.',
    ],
    quickChips: ['2 adults, 1 senior, step-free', '2 adults, 2 children'],
    signature: (b) =>
      `${b.household.members.map((m) => m.role).join(',')}|${b.spaces.stepFree}|${b.household.guests}|${b.household.staff}`,
  },
  {
    id: 'lifestyle-vastu',
    step: 2,
    sub: 1,
    route: '/workspace',
    fieldKey: 'lifestyle.vastu',
    prompts: [
      'Would you prefer balanced Vastu, strict Vastu, or no Vastu preference?',
      'How closely should we align the rooms with Vastu?',
      'Tell me your Vastu comfort—none, balanced, or strict.',
    ],
    confirmations: [
      'Understood—Vastu preference updated.',
      'Noted cleanly, moving gently to floors and height.',
      'Lifestyle preference saved.',
    ],
    quickChips: ['Balanced Vastu', 'Strict Vastu', 'No Vastu needed'],
    signature: (b) => `${b.lifestyle.vastu}|${b.lifestyle.wfhCount}`,
  },
  {
    id: 'levels-storeys',
    step: 3,
    sub: 0,
    route: '/workspace',
    fieldKey: 'levels.storeys',
    prompts: [
      'How many storeys feel right for your plot—1, 2, or 3?',
      'Would you like a calm single-floor home or 2 to 3 levels?',
      'Tell me how many floors we should plan.',
    ],
    confirmations: [
      'Saved nicely—floor count updated.',
      'Got it, now let us arrange the rooms.',
      'Lovely choice on the levels.',
    ],
    quickChips: ['1 floor', '2 floors', '3 floors'],
    signature: (b) => `${b.levels.storeys}|${b.levels.floorToFloor}`,
  },
  {
    id: 'rooms-count',
    step: 4,
    sub: 0,
    route: '/workspace',
    fieldKey: 'rooms.bedrooms',
    prompts: [
      'How many bedrooms would feel comfortable, and how many need attached bathrooms?',
      'Tell me your bedroom needs, Pooja corner, or covered parking wishes.',
      'How many sleeping rooms should we place—like 3 bedrooms with 2 attached baths?',
    ],
    confirmations: [
      'Your room requirements are saved. Next is the architectural look.',
      'Room count updated nicely.',
      'Noted—let us pick the exterior character next.',
    ],
    quickChips: ['3 bedrooms, 2 attached, pooja', '2 bedrooms, 2 attached, parking'],
    signature: (b) =>
      `${b.rooms.bedroomsWithBath}-${b.rooms.bedroomsNoBath}-${b.rooms.sharedBaths}-${b.rooms.studies}-${b.rooms.priorities.pooja}-${b.rooms.priorities.coveredParking}`,
  },
  {
    id: 'style-character',
    step: 5,
    sub: 0,
    route: '/workspace',
    fieldKey: 'style.character',
    prompts: [
      'Which exterior personality speaks to you—Modern Box, Contemporary Indian, Courtyard, or Coastal?',
      'What architectural mood would you love from the street?',
      'Pick a style name softly—Modern Box, Courtyard Indian, or Coastal.',
    ],
    confirmations: [
      'Wonderful taste—I love how that style feels.',
      'Architectural character saved.',
      'Lovely choice, let us touch up the front entrance next.',
    ],
    quickChips: ['Modern Box', 'Courtyard Indian', 'Coastal Bungalow'],
    signature: (b) => b.style.character,
  },
  {
    id: 'entry-access',
    step: 6,
    sub: 0,
    route: '/workspace',
    fieldKey: 'entry.design',
    prompts: [
      'How should the front doorway welcome you—Indian carved wood, wide pivot, framed portico, or stone surround?',
      'Tell me your main entrance preference, facing side, or whether to include a ramp.',
      'Almost ready—any preference for the front door style or wheelchair ramp?',
    ],
    confirmations: [
      'Lovely—your front entrance details are in place.',
      'Entrance saved cleanly. Let us do a calm final check next.',
    ],
    quickChips: ['East entry, carved door', 'Auto entry with ramp'],
    signature: (b) => `${b.entry.primarySide}|${b.entry.design}|${b.entry.mainDoorWidth}|${String(b.entry.ramp ?? '')}`,
  },
  {
    id: 'review-generate',
    step: 7,
    sub: 0,
    route: '/workspace',
    fieldKey: 'review.generate',
    prompts: [
      'Everything in your brief feels balanced and ready. Shall I generate your 2D plans and 3D villa options?',
      'Your brief looks complete—say "yes, generate" whenever you would like to see the designs.',
      'We are ready whenever you are—shall we bring your villa directions to life?',
    ],
    confirmations: [
      'Opening Directions and shaping your villa concepts now.',
      'Here we go—building your personalized 2D and 3D options.',
    ],
    quickChips: ['Generate plans'],
    signature: () => 'review',
  },
]

const WORKSPACE_PROMPTS: Record<string, string[]> = {
  '/workspace/directions': [
    'Here are your generated villa concepts. Ask me to summarize them, or say which option to open next.',
    'Compare your 2D and 3D directions here. Tell me which one you prefer or ask me to read the scores.',
    'You are on Directions. Pick a design card or say "open 2D plan".',
  ],
  '/workspace/plan': [
    'This is your 2D floor plan with room dimensions and compliance checks. Ask me about any room, or say "open 3D massing".',
    'Review your 2D plan here. You can ask me to explain the layout or move to 3D massing.',
    'Here is the detailed 2D blueprint. Say "open 3D massing" when you are ready for 3D.',
  ],
  '/workspace/massing': [
    'You are viewing your interactive 3D villa! Say "go to utilities" or "open finishes and solar" whenever ready.',
    'Explore your 3D massing model here. Tell me which workspace tab you want to open next.',
    'This is your 3D house view. Ready to check Utilities or Finishes next?',
  ],
  '/workspace/utilities': [
    'Here are your house utilities—Drainage, Water Supply, Electrical, and Ventilation. Say "open finishes" when done.',
    'Inspect your plumbing and electrical coordination here, or tell me to open Finishes and Solar.',
  ],
  '/workspace/finishes': [
    'Welcome to Finishes, Cost BOQ, and Rooftop Solar! Say "open solar" or ask me about your cost estimate.',
    'Check your material specifications, estimated cost, and PM Surya Ghar solar subsidy here.',
  ],
  '/workspace/interior': [
    'Welcome inside your 3D interior walkthrough! Ask about this room or explore the finishes.',
    'You are in AI Interior. Look around the rooms or say "open report" to export your PDF.',
  ],
  '/workspace/report': [
    'Your final PDF report and Excel BOQ are ready to download here!',
    'You can export your complete master report and bill of quantities from this page.',
  ],
  '/workspace/impact': [
    'Here is your Social Impact summary—water savings, carbon footprint, and solar payback.',
    'Review your home sustainability score and long-term savings here.',
  ],
}

export function pickRandomVariation(variants: string[], lastUsed?: string): string {
  if (!variants.length) return ''
  if (variants.length === 1) return variants[0]
  const pool = lastUsed ? variants.filter((v) => v !== lastUsed) : variants
  const source = pool.length ? pool : variants
  return source[Math.floor(Math.random() * source.length)]
}

export function getQuestionForLocation(pathname: string, step: number, sub: number): GuidedQuestion | null {
  if (pathname === '/workspace') {
    const exact = BRIEF_QUESTIONS.find((q) => q.step === step && (q.sub ?? 0) === sub)
    if (exact) return exact
    return BRIEF_QUESTIONS.find((q) => q.step === step) ?? null
  }
  return null
}

export function getWorkspacePrompt(pathname: string, lastUsed?: string): string {
  const variants = WORKSPACE_PROMPTS[pathname] || [
    'You can ask me to explain this page or tell me where to go next.',
  ]
  return pickRandomVariation(variants, lastUsed)
}

const QUESTION_ACTION_MAP: Record<string, string[]> = {
  'project-name': ['set_project_name'],
  'plot-size': ['set_plot_size'],
  'road-direction': ['set_road_edges'],
  'facing-climate': ['set_facing', 'set_climate'],
  'family-household': ['set_household'],
  'lifestyle-vastu': ['set_vastu'],
  'levels-storeys': ['set_levels'],
  'rooms-count': ['set_rooms'],
  'style-character': ['set_style'],
  'entry-access': ['set_entry'],
}

/** Advances the 1-by-1 Brief question index deterministically from executed Gemini actions. */
export function resolveNextQuestionIndex(
  actions: ReadonlyArray<{ name: string; args?: Record<string, unknown> }>,
  currentIndex: number,
): number {
  const actionNames = new Set(actions.map((a) => a.name))
  let highestAnswered = -1
  for (let i = Math.max(0, currentIndex); i < BRIEF_QUESTIONS.length; i++) {
    const expected = QUESTION_ACTION_MAP[BRIEF_QUESTIONS[i].id]
    if (expected?.some((name) => actionNames.has(name))) {
      highestAnswered = i
    }
  }
  if (highestAnswered >= 0) {
    return Math.min(BRIEF_QUESTIONS.length - 1, highestAnswered + 1)
  }
  if (actions.some((a) => a.name === 'advance_brief_step' && a.args?.direction === 'next')) {
    return Math.min(BRIEF_QUESTIONS.length - 1, currentIndex + 1)
  }
  if (actions.some((a) => a.name === 'advance_brief_step' && a.args?.direction === 'back')) {
    return Math.max(0, currentIndex - 1)
  }
  return currentIndex
}
