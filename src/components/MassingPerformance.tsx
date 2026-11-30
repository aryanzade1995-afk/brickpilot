/* eslint-disable react/immutability -- Owns Three shadow-map and drawing-buffer settings. */
import { useEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { useProgress } from '@react-three/drei'
import type { OrbitControls } from 'three-stdlib'
import { adaptMassingRaster, massingRasterBudget, MASSING_TARGET_FPS } from '@/lib/three/raytracePerformance.ts'

export type MassingMetrics = { fps: number; dpr: number; gpu: string }

export function MassingPerformance({ traffic, revision, golden, onMetrics }: {
  traffic: boolean; revision?: string; golden: boolean; onMetrics?: (value: MassingMetrics) => void
}) {
  const gl = useThree(s => s.gl)
  const controls = useThree(s => s.controls)
  const scene = useThree(s => s.scene)
  const invalidate = useThree(s => s.invalidate)
  const nativeDpr = useThree(s => s.viewport.dpr)
  const { width, height } = useThree(s => s.size)
  const loading = useProgress(s => s.active)
  const movement = useRef({ lastChange: -Infinity, dragging: false })
  const sample = useRef({ active: false, elapsed: 0, frames: 0, ratio: 0, good: 0, shadowAt: -Infinity })
  const gpu = useRef('Browser GPU')

  useEffect(() => {
    const previous = gl.shadowMap.autoUpdate
    const context = gl.getContext()
    const info = context.getExtension('WEBGL_debug_renderer_info')
    if (info) gpu.current = String(context.getParameter(info.UNMASKED_RENDERER_WEBGL))
    gl.shadowMap.autoUpdate = false
    return () => {
      gl.shadowMap.autoUpdate = previous
      gl.shadowMap.needsUpdate = true
      delete scene.userData.massingMotion
    }
  }, [gl, scene])

  useEffect(() => {
    sample.current.shadowAt = -Infinity
    gl.shadowMap.needsUpdate = true
    invalidate()
  }, [gl, traffic, revision, golden, loading, invalidate])

  useEffect(() => {
    Object.assign(sample.current, { ratio: 0, elapsed: 0, frames: 0, good: 0 })
    invalidate()
    return () => { if (gl.getPixelRatio() !== nativeDpr) gl.setPixelRatio(nativeDpr) }
  }, [gl, width, height, nativeDpr, invalidate])

  useEffect(() => {
    const orbit = controls as OrbitControls | undefined
    const canvas = gl.domElement
    const tabIndex = canvas.getAttribute('tabindex'), label = canvas.getAttribute('aria-label')
    canvas.tabIndex = 0
    canvas.setAttribute('aria-label', 'Interactive house model')
    orbit?.listenToKeyEvents(canvas)
    const change = () => { movement.current.lastChange = performance.now(); invalidate() }
    const start = () => { movement.current.dragging = true; change() }
    const end = () => { movement.current.dragging = false; change() }
    orbit?.addEventListener('start', start)
    orbit?.addEventListener('change', change)
    orbit?.addEventListener('end', end)
    return () => {
      orbit?.removeEventListener('start', start)
      orbit?.removeEventListener('change', change)
      orbit?.removeEventListener('end', end)
      orbit?.stopListenToKeyEvents()
      movement.current = { lastChange: -Infinity, dragging: false }
      if (tabIndex === null) canvas.removeAttribute('tabindex'); else canvas.setAttribute('tabindex', tabIndex)
      if (label === null) canvas.removeAttribute('aria-label'); else canvas.setAttribute('aria-label', label)
    }
  }, [gl, controls, invalidate])

  // Run after OrbitControls and before drawing or advancing the ray tracer.
  useFrame((_, delta) => {
    const now = performance.now(), data = sample.current, input = movement.current
    const interacting = input.dragging || now - input.lastChange < 180
    const active = !document.hidden && (traffic || interacting)
    scene.userData.massingMotion = active
    const budget = massingRasterBudget(width, height, nativeDpr)
    if (!active || !data.active) {
      data.elapsed = 0
      data.frames = 0
      data.good = 0
    } else if (delta > 0) {
      data.frames++
      data.elapsed += delta
      if (data.elapsed >= .45) {
        const fps = data.frames / data.elapsed
        Object.assign(data, adaptMassingRaster(fps, data.ratio || budget.start, data.good, budget))
        onMetrics?.({ fps: Math.round(fps), dpr: +data.ratio.toFixed(2), gpu: gpu.current })
        data.frames = 0
        data.elapsed = 0
      }
    }
    data.active = active
    if (active && !data.ratio) data.ratio = budget.start
    // Set the buffer directly. R3F retains the native viewport DPR for resize and fit.
    const desired = active ? data.ratio : nativeDpr
    if (desired > 0 && Math.abs(gl.getPixelRatio() - desired) > .001) gl.setPixelRatio(desired)
    // Moving cars retain sunlight and crossing shadows. Shadow updates occur
    // less often than the 60 Hz raster loop that carries the actual motion.
    if (traffic && now - data.shadowAt >= 1000 / (MASSING_TARGET_FPS / 3)) {
      gl.shadowMap.needsUpdate = true
      data.shadowAt = now
    }
    if (interacting && !document.hidden) invalidate()
  }, -.5)
  return null
}
