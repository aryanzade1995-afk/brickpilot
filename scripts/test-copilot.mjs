import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { registerHooks } from 'node:module'
import test from 'node:test'
import assert from 'node:assert/strict'

registerHooks({
  resolve(specifier, context, next) {
    return specifier.startsWith('@/')
      ? { url: new URL('../src/' + specifier.slice(2), import.meta.url).href, shortCircuit: true }
      : next(specifier, context)
  },
})

const {
  BRIEF_QUESTIONS,
  getConfirmForCharacter,
  getPromptForCharacter,
  getQuestionForLocation,
  getWorkspacePrompt,
  getWorkspacePromptForCharacter,
  pickRandomVariation,
  resolveNextQuestionIndex,
} = await import('../src/lib/copilot/questionBank.ts')
const { executeCopilotActions } = await import('../src/lib/copilot/actionExecutor.ts')
const {
  CHARACTERS,
  CHARACTER_ROSTER,
  pickPreferredFemaleVoice,
  pickPreferredVoice,
  resolveCompanionState,
  useCopilotUi,
} = await import('../src/lib/copilot/persona.ts')
const { extractEmotion, resolveServerCharacter } = await import('../server/copilot.mjs')
const { useStudio } = await import('../src/state/studio.ts')

test('pickRandomVariation never repeats the immediately previous prompt', () => {
  const variants = ['A', 'B', 'C', 'D', 'E']
  let prev = 'A'
  for (let i = 0; i < 20; i++) {
    const next = pickRandomVariation(variants, prev)
    assert.notEqual(next, prev)
    prev = next
  }
})

test('getQuestionForLocation resolves Brief steps and Workspace prompts', () => {
  const q0 = getQuestionForLocation('/workspace', 0, 0)
  assert.equal(q0?.id, 'project-name')
  assert.ok((q0?.prompts.length ?? 0) >= 5)

  const qVastu = getQuestionForLocation('/workspace', 2, 1)
  assert.equal(qVastu?.id, 'lifestyle-vastu')

  const solarPrompt = getWorkspacePrompt('/workspace/finishes')
  assert.ok(solarPrompt.length > 10)
  assert.ok(BRIEF_QUESTIONS.length >= 9)
})

test('executeCopilotActions updates studio brief and navigates cleanly', () => {
  let currentStep = 0
  let currentSub = 0
  let navigatedTo = ''

  const labels = executeCopilotActions(
    [
      { name: 'set_project_name', args: { name: 'Patil Villa' } },
      { name: 'set_plot_size', args: { guntha: 2 } },
      { name: 'set_road_edges', args: { edges: ['E'] } },
      { name: 'set_levels', args: { storeys: 2, plinthM: 3.2 } },
      { name: 'set_household', args: { adults: 2, seniors: 1, stepFree: true, guests: 'frequent' } },
      { name: 'set_entry', args: { primarySide: 'E', design: 'indian-carved', mainDoorWidth: 1600, ramp: true } },
      { name: 'set_solar', args: { intention: 'install-now', capacityKwp: 5 } },
      { name: 'set_style', args: { character: 'modern-box' } },
      { name: 'advance_brief_step', args: { direction: 'next' } },
      { name: 'navigate_workspace', args: { path: '/workspace/directions' } },
    ],
    {
      pathname: '/workspace',
      step: currentStep,
      sub: currentSub,
      setBriefStep: (s, sub = 0) => {
        currentStep = s
        currentSub = sub
      },
      navigate: (to) => {
        navigatedTo = to
      },
    },
  )

  const brief = useStudio.getState().brief
  assert.equal(brief.project.name, 'Patil Villa')
  assert.deepEqual(brief.site.roadEdges, ['E'])
  assert.equal(brief.levels.storeys, 2)
  assert.equal(brief.levels.floorToFloor, 3.2)
  assert.equal(brief.spaces.stepFree, true)
  assert.equal(brief.household.guests, 'frequent')
  assert.equal(brief.entry.primarySide, 'E')
  assert.equal(brief.entry.design, 'indian-carved')
  assert.equal(brief.entry.mainDoorWidth, 1600)
  assert.equal(brief.solar.intention, 'install-now')
  assert.equal(brief.solar.inputs.request.kind, 'capacity')
  assert.equal(brief.style.character, 'modern-box')
  assert.equal(navigatedTo, '/workspace/directions')
  assert.ok(labels.length >= 6)
})

