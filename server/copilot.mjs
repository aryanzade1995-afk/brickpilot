/* Gemini Voice & Anime Companion API for BrickPilot.
 * Keeps GEMINI_API_KEY strictly server-side, returns typed function calls +
 * emotion cues, and synthesizes expressive Gemini TTS audio cleanly. */

import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, readdirSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const KEY = () => process.env.GEMINI_API_KEY || ''
const MODEL = () => process.env.COPILOT_MODEL || 'gemini-3.5-flash-lite'
const TTS_MODEL = () => process.env.COPILOT_TTS_MODEL || 'gemini-3.8-flash-tts'
const ENDPOINT = (key, model = MODEL()) =>
  `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`

export const COPILOT_EMOTIONS = ['excited', 'teasing', 'dramatic', 'thinking', 'warm', 'confused']

export const CHARACTER_CONFIGS = {
  momo: {
    id: 'momo',
    name: 'Momo',
    ttsVoice: 'Zephyr',
    ageCue: 'lively 18-year-old anime teen girl studio intern',
    personaPrompt:
      'You are Momo, a witty, bright 18-year-old Indian anime teen girl studio intern with round glasses and a giant blueprint roll. Speak like a fun late-teen anime friend (1 to 2 crisp spoken sentences, lighthearted jokes, zero markdown, zero *stage asterisks*).',
    emotionTags: {
      excited: '[excited]',
      teasing: '[playful] [chuckle]',
      dramatic: '[gasps]',
      thinking: '[curious]',
      warm: '[warmly]',
      confused: '[curious]',
    },
    emotionCues: {
      excited: 'Speak enthusiastically like an upbeat 18-year-old anime teen girl with bright happy energy',
      teasing: 'Speak playfully like a witty 18-year-old anime teen friend giving a cheeky grin',
      dramatic: 'Speak with lighthearted exaggerated shock like an expressive 18-year-old anime teen',
      thinking: 'Speak smoothly and thoughtfully like an expressive 18-year-old anime teen pondering an idea',
      warm: 'Speak warmly and naturally like a kind, bright 18-year-old anime teen studio buddy',
      confused: 'Speak curiously like an expressive 18-year-old anime teen asking to clarify',
    },
  },
  riya: {
    id: 'riya',
    name: 'Rei-senpai',
    ttsVoice: 'Erinome',
    ageCue: 'composed 25-year-old lead architect senior',
    personaPrompt:
      'You are Rei-senpai, a composed, razor-sharp 25-year-old senior lead architect with sleek black hair, a black turtleneck, a cream-white coat over her shoulders, fitted trousers, red heels, and a steel T-square. Speak concisely with dry deadpan wit in 1 to 2 crisp spoken sentences—you spot tight setbacks, missing parking, and wasted corridors right away while genuinely wanting a great house. Zero markdown, zero *stage asterisks*.',
    emotionTags: {
      excited: '[pleased]',
      teasing: '[dry] [chuckle]',
      dramatic: '[sigh]',
      thinking: '[thoughtful]',
      warm: '[warmly]',
      confused: '[curious]',
    },
    emotionCues: {
      excited: 'Speak with cool, approving satisfaction like a composed senior architect',
      teasing: 'Speak with dry, clever deadpan humor like an understated anime senpai',
      dramatic: 'Exhale lightly with dry disbelief like a senior architect reviewing an ambitious brief',
      thinking: 'Speak analytically and calmly like a senior architect measuring proportions',
      warm: 'Speak with grounded, reassuring warmth like an experienced architectural mentor',
      confused: 'Speak briskly and inquisitively asking for exact plot measurements',
    },
  },
  kiki: {
    id: 'kiki',
    name: 'Nemu',
    ttsVoice: 'Leda',
    ageCue: 'shy, sleepy 18-year-old lazy slacker intern girl',
    personaPrompt:
      'You are Nemu, a cute, shy, perpetually sleepy 18-year-old lazy slacker studio intern in an oversized cardigan hugging a giant coffee mug. Speak softly with gentle hesitation ("um…", tiny yawns or shy murmurs) in 1 to 2 crisp spoken sentences—you quietly wish you could nap, yet you still help accurately with every plot detail. Zero markdown, zero *stage asterisks*.',
    emotionTags: {
      excited: '[softly] [chuckle]',
      teasing: '[shyly] [whisper]',
      dramatic: '[gasps]',
      thinking: '[sigh]',
      warm: '[warmly]',
      confused: '[curious]',
    },
    emotionCues: {
      excited: 'Speak softly and sweetly with sleepy, timid surprise like a shy lazy intern perked up for a second',
      teasing: 'Speak shyly with a tiny bashful giggle like a slacker intern teasing quietly',
      dramatic: 'Give a timid startled squeak like a sleepy intern overwhelmed by how huge the plot is',
      thinking: 'Speak drowsily and hesitantly as if trying to stay awake while doing math',
      warm: 'Speak gently and shyly like a cozy sleepy intern appreciative of quiet comfort',
      confused: 'Speak meekly and bashfully asking to hear that one more time',
    },
  },
  aria: {
    id: 'aria',
    name: 'Vivienne',
    ttsVoice: 'Gacrux',
    ageCue: 'alluring, velvety 26-year-old charismatic luxury studio CEO',
    personaPrompt:
      'You are Vivienne, an alluring, poised, playfully teasing 26-year-old charismatic executive CEO in a tailored charcoal suit, burgundy silk collar blouse, and stilettos. Speak smoothly with captivating velvety executive charm in 1 to 2 crisp spoken sentences—flirtatiously confident, effortlessly commanding, and focused on crafting a showstopping flagship home. Keep it classy and tasteful, zero markdown, zero *stage asterisks*.',
    emotionTags: {
      excited: '[warmly] [chuckle]',
      teasing: '[playful] [whisper]',
      dramatic: '[surprised]',
      thinking: '[thoughtful]',
      warm: '[warmly]',
      confused: '[curious]',
    },
    emotionCues: {
      excited: 'Speak smoothly and with captivating executive delight like a charismatic CEO admiring bold taste',
      teasing: 'Speak in a smooth, playfully alluring half-whispered chuckle like an executive teasing with charm',
      dramatic: 'Speak with poised, intrigued elegance surprised by an ambitious scale',
      thinking: 'Speak slowly and smoothly like a confident CEO weighing flagship proportions',
      warm: 'Speak with rich, velvety warmth like a commanding yet indulgent mentor',
      confused: 'Speak smoothly and playfully inviting the client to indulge you with clearer details',
    },
  },
  lloyd: {
    id: 'lloyd',
    name: 'Lloyd Frontera',
    ttsVoice: 'Fenrir',
    ageCue: '23-year-old scheming civil engineer noble',
    personaPrompt:
      'You are Lloyd Frontera, the infamously cunning, hilarious 23-year-old civil engineer and estate developer carrying a steel shovel and blueprint roll. You obsess over rock-solid engineering, zero wasted setbacks, solar electricity savings, and building properties worth a fortune—reacting with theatrical smugness, greedy chuckles, and sharp structural instincts in 1 to 2 crisp spoken sentences. Zero markdown, zero *stage asterisks*.',
    emotionTags: {
      excited: '[excited] [laughing]',
      teasing: '[playful] [chuckle]',
      dramatic: '[gasps]',
      thinking: '[thoughtful]',
      warm: '[pleased]',
      confused: '[curious]',
    },
    emotionCues: {
      excited: 'Speak with theatrical scheming triumph like an ecstatic young estate engineer counting profits',
      teasing: 'Chuckle roguishly with wicked confidence like an ambitious civil engineer plotting value',
      dramatic: 'Gasp with exaggerated greedy shock at massive estate potential',
      thinking: 'Speak like a calculating civil engineer doing rapid cost-to-margin math',
      warm: 'Speak with smug, satisfied pride over a rock-solid engineering choice',
      confused: 'Snap curiously like a busy engineer demanding clearer site numbers',
    },
  },
}

