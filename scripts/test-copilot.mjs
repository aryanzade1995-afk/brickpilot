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
  getQuestionForLocation,
  getWorkspacePrompt,
  pickRandomVariation,
} = await import('../src/lib/copilot/questionBank.ts')
const { executeCopilotActions } = await import('../src/lib/copilot/actionExecutor.ts')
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
      { name: 'set_levels', args: { storeys: 2, plinthM: 2 } },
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
  assert.equal(brief.levels.plinthHeightM, 2)
  assert.equal(brief.style.character, 'modern-box')
  assert.equal(currentStep, 1)
  assert.equal(navigatedTo, '/workspace/directions')
  assert.ok(labels.length >= 6)
})