test('resolveNextQuestionIndex handles intra-step and multi-field voice answers', () => {
  // Starting at project-name (0), answering plot-size jumps past project-name & plot-size -> road-direction (2)
  const afterMulti = resolveNextQuestionIndex(
    [{ name: 'set_project_name' }, { name: 'set_plot_size' }],
    0,
  )
  assert.equal(BRIEF_QUESTIONS[afterMulti].id, 'road-direction')

  // Answering road-direction (2) stays on step 1 and moves to facing-climate (3)
  const afterRoad = resolveNextQuestionIndex([{ name: 'set_road_edges' }], 2)
  assert.equal(BRIEF_QUESTIONS[afterRoad].id, 'facing-climate')

  // Explicit next advances by 1
  const afterNext = resolveNextQuestionIndex(
    [{ name: 'advance_brief_step', args: { direction: 'next' } }],
    3,
  )
  assert.equal(BRIEF_QUESTIONS[afterNext].id, 'family-household')
})

test('All characters have distinct voices, expression metadata, and backed sprite assets', () => {
  assert.equal(resolveCompanionState({ listening: true, busy: true, speaking: true, emotion: 'excited', justConfirmed: true }), 'listening')
  assert.equal(resolveCompanionState({ listening: false, busy: true, speaking: true, emotion: 'excited', justConfirmed: true }), 'thinking')
  assert.equal(resolveCompanionState({ listening: false, busy: false, speaking: true, emotion: 'dramatic', justConfirmed: false }), 'dramatic')
  assert.equal(resolveCompanionState({ listening: false, busy: false, speaking: false, emotion: 'teasing', justConfirmed: true }), 'teasing')
  assert.equal(resolveCompanionState({ listening: false, busy: false, speaking: false, emotion: 'excited', justConfirmed: false }), 'standing')

  for (const slot of CHARACTER_ROSTER) {
    if (!slot.available) continue
    const char = CHARACTERS[slot.id]
    const file = resolve('public', char.fullBodySrc.slice(1))
    assert.ok(existsSync(file), `missing sprite asset ${file}`)
    for (const exprSrc of Object.values(char.expressionSprites || {})) {
      if (!exprSrc) continue
      const exprFile = resolve('public', exprSrc.slice(1))
      assert.ok(existsSync(exprFile), `missing expression sprite asset ${exprFile}`)
    }
  }
  const lloydPrompt = getPromptForCharacter(BRIEF_QUESTIONS[0], 'lloyd')
  assert.ok(lloydPrompt.includes('estate') || lloydPrompt.includes('profit'))
  assert.ok(getConfirmForCharacter(BRIEF_QUESTIONS[0], 'riya').length > 0)
  assert.ok(getWorkspacePromptForCharacter('/workspace/finishes', 'lloyd').toLowerCase().includes('solar'))

  const parsed = extractEmotion('[emotion:dramatic] Wait—four whole Guntha?!')
  assert.equal(parsed.emotion, 'dramatic')
  assert.equal(parsed.replyText, 'Wait—four whole Guntha?!')

  const voices = [
    { lang: 'en-US', name: 'Microsoft David' },
    { lang: 'en-IN', name: 'Microsoft Neerja Online (Natural)' },
    { lang: 'hi-IN', name: 'Microsoft Swara' },
    { lang: 'en-IN', name: 'Microsoft Prabhat Online (Natural)' },
  ]
  assert.equal(pickPreferredFemaleVoice(voices, 'en')?.name, 'Microsoft Neerja Online (Natural)')
  assert.equal(pickPreferredVoice(voices, 'en', 'male')?.name, 'Microsoft Prabhat Online (Natural)')
  assert.equal(pickPreferredFemaleVoice(voices, 'hi')?.name, 'Microsoft Swara')

  const richVoices = [
    { lang: 'en-IN', name: 'Microsoft Neerja Online (Natural)' },
    { lang: 'en-GB', name: 'Microsoft Sonia Online (Natural)' },
    { lang: 'en-GB', name: 'Google UK English Female' },
    { lang: 'en-AU', name: 'Microsoft Natasha Online (Natural)' },
    { lang: 'en-IN', name: 'Microsoft Prabhat Online (Natural)' },
  ]
  const pickedNamed = ['momo', 'riya', 'kiki', 'aria', 'lloyd'].map(
    (id) => pickPreferredVoice(richVoices, 'en', id === 'lloyd' ? 'male' : 'female', id)?.name,
  )
  assert.equal(new Set(pickedNamed).size, 5)

  const genericFemalePool = [
    { lang: 'en-US', name: 'Female Voice A' },
    { lang: 'en-US', name: 'Female Voice B' },
    { lang: 'en-US', name: 'Female Voice C' },
    { lang: 'en-US', name: 'Female Voice D' },
  ]
  const pickedGeneric = ['momo', 'riya', 'kiki', 'aria'].map(
    (id) => pickPreferredVoice(genericFemalePool, 'en', 'female', id)?.name,
  )
  assert.equal(new Set(pickedGeneric).size, 4)

  assert.equal(resolveServerCharacter('momo').name, 'Momo')
  assert.equal(resolveServerCharacter('riya').name, 'Rei-senpai')
  assert.equal(resolveServerCharacter('kiki').name, 'Nemu')
  assert.equal(resolveServerCharacter('aria').name, 'Vivienne')
  assert.equal(resolveServerCharacter('lloyd').name, 'Lloyd Frontera')
  assert.equal(resolveServerCharacter('momo').ttsVoice, 'Zephyr')
  assert.equal(resolveServerCharacter('riya').ttsVoice, 'Erinome')
  assert.equal(resolveServerCharacter('kiki').ttsVoice, 'Leda')
  assert.equal(resolveServerCharacter('aria').ttsVoice, 'Gacrux')
  assert.equal(resolveServerCharacter('lloyd').ttsVoice, 'Fenrir')
  assert.equal(resolveServerCharacter('momo').emotionTags.dramatic, '[gasps]')
  assert.equal(resolveServerCharacter('riya').emotionTags.teasing, '[dry] [chuckle]')
  assert.equal(resolveServerCharacter('kiki').emotionTags.thinking, '[sigh]')
  assert.equal(resolveServerCharacter('aria').emotionTags.teasing, '[playful] [whisper]')
  assert.equal(resolveServerCharacter('lloyd').emotionTags.excited, '[excited] [laughing]')
  assert.equal(resolveServerCharacter('unknown').id, 'momo')
  assert.equal(CHARACTER_ROSTER.length, 5)
  assert.ok(CHARACTER_ROSTER.every((c) => c.available))
  assert.ok(CHARACTERS.riya.reactions.teasing.mark.length > 0)
  assert.ok(CHARACTERS.kiki.reactions.thinking.mark.length > 0)
  assert.ok(CHARACTERS.aria.reactions.teasing.mark.length > 0)
  assert.ok(CHARACTERS.lloyd.reactions.excited.mark.length > 0)
  useCopilotUi.getState().setCharacterId('lloyd')
  assert.equal(useCopilotUi.getState().characterId, 'lloyd')
  useCopilotUi.getState().setCharacterId('kiki')
  assert.equal(useCopilotUi.getState().characterId, 'kiki')
  useCopilotUi.getState().setCharacterId('aria')
  assert.equal(useCopilotUi.getState().characterId, 'aria')
  useCopilotUi.getState().setCharacterId('riya')
  assert.equal(useCopilotUi.getState().characterId, 'riya')
  useCopilotUi.getState().setCharacterId('momo')
  useCopilotUi.getState().setOpen(true)
  assert.equal(useCopilotUi.getState().open, true)
  useCopilotUi.getState().setOpen(false)
})
