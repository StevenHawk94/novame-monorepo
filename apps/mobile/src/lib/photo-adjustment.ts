/** Shared crop coordinates are in the rotated original-image plane. Negative
 * origins intentionally represent the user-approved cream letterbox. */
export type PhotoAdjustment={originX:number;originY:number;width:number;height:number;rotation?:number};
export const PHOTO_LETTERBOX='#FFF8EE';
export function adjustedPhotoGeometry(width:number,height:number,viewWidth:number,viewHeight:number,zoom:number,x=0,y=0,rotation=0){
 'worklet';
 const turn=((rotation%360)+360)%360,sw=turn===90||turn===270?height:width,sh=turn===90||turn===270?width:height;
 const cover=Math.max(viewWidth/sw,viewHeight/sh),contain=Math.min(viewWidth/sw,viewHeight/sh);
 const minimum=Math.min(.25,contain/cover),z=Math.max(minimum,Math.min(4,zoom)),scale=cover*z;
 // Leave at least a small intersection; no accidental completely empty save.
 const limitX=Math.max(0,(sw*scale+viewWidth)/2-Math.min(viewWidth,sw*scale)*.12);
 const limitY=Math.max(0,(sh*scale+viewHeight)/2-Math.min(viewHeight,sh*scale)*.12);
 const dx=Math.max(-limitX,Math.min(limitX,x)),dy=Math.max(-limitY,Math.min(limitY,y));
 return {zoom:z,minimum,scale,offsetX:dx,offsetY:dy,sourceWidth:sw,sourceHeight:sh,
  crop:{originX:(sw-viewWidth/scale)/2-dx/scale,originY:(sh-viewHeight/scale)/2-dy/scale,width:viewWidth/scale,height:viewHeight/scale,rotation:turn}};
}
