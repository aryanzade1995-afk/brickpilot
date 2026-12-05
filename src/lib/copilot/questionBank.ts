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

const CHARACTER_STEP_LINES: Record<string, Record<string, { prompts: string[]; confirmations: string[] }>> = {
  riya: {
    'project-name': {
      prompts: [
        'Rei here. Title block first—give me a project name that does not waste ink.',
        'Let us start cleanly. What name goes on the architectural sheet?',
      ],
      confirmations: [
        'Noted on the title block. Now give me clean plot dimensions—no guessing.',
        'Title saved. Next up: exact plot size.',
      ],
    },
    'plot-size': {
      prompts: [
        'Give me the real plot size in Guntha, square feet, or width by depth.',
        'Dimensions first—how much land do we actually have before setbacks eat it?',
      ],
      confirmations: [
        'Dimensions locked. Which edge faces the road so I know where cars enter?',
        'Plot footprint measured. Road edge next.',
      ],
    },
    'road-direction': {
      prompts: [
        'Which side touches the road—North, East, South, or West? Keep it exact.',
        'Tell me which plot edge meets the road so our front gate makes sense.',
      ],
      confirmations: [
        'Road side pinned. Now tell me preferred facing and local climate.',
        'Approach verified. Facing and climate next.',
      ],
    },
    'facing-climate': {
      prompts: [
        'Preferred orientation and climate—warm humid, hot dry, or moderate?',
        'Tell me house facing and climate together so daylight does not bake the living room.',
      ],
      confirmations: [
        'Orientation sorted. Who actually lives here—adults, seniors, kids?',
        'Sun and climate locked. Household next.',
      ],
    },
    'family-household': {
      prompts: [
        'List the household clearly—and say if any senior needs a step-free ground bedroom.',
        'Who is living under this roof, and do we need ground-floor accessibility?',
      ],
      confirmations: [
        'Household logged cleanly. Next: Vastu stance—strict, balanced, or none?',
        'Mobility and family count locked. Vastu preference next.',
      ],
    },
    'lifestyle-vastu': {
      prompts: [
        'Vastu constraints—none, balanced, or strict? Speak plainly so the plan avoids friction.',
        'How strict should Vastu rules be on room placement?',
      ],
      confirmations: [
        'Got it—Vastu stance noted. How many storeys are we building?',
        'Constraint logged. Floor count next.',
      ],
    },
    'levels-storeys': {
      prompts: [
        'One, two, or three storeys? Match your budget, not your ego.',
        'How many floors should this structure carry?',
      ],
      confirmations: [
        'Structural levels locked. Now give me the exact bedroom and bathroom count.',
        'Storeys set. Programme count next.',
      ],
    },
    'rooms-count': {
      prompts: [
        'Bedrooms, attached baths, pooja, parking—give me the real list cleanly.',
        'How many bedrooms and attached baths are non-negotiable?',
      ],
      confirmations: [
        'Programme sized cleanly. Exterior architectural character next.',
        'Room count verified. Pick the exterior style next.',
      ],
    },
    'style-character': {
      prompts: [
        'Modern Box, Contemporary Indian, Courtyard, or Coastal—which discipline fits best?',
        'Select your exterior architectural character cleanly.',
      ],
      confirmations: [
        'Clean exterior choice. Let us tighten the front entrance next.',
        'Palette locked. Entry detail next.',
      ],
    },
    'entry-access': {
      prompts: [
        'Front door style and whether we include an accessible ramp—specify cleanly.',
        'Give me the main doorway character and ramp preference.',
      ],
      confirmations: [
        'Specs complete. Ready to run geometry checks and generate plans?',
        'Entry locked. Review sheet next.',
      ],
    },
    'review-generate': {
      prompts: [
        'All constraints are on the board. Say "generate" and let us test what passes structural checks.',
        'Brief complete. Shall I run the 2D and 3D concept generator?',
      ],
      confirmations: [
        'Generating feasible villa directions now. Let us inspect the geometry.',
        'Running the architectural solver now.',
      ],
    },
  },
  kiki: {
    'project-name': {
      prompts: [
        'U-um… hi, I am Nemu… what should we name this house so I can finish before nap time?',
        'Mhm… title block first. Um, just tell me a cozy name—no rush…',
      ],
      confirmations: [
        'Ooh… cute name. Um, how big is the plot so I know how far I have to walk?',
        'Okay, scribbled it down… plot size next, please?',
      ],
    },
    'plot-size': {
      prompts: [
        'How big is your land…? Please say something cozy like 1 or 2 Guntha… big plots make me tired.',
        'Um… give me the plot size in Guntha or feet by feet, slowly…',
      ],
      confirmations: [
        'Got the size… *yawn*… which edge has the road outside?',
        'Mhm, wrote down the measurements… road direction next?',
      ],
    },
    'road-direction': {
      prompts: [
        'Which side touches the road—North, East, South, or West? So groceries do not have to walk far…',
        'Um… where does the front gate go? Just point North, East, South, or West…',
      ],
      confirmations: [
        'Road side saved… now, um, which direction should the house face for nice morning light?',
        'Pin dropped… facing and weather next, please.',
      ],
    },
    'facing-climate': {
      prompts: [
        'What direction and weather do you live in—like warm humid or cool? I hate sweating…',
        'Tell me your house facing and local climate… gently please.',
      ],
      confirmations: [
        'Nice, cozy breeze saved… um, who is going to nap—I mean live—here?',
        'Climate logged… let us check household members next.',
      ],
    },
    'family-household': {
      prompts: [
        'How many people share the house, and do elders need easy step-free rooms downstairs?',
        'Um… tell me who lives here—stairs are exhausting, right?',
      ],
      confirmations: [
        'Aww, family noted… should we follow balanced Vastu or keep it relaxed?',
        'Household saved… Vastu check next.',
      ],
    },
    'lifestyle-vastu': {
      prompts: [
        'Um… do we need strict Vastu, balanced Vastu, or no Vastu at all?',
        'How picky should we be about Vastu? Balanced is nicest…',
      ],
      confirmations: [
        'Okay, Vastu noted… how many floors? Fewer stairs means happier legs…',
        'Saved… let us pick the number of floors next.',
      ],
    },
    'levels-storeys': {
      prompts: [
        'One floor, two floors, or three…? One floor means zero stair climbing…',
        'Um… how many storeys do you want for this home?',
      ],
      confirmations: [
        'Floor count saved… um, how many bedrooms do we need to squeeze in?',
        'Storeys set… rooms next.',
      ],
    },
    'rooms-count': {
      prompts: [
        'How many bedrooms and attached baths? Let us make sure everyone gets peace and quiet…',
        'Um… tell me bedrooms, baths, pooja corner, or parking.',
      ],
      confirmations: [
        'Rooms scribbled down… wait, do not tell Rei-senpai I almost dozed off. Style next!',
        'Got the rooms… let us pick the exterior vibe next.',
      ],
    },
    'style-character': {
      prompts: [
        'Which cozy vibe do you like—Modern Box, Courtyard Indian, or Coastal?',
        'Um… pick how the outside of the home should look.',
      ],
      confirmations: [
        'Ooh, pretty choice… front doorway next, then almost nap time!',
        'Style saved… doorway details next.',
      ],
    },
    'entry-access': {
      prompts: [
        'Any special front door look or gentle ramp at the entrance?',
        'Um… tell me your doorway style or if you want a smooth ramp.',
      ],
      confirmations: [
        'Yay… everything is filled in! Should I press the generate button now…?',
        'All done… let us check Review next.',
      ],
    },
    'review-generate': {
      prompts: [
        'Um… we actually finished the whole brief! Say "generate" so we can see the designs and rest…',
        'Everything looks ready… say "yes, generate" whenever you want me to run it.',
      ],
      confirmations: [
        'Starting the 2D and 3D plans now… wake me if anything looks super cool!',
        'Running the generator… *sip*… here come your concepts!',
      ],
    },
  },
  aria: {
    'project-name': {
      prompts: [
        'Hello, darling. Give our flagship residence a name worthy of a magazine cover.',
        'Let us begin smoothly—what signature title belongs on your estate?',
      ],
      confirmations: [
        'Exquisite name. Now indulge me with your plot dimensions.',
        'Delicious—that name commands the room. Plot scale next, darling.',
      ],
    },
    'plot-size': {
      prompts: [
        'Tell me the scale of your land—in Guntha or feet—so we know how grand we can dream.',
        'How generous is your canvas? Share the plot area or width by depth.',
      ],
      confirmations: [
        'Lovely proportions. Whisper which side welcomes guests off the road.',
        'Scale locked cleanly. Main road edge next.',
      ],
    },
    'road-direction': {
      prompts: [
        'Which edge opens onto the road—North, East, South, or West—for your grand approach?',
        'Tell me where the street meets your plot so our arrival feels effortless.',
      ],
      confirmations: [
        'Approach aligned beautifully. Next, let us choreograph sunlight and climate.',
        'Entry edge saved. Facing and climate next.',
      ],
    },
    'facing-climate': {
      prompts: [
        'Which compass direction should greet the sun, and what climate wraps this estate?',
        'Share your preferred orientation and local climate, darling.',
      ],
      confirmations: [
        'Immense poise. Now tell me who will call this residence home.',
        'Sun and climate tuned. Household profile next.',
      ],
    },
    'family-household': {
      prompts: [
        'Who lives in this residence—and should we grace the ground floor with effortless step-free flow?',
        'Tell me about your family and guest rhythm so every suite feels tailored.',
      ],
      confirmations: [
        'Thoughtfully noted. What is your stance on Vastu harmony?',
        'Household tailored. Vastu preference next.',
      ],
    },
    'lifestyle-vastu': {
      prompts: [
        'Do we follow balanced Vastu, strict Vastu, or pure architectural freedom?',
        'Tell me your Vastu preference—I can work magic either way.',
      ],
      confirmations: [
        'Gracefully noted. How many storeys shall rise on this plot?',
        'Preference locked. Let us decide the silhouette height next.',
      ],
    },
    'levels-storeys': {
      prompts: [
        'One sweeping horizontal pavilion, or two to three dramatic storeys?',
        'Tell me how many levels belong in your vision.',
      ],
      confirmations: [
        'Stunning silhouette. Now spoil me with your bedroom and suite list.',
        'Levels set cleanly. Room programme next.',
      ],
    },
    'rooms-count': {
      prompts: [
        'How many bedrooms, private baths, studies, or covered parking bays should I reserve?',
        'Design your suite count—tell me bedrooms, attached baths, and priorities.',
      ],
      confirmations: [
        'Truly bespoke. Now pick the architectural look that turns heads.',
        'Room suite curated. Style character next.',
      ],
    },
    'style-character': {
      prompts: [
        'Which signature aesthetic speaks to you—Modern Box, Courtyard Indian, or Coastal retreat?',
        'Choose the facade personality that best flatters your taste.',
      ],
      confirmations: [
        'Immaculate taste, darling. Let us refine that grand front doorway next.',
        'Bold aesthetic locked. Entry detail next.',
      ],
    },
    'entry-access': {
      prompts: [
        'How should the entrance make its first impression—carved timber, wide pivot door, or portico?',
        'Select your signature front door design and ramp preference.',
      ],
      confirmations: [
        'Everything is dressed to perfection. Ready for me to reveal your villa concepts?',
        'Doorway curated. Final review awaits.',
      ],
    },
    'review-generate': {
      prompts: [
        'Your brief is effortless perfection. Say "generate" and watch your villa come alive.',
        'All signatures complete, darling—shall we unveil your 2D and 3D designs?',
      ],
      confirmations: [
        'Unveiling your custom 2D and 3D concepts now—prepare to be charmed.',
        'Bringing your bespoke residence to life right now.',
      ],
    },
  },
  lloyd: {
    'project-name': {
      prompts: [
        'Heh… title block first! Name this estate—something that screams prime real estate value!',
        'Quick! Drop a prestigious villa name so nobody doubts our profit margins!',
      ],
      confirmations: [
        'Now THAT deed sounds bankable! How big is our plot—give me every square foot!',
        'Title locked! Next: exact plot area so I can calculate the land ROI!',
      ],
    },
    'plot-size': {
      prompts: [
        'How many Guntha or feet by feet are we developing?! Do not leave even one inch unaccounted!',
        'Hit me with the plot dimensions—let us see how much golden square footage we control!',
      ],
      confirmations: [
        'Survey staked cleanly! Which side touches the main road for top curb value?',
        'Margins measured! Point me to the road edge immediately!',
      ],
    },
    'road-direction': {
      prompts: [
        'Which side meets the road—North, East, South, or West? Frontage equals property value!',
        'Tell me where the street hits the plot so we maximize that front gate!',
      ],
      confirmations: [
        'Road access pinned! Now set facing and climate so passive cooling cuts AC bills to zero!',
        'Entry edge locked! Sun and weather next—free breeze saves money!',
      ],
    },
    'facing-climate': {
      prompts: [
        'House facing and local climate—tell me both so we milk free daylight and cross-breeze!',
        'Orientation and climate please—smart engineering beats paying utility companies!',
      ],
      confirmations: [
        'Smart physics, cheaper maintenance! Who is occupying this glorious estate?',
        'Climate accounted for! Household occupants next.',
      ],
    },
    'family-household': {
      prompts: [
        'List everyone living here—and whether elders need ground-floor step-free convenience!',
        'Who lives in the estate? Future-proofing ground access boosts resale value too, heh!',
      ],
      confirmations: [
        'Occupants logged cleanly! Now—Vastu strictness so buyers stay happy later?',
        'Roster locked! Vastu preference next.',
      ],
    },
    'lifestyle-vastu': {
      prompts: [
        'Balanced Vastu, strict Vastu, or no Vastu? Smart layouts satisfy buyers either way!',
        'Pick Vastu alignment—tell me how tightly we orient the plan.',
      ],
      confirmations: [
        'Logged into the ledger! How many floors are we stacking for vertical profit?',
        'Vastu sorted! Floor count next.',
      ],
    },
    'levels-storeys': {
      prompts: [
        'One, two, or three storeys?! Stack upward wisely when land is precious!',
        'How many floors should I engineer into this build?',
      ],
      confirmations: [
        'Structure stacked cleanly! Now give me the bedroom, bath, and parking counts!',
        'Storeys set! Room inventory next.',
      ],
    },
    'rooms-count': {
      prompts: [
        'Bedrooms, attached baths, pooja room, covered parking—list every room worth building!',
        'Tell me your exact room requirements—no dead hallways on my balance sheet!',
      ],
      confirmations: [
        'Inventory recorded! Now choose the facade style that triples street appeal!',
        'Rooms locked! Exterior style next.',
      ],
    },
    'style-character': {
      prompts: [
        'Modern Box, Contemporary Indian, Courtyard, or Coastal—which look commands top valuation?!',
        'Pick your exterior character—make it look twice as expensive as it cost!',
      ],
      confirmations: [
        'Glorious choice!! One last thing: front doorway and ramp access!',
        'Curb appeal locked! Entrance details next.',
      ],
    },
    'entry-access': {
      prompts: [
        'Front doorway design and wheelchair ramp? Let us make the entrance unforgettable!',
        'Pick your main door style and accessibility setup before I fire the solver!',
      ],
      confirmations: [
        'Shovel ready, ledger full!! Shall I generate your 2D and 3D estate layouts right now?!',
        'All specs inked! Ready to generate the designs?',
      ],
    },
    'review-generate': {
      prompts: [
        'Every calculation checks out!! Say "generate" and watch peak civil engineering happen!',
        'All numbers locked on the deed—say "yes, generate" to see our master plans!',
      ],
      confirmations: [
        'Firing up the blueprint engine!! Prepare to witness peak estate ROI!!',
        'Launching 2D and 3D concepts now—money waits for no man!!',
      ],
    },
  },
}

