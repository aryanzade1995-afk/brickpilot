import { availableParallelism } from 'node:os'
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { generateAlternativeDesign } from '../src/lib/engine/generateAlternativeDesign.ts'
import { createFinishAssignments } from '../src/lib/cost/finishAssignments.ts'
import { writeAtomicJson } from './atomic-json.mjs'
import { runBlender } from './blender-process.mjs'
import { directionRenderOptions } from './direction-render-profile.mjs'
import { WALKTHROUGH_ACCESS_REVISION } from '../src/lib/walkthrough/access.ts'
import { evaluateRealizedVilla } from './villa-shape.mjs'

/** Runs a single exact Directions preview job and persists status + manifest files. */
export async function runDirectionImageJob(directory, onEvent) {
  const dir = resolve(directory)
  const progress = {
    id: dir.split(/[\\/]/).at(-1),
    directory: dir,
    mode: 'direction-image',
    workerPid: process.pid,
    debug: [],
  }
  const emit = async (event) => {
    Object.assign(progress, event)
    await writeAtomicJson(resolve(dir, 'status.json'), progress)
    await onEvent?.(event)
  }

  try {
    const request = JSON.parse(await readFile(resolve(dir, 'request.json'), 'utf8'))
    if (request.exact !== true || request.directionPreview !== true || request.quality !== 'preview') {
      throw new Error('An exact Directions preview is required')
    }
    const payload = {
      ...generateAlternativeDesign(request.plan, request.seed),
      specifications: createFinishAssignments(request.plan),
    }
    const stage = resolve(dir, 'candidates', String(request.seed))
    const name = `villa_${request.seed}`
    await mkdir(stage, { recursive: true })
    const input = resolve(stage, 'input.json')
    await writeFile(input, JSON.stringify(payload))
    progress.seed = request.seed
    await emit({ status: 'generating', phase: 'Rendering the checked villa view', progress: 20, seed: request.seed })

    await runBlender(
      ['--input', input, '--out-dir', stage, '--name', name, '--production-names', '--quality', 'preview', ...directionRenderOptions(request), '--direction-image', '--render'],
      resolve(dir, 'blender.log'),
      undefined,
      Math.max(1, Math.floor(availableParallelism() / 4)),
    )

    const manifest = JSON.parse(await readFile(resolve(stage, `${name}.json`), 'utf8'))
    if (manifest.planId !== payload.buildingModel.planId || manifest.seed !== request.seed) {
      throw new Error('Direction identity changed')
    }
    const gate = evaluateRealizedVilla(payload, manifest.realizedGeometry, [], 1)
    if (!gate.accepted) throw new Error(gate.reason)

    const image = {
      seed: request.seed,
      planId: manifest.planId,
      finishSignature: payload.specifications.signature,
      quality: 'preview',
      file: `${name}_hero.png`,
      render: manifest.visualization.render,
    }
    await writeFile(resolve(dir, 'direction-image.json'), JSON.stringify(image))
    const files = [image.file, `${name}.glb`, `${name}.blend`]
    const available = await Promise.all(files.map(async (file) => (await stat(resolve(stage, file)).catch(() => null))?.size))
    if (!available[0]) throw new Error('The preview image is missing')
    // Older remote workers may return only the image. Keep those results usable
    // until the worker is upgraded to export the model in the same invocation.
    const result = available.every(Boolean) ? {
      seed: request.seed, requestedSeed: request.seed, planId: manifest.planId,
      finishSignature: image.finishSignature, quality: 'preview', files, directory: stage,
      geometryRevision: WALKTHROUGH_ACCESS_REVISION, roofRevision: payload.coastalRoof?.revision,
      facadeConfiguration: payload.facadeDesign?.configuration, facadeSignature: payload.facadeDesign?.signature,
      family: payload.massingModel.family, hero: payload.shapeFingerprint.heroFeature,
      roofline: payload.shapeFingerprint.rooflineType, warnings: manifest.warnings ?? [],
      shapeFingerprint: payload.shapeFingerprint, realizedGeometry: manifest.realizedGeometry,
    } : undefined
    if (result) await writeAtomicJson(resolve(dir, 'accepted.json'), result)
    await emit({ status: 'complete', phase: 'Ready', progress: 100, directionImage: image, result })
    return progress
  } catch (error) {
    await emit({ status: 'failed', phase: 'Preview stopped', error: error.message })
    throw error
  }
}