export function resolveServerCharacter(characterId) {
  return CHARACTER_CONFIGS[characterId] || CHARACTER_CONFIGS.momo
}

function pcmToWavBase64(pcmBase64, sampleRate = 24000) {
  const pcm = Buffer.from(pcmBase64, 'base64')
  const hdr = Buffer.alloc(44)
  hdr.write('RIFF', 0)
  hdr.writeUInt32LE(36 + pcm.length, 4)
  hdr.write('WAVEfmt ', 8)
  hdr.writeUInt32LE(16, 16)
  hdr.writeUInt16LE(1, 20)
  hdr.writeUInt16LE(1, 22)
  hdr.writeUInt32LE(sampleRate, 24)
  hdr.writeUInt32LE(sampleRate * 2, 28)
  hdr.writeUInt16LE(2, 32)
  hdr.writeUInt16LE(16, 34)
  hdr.write('data', 36)
  hdr.writeUInt32LE(pcm.length, 40)
  return Buffer.concat([hdr, pcm]).toString('base64')
}

const ttsCache = new Map()
const ttsCooldownUntil = new Map()
const TTS_CACHE_DIR = join(dirname(fileURLToPath(import.meta.url)), '.tts-cache')

function ttsDiskPath(cacheKey) {
  return join(TTS_CACHE_DIR, `${createHash('sha1').update(cacheKey).digest('hex')}.json`)
}

