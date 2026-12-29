// Phaser 3 adapter. No engine dependency during asset processing.
import {sample} from './motion.mjs'
export function preloadFighter(scene,baseURL,data){
 for(const p of data.pages)if(!scene.textures.exists(p.texture))scene.load.atlas(p.texture,baseURL+'/'+data.id+'/'+p.file,baseURL+'/'+data.id+'/'+p.hash)
}
export function displayPose(sprite,data,key,x,feetY,dir=1,lift=0,worldScale=1){
 let f=data.frames[key]
 if(!f)throw new Error(data.id+' missing frame '+key)
 return sprite.setTexture(data.pages[f.page].texture,key)
 .setOrigin(dir<0?1-f.pivotX/f.w:f.pivotX/f.w,f.pivotY/f.h)
 .setFlipX(dir<0).setScale(f.scale*worldScale).setPosition(x,feetY-lift*worldScale)
}
export function displayAction(sprite,data,action,elapsed,x,feetY,dir,worldScale=1,usePreviewLift=false){
 const s=sample(data,action,elapsed)
 displayPose(sprite,data,s.cell.key,x,feetY,dir,usePreviewLift?s.lift:0,worldScale)
 return s
}