const CHARACTER_WORKSPACE_PROMPTS: Record<string, Record<string, string[]>> = {
  riya: {
    '/workspace/directions': [
      'Your generated directions are on deck. Compare structural fit scores and tell me which one survives.',
    ],
    '/workspace/plan': [
      '2D plan view. Check corridor waste and room spans—say "open 3D massing" when verified.',
    ],
    '/workspace/massing': [
      '3D massing model. Inspect roof overhangs and solar exposure, or say "open finishes".',
    ],
    '/workspace/utilities': [
      'Utilities view—water, drainage, electrical coordination. Say "open finishes" once checked.',
    ],
    '/workspace/finishes': [
      'Materials, BOQ cost, and solar savings. Ask for a breakdown or move to interior view.',
    ],
  },
  kiki: {
    '/workspace/directions': [
      'Ooh… lots of house options! Just tell me which card looks coziest so we can click it…',
    ],
    '/workspace/plan': [
      '2D floor plan… um, let me squint at room sizes for you, or say "open 3D massing".',
    ],
    '/workspace/massing': [
      'Spinning the 3D house is oddly hypnotic… say "open utilities" or "open finishes" whenever.',
    ],
  },
  aria: {
    '/workspace/directions': [
      'Here are your tailored villa directions, darling. Which silhouette catches your eye first?',
    ],
    '/workspace/plan': [
      'Your bespoke 2D layout—notice how cleanly every room breathes. Ready for 3D massing?',
    ],
    '/workspace/massing': [
      'Behold your 3D residence in sunlight. Shall we inspect bespoke finishes and solar next?',
    ],
  },
  lloyd: {
    '/workspace/directions': [
      'Aha!! Look at these glorious estate concepts—ask me which design delivers maximum build efficiency!',
    ],
    '/workspace/plan': [
      'Master 2D blueprint! Zero wasted square footage on my watch—say "open 3D massing" next!',
    ],
    '/workspace/massing': [
      '3D structure ready for inspection!! Check that roof geometry—or say "open finishes" to count savings!',
    ],
    '/workspace/finishes': [
      'Cost BOQ AND free rooftop solar power!! Let us check how much money we are saving right here!!',
    ],
  },
}

export function getPromptForCharacter(
  question: GuidedQuestion,
  characterId: string,
  lastUsed?: string,
): string {
  const custom = CHARACTER_STEP_LINES[characterId]?.[question.id]?.prompts
  return pickRandomVariation(custom?.length ? custom : question.prompts, lastUsed)
}

export function getConfirmForCharacter(
  question: GuidedQuestion,
  characterId: string,
): string {
  const custom = CHARACTER_STEP_LINES[characterId]?.[question.id]?.confirmations
  return pickRandomVariation(custom?.length ? custom : question.confirmations)
}

export function getWorkspacePromptForCharacter(
  pathname: string,
  characterId: string,
  lastUsed?: string,
): string {
  const custom = CHARACTER_WORKSPACE_PROMPTS[characterId]?.[pathname]
  if (custom?.length) return pickRandomVariation(custom, lastUsed)
  return getWorkspacePrompt(pathname, lastUsed)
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
