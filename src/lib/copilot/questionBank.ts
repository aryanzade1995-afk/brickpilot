import type { Brief } from '@/lib/model/brief.ts'

export interface GuidedQuestion {
  id: string
  step: number
  sub?: number
  route: string
  fieldKey: string
  prompts: string[]
  confirmations: string[]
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
      'So, your dream home! What should we name it?',
      'Let us start with a name—what would you like to call this project?',
      'Every great home starts with a name. What should we name yours?',
      'First things first—tell me what name we should put on your home plan.',
      'Ready to design your place? Say a project name, or type it in the box.',
      'What should we title your new home design today?',
    ],
    confirmations: [
      'Wow, nice name! Now let us see how big your plot is.',
      'Lovely name! Next up, let us set your plot size.',
      'Great choice! Now tell me about your land dimensions.',
      'Awesome name! Let us move to your site and plot size.',
      'Sounds great! Now let us check how big your plot is.',
    ],
    signature: (b) => b.project.name.trim(),
  },
  {
    id: 'plot-size',
    step: 1,
    sub: 0,
    route: '/workspace',
    fieldKey: 'site.plotSize',
    prompts: [
      'How big is your plot? Say it in Guntha, square feet, or length by width.',
      'What are your plot dimensions? I can convert square feet or metres to Guntha for you.',
      'Tell me the size of your land—for example, 2 Guntha or 30 by 40 feet.',
      'How much space do we have to build on? Pick a Guntha preset or tell me the size.',
      'Let us size the site—how many Guntha or square feet is your plot?',
      'What is your plot area? Feel free to say it in feet, metres, or Guntha.',
    ],
    confirmations: [
      'Got it! Plot size updated.',
      'Nice, your plot dimensions are set.',
      'Perfect, I have updated the plot area.',
      'Plot size locked in!',
      'Great, now we know the land size.',
    ],
    signature: (b) => `${b.site.plotWidth}x${b.site.plotDepth}`,
  },
  {
    id: 'road-direction',
    step: 1,
    sub: 0,
    route: '/workspace',
    fieldKey: 'site.roadEdges',
    prompts: [
      'Which direction is the main road—North, East, South, or West?',
      'Where does the road touch your plot?',
      'Which side do you enter the plot from—North, East, South, or West?',
      'Tell me which edge faces the main street, or tap it on screen.',
      'From which direction does the road approach your house?',
    ],
    confirmations: [
      'Got the road direction!',
      'Road approach updated.',
      'Great, road edge saved.',
      'Noted—main road direction is set.',
      'Perfect, road side is updated.',
    ],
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
    signature: (b) => `${b.site.facing}|${b.site.climate}`,
  },
  {
    id: 'family-household',
    step: 2,
    sub: 0,
    route: '/workspace',
    fieldKey: 'household.members',
    prompts: [
      'Who will live in this home? Tell me how many adults, seniors, or children, and whether you need step-free access.',
      'Let us plan for your family—how many people will live here, and are there any seniors needing a ground-floor room?',
      'Tell me about your household members, overnight guests, or if you need step-free mobility access.',
      'How big is your family? Say something like "2 adults, 1 senior, step-free needed" or tap to add members.',
      'Who are we designing this home for—adults, kids, seniors, or live-in staff?',
    ],
    confirmations: [
      'Household details saved!',
      'Got it—your family setup is updated.',
      'Wonderful, noted who will be living here.',
      'Family members and accessibility updated!',
      'Saved your household profile.',
    ],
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
      'Do you want Vastu balanced, strict, or not required? And how many people work from home?',
      'Tell me your Vastu preference—none, balanced, or strict.',
      'How strict should Vastu compliance be for this home?',
      'Let us set your lifestyle—should we follow balanced Vastu, strict Vastu, or no preference?',
      'Do you have a Vastu or work-from-home preference?',
    ],
    confirmations: [
      'Lifestyle preferences saved!',
      'Got it—Vastu and lifestyle updated.',
      'Noted! Moving on to floors and levels.',
      'Saved your household preferences.',
      'Great, now let us decide how many floors.',
    ],
    signature: (b) => `${b.lifestyle.vastu}|${b.lifestyle.wfhCount}`,
  },
  {
    id: 'levels-storeys',
    step: 3,
    sub: 0,
    route: '/workspace',
    fieldKey: 'levels.storeys',
    prompts: [
      'How many floors would you like to build—1, 2, or 3?',
      'Let us stack the house—are we planning 1 floor, 2 floors, or 3?',
      'How tall should we go? Pick 1, 2, or 3 storeys.',
      'Do you want a single-storey bungalow or a multi-floor villa?',
      'How many levels should your home have?',
    ],
    confirmations: [
      'Got it, storeys updated!',
      'Floor count set!',
      'Nice—now let us plan the rooms.',
      'Levels saved! Moving to rooms.',
      'Great choice on the storeys.',
    ],
    signature: (b) => `${b.levels.storeys}|${b.levels.floorToFloor}`,
  },
  {
    id: 'rooms-count',
    step: 4,
    sub: 0,
    route: '/workspace',
    fieldKey: 'rooms.bedrooms',
    prompts: [
      'How many bedrooms do you need, and how many with attached bathrooms?',
      'Let us plan the bedrooms—say something like 3 bedrooms, 2 with attached bath.',
      'How many sleeping rooms and bathrooms does your family need?',
      'Tell me your bedroom count, Pooja room, or parking preference.',
      'How many bedrooms should we fit in—2, 3, or more?',
    ],
    confirmations: [
      'Rooms updated! Now for the fun part—design style.',
      'Bedroom layout saved!',
      'Got your room requirements!',
      'Great, rooms are set! Let us choose your architectural style.',
      'Noted! Moving to style next.',
    ],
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
      'What look do you want—Modern Box, Contemporary, Coastal, or Courtyard?',
      'Which architectural personality feels most like your home?',
      'Pick a style for the exterior—Modern Box, Contemporary, Coastal, or Courtyard.',
      'How should the outside of your villa look? Choose a style or say its name.',
      'Let us give your home character—which design style catches your eye?',
    ],
    confirmations: [
      'Awesome style choice!',
      'Great look! Moving to entry and review.',
      'Style updated!',
      'Love that architectural style.',
      'Saved your design personality!',
    ],
    signature: (b) => b.style.character,
  },
  {
    id: 'entry-access',
    step: 6,
    sub: 0,
    route: '/workspace',
    fieldKey: 'entry.design',
    prompts: [
      'How should your main entrance look and which side should it face—Auto, North, East, South, or West?',
      'Tell me your preferred entrance design—like Indian carved double-door, wide pivot, or framed portico—and if you want a wheelchair ramp.',
      'Let us set up the main entry! Pick a doorway style, door width, or say "East entry with carved door".',
      'Which side should the front door be on, and what entrance style would you like?',
      'Almost at review—do you have a preference for your main entrance side, door style, or wheelchair ramp?',
    ],
    confirmations: [
      'Entrance details saved! Ready for final review.',
      'Main door and entry setup updated!',
      'Great, your front entrance is configured.',
      'Entry preferences locked in!',
      'Awesome—let us do a quick final review next.',
    ],
    signature: (b) => `${b.entry.primarySide}|${b.entry.design}|${b.entry.mainDoorWidth}|${String(b.entry.ramp ?? '')}`,
  },
  {
    id: 'review-generate',
    step: 7,
    sub: 0,
    route: '/workspace',
    fieldKey: 'review.generate',
    prompts: [
      'Everything in your brief is ready! Say "generate plans" or click Confirm and Continue to create your 2D and 3D concepts.',
      'Your brief looks complete. Ready for me to generate your 2D floor plans and 3D villa directions?',
      'Shall I generate your villa concepts now? Just say "yes, generate" or click Confirm.',
      'We have all the details! Say "generate" to see your 2D plans and 3D concepts.',
      'Final check complete—ready to build your 2D and 3D options?',
    ],
    confirmations: [
      'Generating your 2D plans and 3D villa concepts now!',
      'On it! Opening your Directions.',
      'Creating your architectural concepts now.',
      'Generating your personalized plans!',
      'Here we go—building your 2D and 3D concepts!',
    ],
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