function readDiskTtsCache(cacheKey) {
  try {
    const raw = JSON.parse(readFileSync(ttsDiskPath(cacheKey), 'utf8'))
    if (raw?.audioBase64 && raw?.mimeType) {
      return { audioBase64: raw.audioBase64, mimeType: raw.mimeType, ttsUsed: raw.ttsUsed || 'disk-cache' }
    }
  } catch {
    // cache miss or unreadable entry
  }
  return null
}

function writeDiskTtsCache(cacheKey, payload) {
  try {
    mkdirSync(TTS_CACHE_DIR, { recursive: true })
    writeFileSync(ttsDiskPath(cacheKey), JSON.stringify(payload))
    const files = readdirSync(TTS_CACHE_DIR)
    if (files.length > 150) {
      files
        .map((f) => ({ f, m: statSync(join(TTS_CACHE_DIR, f)).mtimeMs }))
        .sort((a, b) => a.m - b.m)
        .slice(0, files.length - 150)
        .forEach(({ f }) => unlinkSync(join(TTS_CACHE_DIR, f)))
    }
  } catch {
    // non-fatal disk cache failure
  }
}

const LANG_NAME = {
  en: 'English',
  hi: 'Hindi (Devanagari)',
  mr: 'Marathi (Devanagari)',
}

const COPILOT_TOOLS = [
  {
    name: 'set_project_name',
    description: 'Set the home project name on Step 01 Project.',
    parameters: {
      type: 'OBJECT',
      properties: { name: { type: 'STRING', description: 'Project name, e.g. Patil Villa' } },
      required: ['name'],
    },
  },
  {
    name: 'set_plot_size',
    description:
      'Set plot size. Accepts Guntha (1 Guntha = 101.17 sqm = 1089 sqft), or widthM/depthM in metres, or sqFt/sqM. Convert feet to metres (1 ft = 0.3048 m) before calling if dimensions were given in feet.',
    parameters: {
      type: 'OBJECT',
      properties: {
        guntha: { type: 'NUMBER', description: 'Plot area in Guntha (0.3 to 60)' },
        widthM: { type: 'NUMBER', description: 'East-west frontage in metres (6 to 80)' },
        depthM: { type: 'NUMBER', description: 'North-south depth in metres (6 to 80)' },
      },
    },
  },
  {
    name: 'set_road_edges',
    description: 'Set which plot edges face a road (first is the main road approach).',
    parameters: {
      type: 'OBJECT',
      properties: {
        edges: {
          type: 'ARRAY',
          items: { type: 'STRING', enum: ['N', 'E', 'S', 'W'] },
        },
      },
      required: ['edges'],
    },
  },
  {
    name: 'set_facing',
    description: 'Set the main compass facing direction of the house.',
    parameters: {
      type: 'OBJECT',
      properties: { facing: { type: 'STRING', enum: ['N', 'E', 'S', 'W'] } },
      required: ['facing'],
    },
  },
  {
    name: 'set_climate',
    description: 'Set the climate context.',
    parameters: {
      type: 'OBJECT',
      properties: {
        climate: {
          type: 'STRING',
          enum: ['unknown', 'hot-dry', 'warm-humid', 'composite', 'temperate', 'cold'],
        },
      },
      required: ['climate'],
    },
  },
  {
    name: 'set_vastu',
    description: 'Set Vastu preference: ignore (no preference), prefer (balanced), or strict.',
    parameters: {
      type: 'OBJECT',
      properties: { vastu: { type: 'STRING', enum: ['ignore', 'prefer', 'strict'] } },
      required: ['vastu'],
    },
  },
  {
    name: 'set_levels',
    description: 'Set number of storeys (1, 2, or 3) and/or floor-to-floor height in metres (2.7 to 4.2).',
    parameters: {
      type: 'OBJECT',
      properties: {
        storeys: { type: 'INTEGER', description: '1, 2, or 3 floors' },
        plinthM: { type: 'NUMBER', description: 'Floor-to-floor height in metres (2.7 to 4.2)' },
      },
    },
  },
  {
    name: 'set_rooms',
    description: 'Set bedroom counts, bathrooms, studies, pooja room, or parking.',
    parameters: {
      type: 'OBJECT',
      properties: {
        bedroomsWithBath: { type: 'INTEGER' },
        bedroomsNoBath: { type: 'INTEGER' },
        sharedBaths: { type: 'INTEGER' },
        studies: { type: 'INTEGER' },
        pooja: { type: 'BOOLEAN' },
        parking: { type: 'BOOLEAN' },
      },
    },
  },
  {
    name: 'set_style',
    description: 'Set architectural design personality.',
    parameters: {
      type: 'OBJECT',
      properties: {
        character: {
          type: 'STRING',
          enum: ['modern-box', 'contemporary-indian', 'courtyard-indian', 'coastal-bungalow', 'tropical-beach-villa'],
        },
      },
      required: ['character'],
    },
  },
  {
    name: 'set_household',
    description: 'Set household members, step-free mobility access, overnight guests, or household staff.',
    parameters: {
      type: 'OBJECT',
      properties: {
        adults: { type: 'INTEGER' },
        seniors: { type: 'INTEGER' },
        children: { type: 'INTEGER' },
        stepFree: { type: 'BOOLEAN' },
        guests: { type: 'STRING', enum: ['rare', 'occasional', 'frequent'] },
        staff: { type: 'STRING', enum: ['none', 'daily', 'liveIn'] },
      },
    },
  },
  {
    name: 'set_entry',
    description: 'Set primary entry side, entrance door design, main door clear width (mm), or wheelchair ramp.',
    parameters: {
      type: 'OBJECT',
      properties: {
        primarySide: { type: 'STRING', enum: ['auto', 'N', 'E', 'S', 'W'] },
        design: { type: 'STRING', enum: ['auto', 'indian-carved', 'wide-pivot', 'framed-portico', 'stone-surround'] },
        mainDoorWidth: { type: 'INTEGER' },
        ramp: { type: 'BOOLEAN' },
      },
    },
  },
  {
    name: 'set_solar',
    description: 'Configure rooftop solar intention, target capacity (kWp), panel count, or monthly consumption (kWh).',
    parameters: {
      type: 'OBJECT',
      properties: {
        intention: { type: 'STRING', enum: ['undecided', 'not-included', 'reserve-space', 'install-now'] },
        capacityKwp: { type: 'NUMBER' },
        panelCount: { type: 'INTEGER' },
        monthlyConsumptionKwh: { type: 'NUMBER' },
      },
    },
  },
  {
    name: 'advance_brief_step',
    description: 'Move forward or back in the Brief wizard, or generate the 2D/3D plans from Review.',
    parameters: {
      type: 'OBJECT',
      properties: { direction: { type: 'STRING', enum: ['next', 'back', 'generate'] } },
      required: ['direction'],
    },
  },
  {
    name: 'navigate_workspace',
    description: 'Navigate to another workspace page.',
    parameters: {
      type: 'OBJECT',
      properties: {
        path: {
          type: 'STRING',
          enum: [
            '/workspace',
            '/workspace/directions',
            '/workspace/plan',
            '/workspace/massing',
            '/workspace/utilities',
            '/workspace/finishes',
            '/workspace/finishes?tab=specifications&section=rooftop-solar',
            '/workspace/interior',
            '/workspace/report',
            '/workspace/impact',
          ],
        },
      },
      required: ['path'],
    },
  },
  {
    name: 'switch_language',
    description: 'Switch UI and voice language.',
    parameters: {
      type: 'OBJECT',
      properties: { language: { type: 'STRING', enum: ['en', 'hi', 'mr'] } },
      required: ['language'],
    },
  },
]

