import { useEffect, useMemo, useState } from 'react'
import { useThree } from '@react-three/fiber'
import type { Group } from 'three'
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js'
import type { Design } from '@/lib/engine/types.ts'
import { createWalkthroughSource, walkthroughRoomKey } from '@/lib/walkthrough/source.ts'
import { buildWalkthroughScene } from '@/lib/walkthrough/scene.ts'
import { prepareWalkthroughAppearance, prepareWalkthroughGeometry } from '@/lib/walkthrough/delivery.ts'
import { buildWalkthroughAppearanceGroup } from '@/lib/three/walkthroughAppearance.ts'
import { disposeWalkthroughAsset } from '@/lib/three/loadWalkthroughAsset.ts'

RectAreaLightUniformsLib.init()

/** Furnished rooms use the original house coordinates. */
export default function MassingRoomLife({ design, golden, onReady }: { design: Design; golden: boolean; onReady: () => void }) {
  const data = useMemo(() => {
    try {
      const source = createWalkthroughSource(design, { hardChecksPass: true }, { style: 'modern', lighting: 'warm', furnitureDensity: 'medium' })
      const selected = source.building.rooms.filter(room => !room.outdoor && /living|lounge|dining|bedroom/i.test(room.name)).slice(0, 6)
      const keys = new Set(selected.map(room => walkthroughRoomKey(room.floorId, room.id)))
      const geometry = prepareWalkthroughGeometry(buildWalkthroughScene(source.building, { hardChecksPass: true }))
      const appearance = prepareWalkthroughAppearance(design, source, geometry)
      return {
        app: {
          ...appearance,
          skins: [],
          furniture: appearance.furniture.filter(piece => piece.roomId && keys.has(piece.roomId)),
          models: appearance.models?.filter(model => keys.has(model.roomId)),
        },
        lights: selected.map(room => {
          const floor = source.building.floors.find(item => item.id === room.floorId)!
          return {
            id: walkthroughRoomKey(room.floorId, room.id),
            position: [(room.rect.x + room.rect.w / 2) / 1000, (floor.elevationMm + floor.heightMm) / 1000 - .3, -(room.rect.y + room.rect.h / 2) / 1000] as [number, number, number],
          }
        }),
      }
    } catch {
      // A room furnishing preview can be unavailable for an otherwise valid exterior.
      return null
    }
  }, [design])
  const [ready, setReady] = useState<{ data: NonNullable<typeof data>; root: Group | null } | null>(null)
  const invalidate = useThree(s => s.invalidate)
  useEffect(() => {
    if (!data) return
    let active = true, owned: Group | undefined
    void buildWalkthroughAppearanceGroup(data.app, () => active).then(root => {
      if (!active) { disposeWalkthroughAsset(root); return }
      owned = root
      setReady({ data, root })
    }).catch(() => { if (active) setReady({ data, root: null }) })
    return () => { active = false; if (owned) disposeWalkthroughAsset(owned) }
  }, [data])
  useEffect(() => {
    if (!data || ready?.data === data) { onReady(); invalidate() }
  }, [ready, data, onReady, invalidate])
  return <group name="Photographic_room_life" userData={{ presentation_only: true }}>
    {ready?.data === data && ready.root && <primitive object={ready.root} dispose={null} />}
    {data?.lights.map(light => <rectAreaLight key={light.id} name="Photo_room_light" userData={{ photographicLight: true }} position={light.position} rotation={[-Math.PI / 2, 0, 0]} width={.65} height={.65} intensity={golden ? 150 : 20} color="#ffcf99" />)}
  </group>
}
