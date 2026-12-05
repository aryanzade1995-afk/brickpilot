/* Gemini interior provider — image-edit grounded on the 3D beauty render.
 * No true ControlNet (Gemini can't take depth/edge conditioning), but it
 * keeps the composition of the reference. Kept as a modular fallback. */

const KEY = () => process.env.GEMINI_API_KEY || ''
const MODEL = () => process.env.RENDER_MODEL || 'gemini-2.5-flash-image'
const ENDPOINT = (key) =>
  `https://generativelanguage.googleapis.com/v1beta/models/${MODEL()}:generateContent?key=${key}`

export const id = 'gemini'

export async function healthy() {
  return {
    reachable: Boolean(KEY()),
    note: KEY() ? '' : 'GEMINI_API_KEY not set — add it to server/.env',
  }
}

export async function generateInterior({ beauty, positive, onProgress }) {
  const key = KEY()
  if (!key) throw new Error('GEMINI_API_KEY not configured')
  onProgress?.(20, 'submitting')
  const prompt =
    `${positive}\n\nEdit the supplied 3D reference into this photorealistic interior. ` +
    'Keep every wall, window and door exactly where the reference has them; change only materials, furniture, light and finish.'
  const r = await fetch(ENDPOINT(key), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }, { inlineData: { mimeType: 'image/png', data: beauty } }] }],
      generationConfig: { responseModalities: ['IMAGE', 'TEXT'] },
    }),
  })
  onProgress?.(80, 'decoding')
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(j?.error?.message || `gemini error (${r.status})`)
  const part = j?.candidates?.[0]?.content?.parts?.find((p) => p.inlineData)
  if (!part) throw new Error('no image in gemini response')
  return {
    imageBase64: part.inlineData.data,
    mimeType: part.inlineData.mimeType || 'image/png',
    meta: { provider: 'gemini' },
  }
}

export async function generateBuilding({ beauty, edge, positive, inspiration, params = {} }) {
  const key = KEY()
  if (!key) throw new Error('GEMINI_API_KEY not configured')
  const parts = [
    {
      text:
        `${positive}\n\nRender a photorealistic architectural photograph of this exact building from the supplied 3D massing view. ` +
        'Preserve the exact roofline, storey heights, window and door openings, and massing proportions.',
    },
    { inlineData: { mimeType: 'image/png', data: beauty } },
  ]
  if (edge) parts.push({ inlineData: { mimeType: 'image/png', data: edge } })
  if (inspiration?.data) {
    parts.push({ inlineData: { mimeType: inspiration.mimeType || 'image/jpeg', data: inspiration.data } })
  }
  const r = await fetch(ENDPOINT(key), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts }],
      generationConfig: { responseModalities: ['IMAGE', 'TEXT'] },
    }),
  })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(j?.error?.message || `gemini building error (${r.status})`)
  const part = j?.candidates?.[0]?.content?.parts?.find((p) => p.inlineData)
  if (!part) throw new Error('no image in gemini building response')
  return {
    imageBase64: part.inlineData.data,
    mimeType: part.inlineData.mimeType || 'image/png',
    meta: { provider: 'gemini', ...(params?.seed !== undefined ? { seed: params.seed } : {}) },
  }
}

export async function generateVillaView({beauty,otherBeauty,positive,signal}) {
  if(!KEY())throw new Error('Gemini is not configured')
  const r=await fetch(ENDPOINT(KEY()),{method:'POST',signal,headers:{'content-type':'application/json'},
    body:JSON.stringify({contents:[{parts:[{text:positive},...[beauty,otherBeauty].map(data=>({inlineData:{mimeType:'image/png',data}}))]}],
      generationConfig:{responseModalities:['IMAGE','TEXT']}})})
  const j=await r.json();if(!r.ok)throw new Error('Gemini generation unavailable')
  const images=j?.candidates?.[0]?.content?.parts?.filter(p=>p.inlineData)??[]
  if(images.length!==1)throw new Error('Expected one image per view')
  return {imageBase64:images[0].inlineData.data,mimeType:images[0].inlineData.mimeType}
}

const TEXT_MODEL = () => process.env.GEMINI_TEXT_MODEL || 'gemini-3.5-flash-lite'
const TEXT_ENDPOINT = (key) =>
  `https://generativelanguage.googleapis.com/v1beta/models/${TEXT_MODEL()}:generateContent?key=${key}`

export async function answerWalkthroughWithGemini({ question, context, language = 'en', signal }) {
  const key = KEY()
  if (!key) throw new Error('Gemini is not configured')
  const langLabel = language === 'hi' ? 'Hindi' : language === 'mr' ? 'Marathi' : 'English'
  const systemText = [
    'You are the BrickPilot architectural walkthrough guide.',
    'Answer ONLY from the provided house model context JSON. Do not invent dimensions or rooms.',
    `Reply concisely in ${langLabel} (2-4 sentences).`,
    `Context: ${JSON.stringify(context)}`,
  ].join('\n')

  const r = await fetch(TEXT_ENDPOINT(key), {
    method: 'POST',
    signal,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemText }] },
      contents: [{ role: 'user', parts: [{ text: question }] }],
      generationConfig: { temperature: 0.3, maxOutputTokens: 320 },
    }),
  })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(j?.error?.message || `Gemini walkthrough error (${r.status})`)
  const text = j?.candidates?.[0]?.content?.parts?.map((p) => p?.text || '').join('').trim()
  if (!text) throw new Error('Empty walkthrough response from Gemini')
  return text
}

export async function analyzeInspirationWithGemini({ imageBase64, mimeType, prompt, signal }) {
  const key = KEY()
  if (!key) throw new Error('Gemini is not configured')
  const r = await fetch(TEXT_ENDPOINT(key), {
    method: 'POST',
    signal,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          role: 'user',
          parts: [
            { text: prompt },
            { inlineData: { mimeType, data: imageBase64 } },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.2,
        responseMimeType: 'application/json',
      },
    }),
  })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(j?.error?.message || `Gemini inspiration error (${r.status})`)
  const raw = j?.candidates?.[0]?.content?.parts?.map((p) => p?.text || '').join('').trim()
  if (!raw) throw new Error('Empty inspiration response from Gemini')
  try {
    return JSON.parse(raw)
  } catch {
    const match = raw.match(/\{[\s\S]*\}/)
    if (!match) throw new Error('Invalid JSON in Gemini inspiration response')
    return JSON.parse(match[0])
  }
}
