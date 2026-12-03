/* Gemini 2.5 Flash Voice & Guided Co-Pilot API for BrickPilot.
 * Keeps GEMINI_API_KEY strictly server-side and returns typed function calls
 * so the frontend executes deterministic Zustand/Router updates. */

const KEY = () => process.env.GEMINI_API_KEY || ''
const MODEL = () => process.env.COPILOT_MODEL || 'gemini-3.5-flash-lite'
const ENDPOINT = (key) =>
  `https://generativelanguage.googleapis.com/v1beta/models/${MODEL()}:generateContent?key=${key}`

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

async function callGemini(body) {
  const key = KEY()
  if (!key) throw new Error('GEMINI_API_KEY is not configured on the server.')
  const res = await fetch(ENDPOINT(key), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(25000),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data?.error?.message || `Gemini API error (${res.status})`)
  return data
}

function softActionSummary(actions, language) {
  if (!actions.length) {
    if (language === 'hi') return 'मुझे यह साफ समझ नहीं आया—क्या आप कृपया फिर से कह सकते हैं या स्क्रीन पर चुन सकते हैं?'
    if (language === 'mr') return 'मला ते नीट समजले नाही—कृपया पुन्हा सांगाल का किंवा स्क्रीनवर निवडाल का?'
    return 'I did not quite catch that—could you say it once more or tap an option on screen?'
  }
  const names = new Set(actions.map((a) => a.name))
  const proj = actions.find((a) => a.name === 'set_project_name')?.args?.name
  if (language === 'hi') {
    if (names.has('advance_brief_step')) return 'बहुत बढ़िया—आइए अगले कदम पर चलते हैं।'
    return proj ? `बहुत प्यारा नाम है—मैंने ${proj} सहेज लिया है। आइए आगे देखें।` : 'जी बिल्कुल, मैंने आपकी पसंद सहेज ली है।'
  }
  if (language === 'mr') {
    if (names.has('advance_brief_step')) return 'छान—चला पुढच्या टप्प्यावर जाऊया.'
    return proj ? `खूप सुंदर नाव आहे—मी ${proj} नोंदवले आहे. चला पुढे पाहूया.` : 'नक्कीच, मी तुमची निवड नोंदवली आहे.'
  }
  if (actions.some((a) => a.name === 'advance_brief_step' && a.args?.direction === 'generate')) {
    return 'Everything looks ready—let us bring your home concepts to life.'
  }
  if (proj && names.has('set_plot_size')) {
    return `Lovely—I have named your home ${proj} and saved the plot size.`
  }
  if (proj) return `Lovely name—${proj} is set. Let us look at your site next.`
  if (names.has('set_plot_size') && names.has('set_road_edges')) return 'Got it—plot size and road approach are saved nicely.'
  if (names.has('set_plot_size')) return 'Lovely, I have updated your plot dimensions.'
  if (names.has('set_road_edges')) return 'Noted gently—your main road approach is updated.'
  if (names.has('set_facing') || names.has('set_climate')) return 'Saved—knowing orientation and climate keeps the home naturally comfortable.'
  if (names.has('set_household')) return 'Thank you—tailoring the layout around your family feels right.'
  if (names.has('set_vastu')) return 'Understood—I have updated your Vastu preference.'
  if (names.has('set_levels')) return 'Saved nicely—storeys and ceiling height are updated.'
  if (names.has('set_rooms')) return 'Got it—your room counts are updated.'
  if (names.has('set_style')) return 'Wonderful choice—I love how that architectural character feels.'
  if (names.has('set_entry')) return 'Lovely—your front entrance details are in place.'
  if (names.has('set_solar')) return 'Noted—your rooftop solar preference is updated.'
  if (names.has('navigate_workspace')) return 'Here you are—take a calm look around whenever you are ready.'
  return 'Lovely, I have updated that for you.'
}

export async function handleCopilotRequest(req, res, readJson) {
  const send = (code, value) => {
    res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' })
    res.end(JSON.stringify(value))
  }

  if (req.method === 'GET' && req.url === '/api/copilot/health') {
    return send(200, { ok: true, configured: Boolean(KEY()), model: MODEL(), persona: 'Meera' })
  }

  if (req.method === 'POST' && req.url === '/api/copilot/narrate') {
    try {
      const { route = '/workspace', language = 'en', currentQuestion = '', stateSnapshot = {} } = await readJson(req, 1e6)
      const lang = LANG_NAME[language] || 'English'
      const prompt =
        `You are Meera, BrickPilot's gentle, calm female residential architect companion.\n` +
        `Respond ONLY in ${lang} in 2 short, soft, reassuring spoken sentences (no markdown, no exclamation overload, no bullet points).\n` +
        `Current route: ${route}\n` +
        `Current guided question: ${currentQuestion}\n` +
        `Current project state: ${JSON.stringify(stateSnapshot)}\n` +
        `Briefly explain what is on this screen in plain human words and softly invite the user to reply or tap.`

      const out = await callGemini({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.5, maxOutputTokens: 220 },
      })
      const speechText =
        out?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join(' ').trim() ||
        'Take your time on this step—tell me what you would like to change, or tap any option on screen.'
      return send(200, { ok: true, speechText })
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
      } = await readJson(req, 6e6)

      if (!String(transcript).trim() && !audioBase64) {
        return send(400, { ok: false, error: 'Provide transcript or audioBase64.' })
      }

      const lang = LANG_NAME[language] || 'English'
      const systemInstruction =
        `You are Meera, BrickPilot's calm, warm female studio architect helping a homeowner step by step.\n` +
        `Personality: gentle, reassuring, conversational, concise (1 to 2 soft spoken sentences, no markdown, no excessive exclamation marks).\n` +
        `Always respond in ${lang}. Whenever you call tool function(s), ALSO include 1 to 2 warm spoken text sentences affirming what you noted and gently inviting the next thought.\n` +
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
        generationConfig: { temperature: 0.25, maxOutputTokens: 350 },
      })

      const parts = out?.candidates?.[0]?.content?.parts || []
      const actions = parts
        .filter((p) => p.functionCall)
        .map((p) => ({ name: p.functionCall.name, args: p.functionCall.args || {} }))
      let replyText = parts
        .filter((p) => typeof p.text === 'string' && p.text.trim())
        .map((p) => p.text.trim())
        .join(' ')

      if (!replyText) {
        replyText = softActionSummary(actions, language)
      }

      return send(200, { ok: true, replyText, actions })
    } catch (error) {
      return send(500, { ok: false, error: String(error?.message || error) })
    }
  }

  return send(404, { error: 'Unknown copilot endpoint' })
}
