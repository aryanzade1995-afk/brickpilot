import type {RaytraceQuality} from './raytraceScene.ts'

/** Adaptive modes budget physical pixels; Photo retains the native buffer. */
export function raytraceRenderScale(quality:RaytraceQuality,width:number,height:number,dpr:number,gpu:string){
 if(quality==='photo'||![width,height,dpr].every(v=>Number.isFinite(v)&&v>0))return 1
 const discrete=/nvidia|radeon|\bamd\b/i.test(gpu)
 const pixels=quality==='balanced'?(discrete?1_600_000:900_000):(discrete?2_400_000:1_600_000)
 return Math.min(1,Math.sqrt(pixels/(width*height*dpr*dpr)))
}

/** Trace every tile, but only denoise/display at 6 Hz and on the final sample. */
export function presentRaytrace(now:number,last:number,samples:number,target:number){
 return samples>=target||now-last>=160
}

export const MASSING_TARGET_FPS = 60

export function massingRasterBudget(width:number,height:number,nativeDpr:number){
 const max=Math.min(1,nativeDpr),min=Math.min(.4,max)
 const start=Math.max(min,Math.min(max,Math.sqrt(1_250_000/Math.max(1,width*height))))
 return {min,max,start}
}

export function adaptMassingRaster(fps:number,ratio:number,good:number,{min,max}:ReturnType<typeof massingRasterBudget>){
 if(fps<57){
  const next=ratio*Math.sqrt(Math.max(1,fps)/MASSING_TARGET_FPS)
  return {ratio:Math.max(min,Math.min(ratio-.05,next)),good:0}
 }
 if(fps>=59.5&&good>=3)return {ratio:Math.min(max,ratio+.05),good:0}
 return {ratio,good:fps>=59.5?good+1:0}
}