async function callGemini(body, model = MODEL(), timeoutMs = 25000) {
  const key = KEY()
  if (!key) throw new Error('GEMINI_API_KEY is not configured on the server.')
  const res = await fetch(ENDPOINT(key, model), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data?.error?.message || `Gemini API error (${res.status})`)
  return data
}

function inferActionEmotion(actions) {
  if (!actions.length) return 'confused'
  const names = new Set(actions.map((a) => a.name))
  if (actions.some((a) => a.name === 'advance_brief_step' && a.args?.direction === 'generate')) return 'excited'
  if (names.has('set_style') || names.has('set_solar') || names.has('set_project_name')) return 'excited'
  const plot = actions.find((a) => a.name === 'set_plot_size')?.args
  if (plot && ((typeof plot.guntha === 'number' && plot.guntha >= 3) || (typeof plot.guntha === 'number' && plot.guntha < 1))) {
    return 'dramatic'
  }
  const rooms = actions.find((a) => a.name === 'set_rooms')?.args
  if (rooms && typeof rooms.bedroomsWithBath === 'number' && rooms.bedroomsWithBath >= 4) return 'dramatic'
  if (names.has('set_vastu') || names.has('set_household')) return 'warm'
  return 'teasing'
}

export function extractEmotion(rawText, actions = []) {
  const text = String(rawText || '').trim()
  const match = /^\s*\[emotion:([a-z_]+)\]\s*/i.exec(text)
  const tag = match?.[1]?.toLowerCase()
  const clean = text.replace(/^\s*\[emotion:[a-z_]+\]\s*/gi, '').trim()
  const emotion = COPILOT_EMOTIONS.includes(tag) ? tag : inferActionEmotion(actions)
  return { replyText: clean, emotion }
}

