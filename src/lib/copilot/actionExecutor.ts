import { useStudio } from '@/state/studio.ts'
import { useLanguage, type Language } from '@/lib/i18n/index.ts'
import type { Character, Climate, Direction, Vastu } from '@/lib/model/brief.ts'

export interface CopilotAction {
  name: string
  args: Record<string, unknown>
}

export interface ExecutionContext {
  pathname: string
  step: number
  sub: number
  setBriefStep: (step: number, sub?: number) => void
  navigate: (to: string) => void
}

const SQM_PER_GUNTHA = 101.17141

export function executeCopilotActions(actions: CopilotAction[], ctx: ExecutionContext): string[] {
  const executedLabels: string[] = []
  const edit = useStudio.getState().edit

  for (const action of actions) {
    const args = action.args || {}
    switch (action.name) {
      case 'set_project_name': {
        const name = String(args.name || '').trim()
        if (name) {
          edit((b) => {
            b.project.name = name
          })
          executedLabels.push(`Project: ${name}`)
        }
        break
      }

      case 'set_plot_size': {
        const guntha = typeof args.guntha === 'number' && Number.isFinite(args.guntha) ? args.guntha : null
        const w = typeof args.widthM === 'number' && Number.isFinite(args.widthM) ? args.widthM : null
        const d = typeof args.depthM === 'number' && Number.isFinite(args.depthM) ? args.depthM : null
        if (w && d) {
          const width = Math.max(6, Math.min(80, Math.round(w * 2) / 2))
          const depth = Math.max(6, Math.min(80, Math.round(d * 2) / 2))
          edit((b) => {
            b.site.plotWidth = width
            b.site.plotDepth = depth
          })
          const g = ((width * depth) / SQM_PER_GUNTHA).toFixed(2)
          executedLabels.push(`Plot: ${width} × ${depth} m (${g} G)`)
        } else if (guntha && guntha > 0) {
          const area = Math.max(36, Math.min(6400, guntha * SQM_PER_GUNTHA))
          const depth = Math.max(6, Math.min(80, Math.round(Math.sqrt(area) * 2) / 2))
          const width = Math.max(6, Math.min(80, Math.round((area / depth) * 2) / 2))
          edit((b) => {
            b.site.plotWidth = width
            b.site.plotDepth = depth
          })
          executedLabels.push(`Plot: ${guntha.toFixed(2)} Guntha (${width} × ${depth} m)`)
        }
        break
      }

      case 'set_road_edges': {
        const raw = Array.isArray(args.edges) ? args.edges : []
        const valid = raw.filter((e): e is Direction => ['N', 'E', 'S', 'W'].includes(String(e)))
        if (valid.length) {
          edit((b) => {
            b.site.roadEdges = valid
          })
          executedLabels.push(`Road: ${valid.join(', ')}`)
        }
        break
      }

      case 'set_facing': {
        const facing = String(args.facing || '')
        if (['N', 'E', 'S', 'W'].includes(facing)) {
          edit((b) => {
            b.site.facing = facing as Direction
          })
          executedLabels.push(`Facing: ${facing}`)
        }
        break
      }

      case 'set_climate': {
        const climate = String(args.climate || '')
        if (['unknown', 'hot-dry', 'warm-humid', 'composite', 'temperate', 'cold'].includes(climate)) {
          edit((b) => {
            b.site.climate = climate as Climate
          })
          executedLabels.push(`Climate: ${climate}`)
        }
        break
      }

      case 'set_vastu': {
        const vastu = String(args.vastu || '')
        if (['none', 'balanced', 'strict'].includes(vastu)) {
          edit((b) => {
            b.lifestyle.vastu = vastu as Vastu
          })
          executedLabels.push(`Vastu: ${vastu}`)
        }
        break
      }

      case 'set_levels': {
        const storeys = typeof args.storeys === 'number' ? Math.max(1, Math.min(3, Math.round(args.storeys))) : null
        const plinthM = typeof args.plinthM === 'number' ? Math.max(0.3, Math.min(3.5, args.plinthM)) : null
        edit((b) => {
          if (storeys) b.levels.storeys = storeys
          if (plinthM) b.levels.plinthHeightM = plinthM
        })
        if (storeys) executedLabels.push(`Floors: ${storeys}`)
        if (plinthM) executedLabels.push(`Plinth: ${plinthM} m`)
        break
      }

      case 'set_rooms': {
        edit((b) => {
          if (typeof args.bedroomsWithBath === 'number') b.rooms.bedroomsWithBath = Math.max(0, Math.min(8, Math.round(args.bedroomsWithBath)))
          if (typeof args.bedroomsNoBath === 'number') b.rooms.bedroomsNoBath = Math.max(0, Math.min(8, Math.round(args.bedroomsNoBath)))
          if (typeof args.sharedBaths === 'number') b.rooms.sharedBaths = Math.max(0, Math.min(8, Math.round(args.sharedBaths)))
          if (typeof args.studies === 'number') b.rooms.studies = Math.max(0, Math.min(4, Math.round(args.studies)))
          if (typeof args.pooja === 'boolean') b.rooms.pooja.present = args.pooja
          if (typeof args.parking === 'boolean') b.rooms.parking = args.parking
        })
        executedLabels.push('Rooms updated')
        break
      }

      case 'set_style': {
        const char = String(args.character || '')
        if (['modern-box', 'contemporary-indian', 'courtyard-indian', 'coastal-bungalow', 'tropical-beach-villa'].includes(char)) {
          edit((b) => {
            b.style.character = char as Character
          })
          executedLabels.push(`Style: ${char}`)
        }
        break
      }

      case 'advance_brief_step': {
        const dir = String(args.direction || 'next')
        if (ctx.pathname === '/workspace') {
          if (dir === 'back') {
            if (ctx.step === 2 && ctx.sub > 0) ctx.setBriefStep(2, 0)
            else if (ctx.step > 0) ctx.setBriefStep(ctx.step - 1, 0)
            executedLabels.push('Previous step')
          } else if (dir === 'generate' || ctx.step >= 7) {
            ctx.navigate('/workspace/directions')
            executedLabels.push('Opened Directions')
          } else {
            if (ctx.step === 2 && ctx.sub === 0) ctx.setBriefStep(2, 1)
            else ctx.setBriefStep(Math.min(7, ctx.step + 1), 0)
            executedLabels.push('Next step')
          }
        }
        break
      }

      case 'navigate_workspace': {
        const path = String(args.path || '')
        if (path.startsWith('/workspace')) {
          ctx.navigate(path)
          executedLabels.push(`Opened ${path.replace('/workspace', '').replace('/', '') || 'Brief'}`)
        }
        break
      }

      case 'switch_language': {
        const lang = String(args.language || '')
        if (['en', 'hi', 'mr'].includes(lang)) {
          useLanguage.getState().setLanguage(lang as Language)
          executedLabels.push(`Language: ${lang.toUpperCase()}`)
        }
        break
      }
    }
  }

  return executedLabels
}
