import type {BuildingModel} from '../buildingModel.ts'
import type {Mass} from './model.ts'
import {rectUnionBBox, rectUnionEdges} from '../../geometry.ts'
import {subtractCourtyard} from './transforms.ts'

export const COASTAL_ROOF_REVISION='coastal-tiled-hip-v2'
const EAVE_MM=630
const PITCH_DEG=34
const THICKNESS_MM=135

/** The bearing volumes use the existing core rules. The pitched weather skin
 * spans the internal stair and shaft at roof level, and keeps the court open. */
export function coastalRoof(building:BuildingModel,enclosed:Mass[]){
 const top=building.floors.at(-1)!
 const hosts=enclosed.filter(m=>m.sourceFloorId===top.id&&m.usage==='enclosed')
 const envelope=building.plot.buildable
 const footprint=top.footprint
 const extendsTo=footprint.map(r=>{
  const x=Math.max(envelope.x,r.x-EAVE_MM),y=Math.max(envelope.y,r.y-EAVE_MM)
  const right=Math.min(envelope.x+envelope.w,r.x+r.w+EAVE_MM)
  const bottom=Math.min(envelope.y+envelope.h,r.y+r.h+EAVE_MM)
  return {x,y,w:right-x,h:bottom-y}
 })
 const bounds=rectUnionBBox(extendsTo)
 const elevationMm=top.elevationMm+top.heightMm
 const heightMm=Math.min(3100,Math.ceil(Math.min(bounds.w,bounds.h)/2*Math.tan(PITCH_DEG*Math.PI/180))+THICKNESS_MM)
 const holes=top.courtyard?[top.courtyard]:[]
 const sourceRoomIds=[...new Set(hosts.flatMap(m=>m.sourceRoomIds))].sort()
 const makeMasses=(areas:typeof footprint,id:string):Mass[]=>areas.map((r,index)=>({
  ...hosts[0],id:id+index,x:r.x,y:r.y,width:r.w,depth:r.h,rotation:0,
  height:heightMm,elevation:elevationMm,usage:'roof',role:'upperVolume',parentId:null,shell:true,sourceRoomIds,
 }))
 const openings=[...holes,...building.shafts.filter(s=>s.floorId===top.id).map(s=>s.rect),
  ...building.stairs.filter(s=>s.floorId===top.id).map(s=>s.rect)]
 const masses=openings.reduce(subtractCourtyard,makeMasses(footprint,'coastal-bearing-'))
  .filter(m=>Math.min(m.width,m.depth)>=250)
 const regions=holes.reduce(subtractCourtyard,makeMasses(extendsTo,'coastal-surface-'))
  .map(m=>({x:m.x,y:m.y,w:m.width,h:m.depth}))
 return {masses,model:{revision:COASTAL_ROOF_REVISION,bounds,regions,holes,wallEdges:rectUnionEdges(footprint,top.courtyard),
  elevationMm,heightMm,thicknessMm:THICKNESS_MM,pitchDeg:PITCH_DEG,sourceFloorId:top.id,massIds:masses.map(m=>m.id)}}
}
