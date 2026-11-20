import { useEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { MathUtils, PerspectiveCamera } from 'three'
import type { OrbitControls } from 'three-stdlib'

export const MASSING_ORBIT_MOTION = {
  enableDamping: true,
  dampingFactor: 0.13,
  rotateSpeed: 0.8,
  panSpeed: 0.85,
  zoomSpeed: 0.85,
} as const

/** Match dolly travel to the wheel delta and let OrbitControls own the camera. */
export function SmoothMassingZoom() {
  const orbit = useThree(s => s.controls) as OrbitControls | null
  const canvas = useThree(s => s.gl.domElement)
  const invalidate = useThree(s => s.invalidate)
  const zoom = useRef<{ target: number; lastDistance: number } | null>(null)

  useEffect(() => {
    if (!orbit || !(orbit.object instanceof PerspectiveCamera)) return
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const cancel = () => { zoom.current = null }
    const onWheel = (event: WheelEvent) => {
      if (!orbit.enabled || !orbit.enableZoom || event.defaultPrevented) return
      // OrbitControls' wheel handler uses the sign alone, so even a fraction
      // of a pixel from a trackpad counts as a whole wheel notch.
      event.stopImmediatePropagation()
      if (!event.deltaY || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return

      const scale = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? canvas.clientHeight : 1
      const delta = MathUtils.clamp(event.deltaY * scale, -240, 240)
      const distance = orbit.getDistance()
      if (!(distance > 0)) return
      const pending = zoom.current
      // Reversing direction takes effect immediately, even mid-animation.
      const continuing = pending && (pending.target - distance) * delta > 0
      const from = continuing ? pending.target : distance
      const target = MathUtils.clamp(from * Math.exp(delta * 0.00085), orbit.minDistance, orbit.maxDistance)
      if (Math.abs(target - distance) < distance * 1e-6) {
        if (event.ctrlKey) event.preventDefault()
        cancel()
        return
      }
      event.preventDefault()
      if (reducedMotion.matches) {
        cancel()
        orbit.dollyIn(target / distance)
      } else {
        zoom.current = { target, lastDistance: distance }
        invalidate()
      }
    }
    canvas.addEventListener('wheel', onWheel, { capture: true, passive: false })
    orbit.addEventListener('start', cancel)
    return () => {
      canvas.removeEventListener('wheel', onWheel, true)
      orbit.removeEventListener('start', cancel)
      cancel()
    }
  }, [canvas, orbit, invalidate])

  useFrame((_, delta) => {
    const pending = zoom.current
    if (!orbit || !pending) return
    const distance = orbit.getDistance()
    // A saved camera preset or a new view may have moved the camera meanwhile.
    if (!orbit.enabled || !orbit.enableZoom || Math.abs(distance - pending.lastDistance) > distance * 0.0001) {
      zoom.current = null
      return
    }
    const target = MathUtils.clamp(pending.target, orbit.minDistance, orbit.maxDistance)
    const next = MathUtils.damp(distance, target, 22, Math.min(delta, 0.025))
    const done = Math.abs(target - next) < target * 0.0008
    orbit.dollyIn((done ? target : next) / distance)
    if (done) zoom.current = null
    else {
      pending.lastDistance = orbit.getDistance()
      invalidate()
    }
  }, -2)

  return null
}