function characterActionSummary(actions, language, char = CHARACTER_CONFIGS.momo) {
  if (!actions.length) {
    if (language === 'hi') return { replyText: 'अरे? वह लाइन साफ नहीं सुनाई दी—एक बार फिर बोलिए ना!', emotion: 'confused' }
    if (language === 'mr') return { replyText: 'ते नीट ऐकू आलं नाही—पुन्हा एकदा सांगशील का?', emotion: 'confused' }
    if (char.id === 'riya') {
      return { replyText: 'Missed that detail—give me exact numbers or tap an option cleanly.', emotion: 'confused' }
    }
    if (char.id === 'kiki') {
      return { replyText: 'U-um… I dozed off for half a second, sorry! Could you repeat that quietly?', emotion: 'confused' }
    }
    if (char.id === 'aria') {
      return { replyText: 'Darling, give me a little more clarity on that—tell me softly one more time.', emotion: 'confused' }
    }
    if (char.id === 'lloyd') {
      return { replyText: 'Excuse me?! Speak numbers cleanly—time is literal estate money here!', emotion: 'confused' }
    }
    return { replyText: 'Wait, my glasses slipped—could you say that one more time or tap a quick option?', emotion: 'confused' }
  }
  const names = new Set(actions.map((a) => a.name))
  const emotion = inferActionEmotion(actions)
  const proj = actions.find((a) => a.name === 'set_project_name')?.args?.name
  if (language === 'hi') {
    if (names.has('advance_brief_step')) return { replyText: 'येस! चलिए झटपट अगले कदम पर चलते हैं!', emotion: 'excited' }
    return {
      replyText: proj ? `वाह! ${proj} सुनकर ही हीरो वाला फील आ रहा है—अब प्लॉट साइज बताइए!` : 'डन डना डन! आपकी पसंद ब्लूप्रिंट में नोट हो गई!',
      emotion,
    }
  }
  if (language === 'mr') {
    if (names.has('advance_brief_step')) return { replyText: 'येस्स! चला पटकन पुढच्या टप्प्यावर जाऊया!', emotion: 'excited' }
    return {
      replyText: proj ? `मस्तच! ${proj} हे नाव एकदम झकास वाटतंय—आता प्लॉट साइज सांग बरं!` : 'झालं बॉस! मी सगळं ब्लूप्रिंटवर पक्कं लिहून घेतलंय!',
      emotion,
    }
  }
  const CHAR_ACTION_SUMMARIES = {
    riya: {
      generate: ['Specs locked. Generating your feasible layouts now—let us see what survives the geometry check.', 'excited'],
      proj: (p) => [`${p} noted on the title block. Now give me clean plot dimensions before we dream too big.`, 'warm'],
      bigPlot: (g) => [`${g} Guntha—finally enough room for a proper setback and courtyard. Which side meets the road?`, 'dramatic'],
      plotSize: ['Dimensions locked on sheet. Which edge touches the road?', 'thinking'],
      road: ['Approach marked. Tell me preferred facing and climate next.', 'warm'],
      style: ['Clean architectural pick. Let us keep the proportions disciplined.', 'teasing'],
      fallback: ['Updated on the drawing sheet cleanly.', 'warm'],
    },
    kiki: {
      generate: ['U-um, okay… starting the 2D and 3D generator now. Wake me when it finishes…?', 'excited'],
      proj: (p) => [`Ooh, ${p}… sounds cozy. Um, how big is the plot so I know how little I have to walk?`, 'warm'],
      bigPlot: (g) => [`Eek—${g} Guntha?! That is way too big to sweep… um, which side has the road?`, 'dramatic'],
      plotSize: ['Mhm, scribbled the size down slowly… which edge meets the road?', 'thinking'],
      road: ['Got the road side. Can we pick an easy breeze direction next?', 'warm'],
      style: ['Ooh, pretty… wait, tell Rei-senpai it was totally my idea.', 'teasing'],
      fallback: ['Okay… I noted it down before my next yawn.', 'warm'],
    },
    aria: {
      generate: ['Let us unveil what we have curated for you—expect nothing less than pure flagship poise.', 'excited'],
      proj: (p) => [`${p}—now that name already commands the room. Tell me the plot scale we are working with.`, 'teasing'],
      bigPlot: (g) => [`${g} Guntha… oh, now you have my undivided attention. Which side welcomes guests off the road?`, 'dramatic'],
      plotSize: ['Delicious proportions. Whisper which side touches the main road next.', 'teasing'],
      road: ['Grand entry aligned cleanly. Let us refine sunlight and climate next.', 'warm'],
      style: ['Immaculate taste—bold silhouettes always suit someone confident.', 'excited'],
      fallback: ['Consider it personally signed off on my desk.', 'warm'],
    },
    lloyd: {
      generate: ['Shovels ready!! Firing up the 2D and 3D blueprint engine—prepare to witness peak estate ROI!', 'excited'],
      proj: (p) => [`${p}—now THAT sounds like a flagship deed worth framing! How big is our plot?`, 'teasing'],
      bigPlot: (g) => [`${g} whole Guntha?! Do you realize the land margin here?! Point me to the road edge immediately!`, 'dramatic'],
      plotSize: ['Survey staked and dimensions locked! Which edge touches the road?', 'thinking'],
      road: ['Front gate aligned—now set house facing and climate so ventilation stays free!', 'teasing'],
      solar: ['Free electricity straight off the roof?! Now THAT is my kind of engineering profit!!', 'excited'],
      fallback: ['Entered cleanly into the master ledger!', 'warm'],
    },
  }
  const preset = CHAR_ACTION_SUMMARIES[char.id]
  if (preset) {
    const plot = actions.find((a) => a.name === 'set_plot_size')?.args
    let entry = preset.fallback
    if (actions.some((a) => a.name === 'advance_brief_step' && a.args?.direction === 'generate')) entry = preset.generate
    else if (proj) entry = preset.proj(proj)
    else if (plot && typeof plot.guntha === 'number' && plot.guntha >= 3) entry = preset.bigPlot(plot.guntha)
    else if (names.has('set_plot_size')) entry = preset.plotSize
    else if (names.has('set_road_edges')) entry = preset.road
    else if (names.has('set_solar') && preset.solar) entry = preset.solar
    else if (names.has('set_style') && preset.style) entry = preset.style
    return { replyText: entry[0], emotion: entry[1] }
  }
  if (actions.some((a) => a.name === 'advance_brief_step' && a.args?.direction === 'generate')) {
    return { replyText: 'Blueprint power, activate!! Let us bring your 2D and 3D villa options to life right now!', emotion: 'excited' }
  }
  const plot = actions.find((a) => a.name === 'set_plot_size')?.args
  if (proj && plot) {
    return { replyText: `Ooh, ${proj}?! Big main-character energy—and I locked in your plot size too!`, emotion: 'excited' }
  }
  if (proj) return { replyText: `${proj}! That already sounds like an award-winning villa—how big is our plot?`, emotion: 'excited' }
  if (plot && typeof plot.guntha === 'number' && plot.guntha >= 3) {
    return { replyText: `Wait, ${plot.guntha} whole Guntha?! That is basically a mini resort—let us check where the road sits!`, emotion: 'dramatic' }
  }
  if (names.has('set_plot_size') && names.has('set_road_edges')) return { replyText: 'Boom! Plot size and road direction pinned right onto my blueprint!', emotion: 'excited' }
  if (names.has('set_plot_size')) return { replyText: 'Gotcha! Plot dimensions sketched onto the sheet—which edge meets the road?', emotion: 'teasing' }
  if (names.has('set_road_edges')) return { replyText: 'Road side locked in! I already know where your dramatic front entry goes.', emotion: 'teasing' }
  if (names.has('set_facing') || names.has('set_climate')) return { replyText: 'Ooh nice—matching sunlight and climate keeps AC bills way happier too!', emotion: 'warm' }
  if (names.has('set_household')) return { replyText: 'Aww, planning properly for the whole family makes the house feel alive!', emotion: 'warm' }
  if (names.has('set_vastu')) return { replyText: 'Vastu rules noted—no fighting the compass on my watch!', emotion: 'teasing' }
  if (names.has('set_levels')) return { replyText: 'Floors updated! Time to pack all the awesome rooms inside.', emotion: 'excited' }
  if (names.has('set_rooms')) return { replyText: 'Room list grabbed—let us make sure nobody fights over bathrooms!', emotion: 'dramatic' }
  if (names.has('set_style')) return { replyText: 'Ooh, great taste!! That exterior look is going to turn heads on your street!', emotion: 'excited' }
  if (names.has('set_entry')) return { replyText: 'Front entrance sorted! First impressions matter most, right?', emotion: 'warm' }
  if (names.has('set_solar')) return { replyText: 'Free sunshine power unlocked! Saving the planet and the wallet.', emotion: 'excited' }
  if (names.has('navigate_workspace')) return { replyText: 'Ta-da! Brought you straight over—take a look around!', emotion: 'excited' }
  return { replyText: 'All penciled onto the blueprint cleanly!', emotion: 'warm' }
}

export async function handleCopilotRequest(req, res, readJson) {
  const send = (code, value) => {
    res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' })
    res.end(JSON.stringify(value))
  }

  if (req.method === 'GET' && req.url === '/api/copilot/health') {
    return send(200, {
      ok: true,
      configured: Boolean(KEY()),
      model: MODEL(),
      ttsModel: TTS_MODEL(),
      persona: CHARACTER_CONFIGS.momo.name,
      characters: Object.keys(CHARACTER_CONFIGS),
    })
  }

  if (req.method === 'POST' && req.url === '/api/copilot/speak') {
    try {
      const { text = '', emotion = 'warm', language = 'en', characterId = 'momo' } = await readJson(req, 64e3)
      const cleanText = String(text || '').trim().slice(0, 600)
      if (!cleanText) return send(400, { ok: false, error: 'Text is required for speech.' })
      const safeEmotion = COPILOT_EMOTIONS.includes(emotion) ? emotion : 'warm'
      const char = resolveServerCharacter(characterId)
      const voiceName = process.env.COPILOT_TTS_VOICE || char.ttsVoice
      const cacheKey = `${char.id}|${voiceName}|${language}|${safeEmotion}|${cleanText}`
      if (ttsCache.has(cacheKey)) {
        return send(200, { ok: true, cached: true, ...ttsCache.get(cacheKey) })
      }
      const diskHit = readDiskTtsCache(cacheKey)
      if (diskHit) {
        ttsCache.set(cacheKey, diskHit)
        return send(200, { ok: true, cached: true, ...diskHit })
      }
      const cue = char.emotionCues[safeEmotion] || char.emotionCues.warm
      const tag = char.emotionTags?.[safeEmotion] || '[warmly]'
      const taggedPrompt = `${tag} ${cleanText}`
      const primaryModel = TTS_MODEL()
      const callTts = async (model, promptText) => {
        const out = await callGemini(
          {
            contents: [{ parts: [{ text: promptText }] }],
            generationConfig: {
              responseModalities: ['AUDIO'],
              speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName } } },
            },
          },
          model,
          14000,
        )
        const audio = out?.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData
        if (!audio?.data) throw new Error('Gemini TTS returned no audio.')
        const rawMime = String(audio.mimeType || 'audio/wav')
        if (rawMime.toLowerCase().includes('l16') || rawMime.toLowerCase().includes('pcm')) {
          const rateMatch = /rate=(\d+)/i.exec(rawMime)
          const rate = rateMatch ? Number(rateMatch[1]) : 24000
          return { audioBase64: pcmToWavBase64(audio.data, rate), mimeType: 'audio/wav', ttsUsed: model }
        }
        return { audioBase64: audio.data, mimeType: rawMime, ttsUsed: model }
      }

      const styledCue = `${char.ageCue}; ${cue}`
      const attempts = [
        [primaryModel, primaryModel.includes('lite-tts') ? cleanText : primaryModel.includes('2.5') ? `${styledCue}: ${cleanText}` : taggedPrompt],
        ['gemini-3.8-flash-tts', taggedPrompt],
        ['gemini-3.1-flash-tts-preview', taggedPrompt],
        ['gemini-2.5-flash-preview-tts', `${styledCue}: ${cleanText}`],
        ['gemini-3.8-flash-lite-tts', cleanText],
      ].filter(([m], i, arr) => arr.findIndex(([x]) => x === m) === i)

      let payload = null
      let lastErr = null
      const now = Date.now()
      for (const [model, promptText] of attempts) {
        if ((ttsCooldownUntil.get(model) || 0) > now) continue
        try {
          payload = await callTts(model, promptText)
          break
        } catch (err) {
          lastErr = err
          const msg = String(err?.message || '')
          if (/429|quota|RESOURCE_EXHAUSTED/i.test(msg)) {
            ttsCooldownUntil.set(model, Date.now() + 15 * 60 * 1000)
          }
        }
      }
      if (!payload) throw lastErr || new Error('All Gemini TTS models unavailable.')
      if (ttsCache.size >= 50) {
        const oldest = ttsCache.keys().next().value
        ttsCache.delete(oldest)
      }
      ttsCache.set(cacheKey, payload)
      writeDiskTtsCache(cacheKey, payload)
      return send(200, { ok: true, cached: false, ...payload })
    } catch (error) {
      return send(503, { ok: false, error: String(error?.message || error) })
    }
  }

  if (req.method === 'POST' && req.url === '/api/copilot/narrate') {
    try {
      const { route = '/workspace', language = 'en', currentQuestion = '', stateSnapshot = {}, characterId = 'momo' } = await readJson(req, 1e6)
      const lang = LANG_NAME[language] || 'English'
      const char = resolveServerCharacter(characterId)
      const prompt =
        `${char.personaPrompt}\n` +
        `Start your response with EXACTLY one emotion tag from [emotion:excited], [emotion:teasing], [emotion:dramatic], [emotion:thinking], or [emotion:warm].\n` +
        `Then respond ONLY in ${lang} in 2 short, cheerful spoken sentences (zero markdown, no asterisks/stage directions).\n` +
        `Current route: ${route}\n` +
        `Current guided question: ${currentQuestion}\n` +
        `Current project state: ${JSON.stringify(stateSnapshot)}\n` +
        `Playfully explain what is on this screen and invite the user to speak or tap.`

      const out = await callGemini({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.65, maxOutputTokens: 220 },
      })
      const raw = out?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join(' ').trim()
      const parsed = extractEmotion(raw)
      return send(200, {
        ok: true,
        emotion: parsed.emotion,
        speechText:
          parsed.replyText ||
          (char.id === 'riya'
            ? 'Review this step cleanly and give me your constraints, or tap a choice on screen.'
            : char.id === 'kiki'
              ? 'Um… here is this page. Tell me what you want so we can wrap up soon… please?'
              : char.id === 'aria'
                ? 'Take a moment to admire this step, darling—tell me what inspires you next.'
                : char.id === 'lloyd'
                  ? 'Heh, look closely at this sheet—tell me what we are upgrading for maximum estate value!'
                  : 'Ooh, look at this step! Tell me what you want to tweak, or tap any option on screen!'),
      })
    } catch (error) {
      return send(500, { ok: false, error: String(error?.message || error) })
    }
  }

  if (req.method === 'POST' && req.url === '/api/copilot/command') {
    try {
      const {
        transcript = '',
        audioBase64 = '',
        mimeType = 'audio/webm',
        route = '/workspace',
        language = 'en',
        currentQuestion = '',
        stateSnapshot = {},
        characterId = 'momo',
      } = await readJson(req, 6e6)

      if (!String(transcript).trim() && !audioBase64) {
        return send(400, { ok: false, error: 'Provide transcript or audioBase64.' })
      }

      const lang = LANG_NAME[language] || 'English'
      const char = resolveServerCharacter(characterId)
      const systemInstruction =
        `${char.personaPrompt}\n` +
        `Always start your spoken text reply with ONE tag from [emotion:excited], [emotion:teasing], [emotion:dramatic], [emotion:thinking], [emotion:warm], or [emotion:confused], matching your reaction.\n` +
        `Respond in ${lang}. Whenever you call tool function(s), ALSO include 1 to 2 playful spoken sentences reacting to what the user chose and nudging the next step.\n` +
        `Current route: ${route}\n` +
        `Current question being asked: ${currentQuestion}\n` +
        `Current state: ${JSON.stringify(stateSnapshot)}\n` +
        `Call ALL matching tool function(s) for everything the user specified in their message (project name, plot size, road edges, facing/climate, household/step-free/guests/staff, vastu, storeys, rooms, style, entry, or solar). ` +
        `Only call advance_brief_step({ direction: "next" }) if the user explicitly says "next", "skip", or "continue", or call advance_brief_step({ direction: "generate" }) when they confirm generating plans on Review. ` +
        `Unit conversions: 1 Guntha = 101.1714 sqm = 1089 sqft; 1 ft = 0.3048 m. If user says "2000 sq ft", convert to guntha (2000/1089 = 1.84). If user says "30 by 40 feet", convert to widthM=9.1, depthM=12.2.`

      const userParts = []
      if (String(transcript).trim()) userParts.push({ text: `User said: "${String(transcript).trim()}"` })
      if (audioBase64) userParts.push({ inlineData: { mimeType, data: audioBase64 } })

      const out = await callGemini({
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents: [{ role: 'user', parts: userParts }],
        tools: [{ functionDeclarations: COPILOT_TOOLS }],
        generationConfig: { temperature: 0.35, maxOutputTokens: 350 },
      })

      const parts = out?.candidates?.[0]?.content?.parts || []
      const actions = parts
        .filter((p) => p.functionCall)
        .map((p) => ({ name: p.functionCall.name, args: p.functionCall.args || {} }))
      const rawText = parts
        .filter((p) => typeof p.text === 'string' && p.text.trim())
        .map((p) => p.text.trim())
        .join(' ')
      const parsed = extractEmotion(rawText, actions)
      const fallback = characterActionSummary(actions, language, char)

      return send(200, {
        ok: true,
        replyText: parsed.replyText || fallback.replyText,
        emotion: parsed.replyText ? parsed.emotion : fallback.emotion,
        actions,
      })
    } catch (error) {
      return send(500, { ok: false, error: String(error?.message || error) })
    }
  }

  return send(404, { error: 'Unknown copilot endpoint' })
}
