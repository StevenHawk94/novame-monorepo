import {ClipOp, Skia, type SkSVG, type SkImage} from '@shopify/react-native-skia';
import frameArt from './studio-frame-art.json';
import {giftFrames} from './surprise-studio-catalog';
import {frameAperture} from './surprise-frame-art';

export type GiftFrame = typeof giftFrames[number];
export type CaptureOpening = {x:number;y:number;width:number;height:number;viewWidth:number;viewHeight:number};

export function cameraFrameLayout(frame:GiftFrame,viewWidth:number,viewHeight:number){
  const [x,y,w,h]=frame.box,[hx,hy,hw,hh]=frame.hole;
  // Center the opening, even when the artwork has a straw or flowers on one side.
  const cx=hx+hw/2-x,cy=hy+hh/2-y;
  const scale=Math.min(viewWidth*.43/Math.max(cx,w-cx),viewHeight*.52/h);
  const left=viewWidth/2-cx*scale,top=viewHeight*.43-cy*scale;
  return {left,top,width:w*scale,height:h*scale,opening:{
    x:left+(hx-x)*scale,y:top+(hy-y)*scale,width:hw*scale,height:hh*scale,viewWidth,viewHeight
  }};
}

const decodedFrames = new Map<GiftFrame['id'], SkSVG>();
/** The bounded catalog ships in the JS bundle, including for offline Metro clients. */
export function studioFrameArt(frame:GiftFrame){
  const cached=decodedFrames.get(frame.id);
  if(cached)return cached;
  const art=Skia.SVG.MakeFromString(frameArt[frame.id]);
  if(!art)throw Error('invalid_frame_svg');
  decodedFrames.set(frame.id,art);
  return art;
}

export async function composeGiftFrame(frame:GiftFrame,face:SkImage|null,opening?:CaptureOpening,sample=false){
  const [left,top,width,height]=frame.box;
  const art=studioFrameArt(frame);
  // Keep the delivered portrait at the existing two pixels per design point.
  const scale=2;
  const surface=Skia.Surface.MakeOffscreen(Math.ceil(width*scale),Math.ceil(height*scale));
  if(!surface)throw Error('gift_surface_unavailable');
  try{
    const canvas=surface.getCanvas();
    canvas.clear(Skia.Color('transparent'));
    canvas.scale(scale,scale);
    if(face){
      const [x,y,w,h]=frame.hole;
      const path=frameAperture(frame);
      const paint=Skia.Paint();
      canvas.save();
      try{
        canvas.translate(-left,-top);
        canvas.clipPath(path,ClipOp.Intersect,true);
        const view=opening??{viewWidth:w,viewHeight:h,x:0,y:0,width:w,height:h};
        const cover=Math.max(view.viewWidth/face.width(),view.viewHeight/face.height());
        const dx=(face.width()*cover-view.viewWidth)/2,dy=(face.height()*cover-view.viewHeight)/2;
        const source=Skia.XYWHRect((view.x+dx)/cover,(view.y+dy)/cover,view.width/cover,view.height/cover);
        const d=frame.sampleDiameter;
        const target=sample?Skia.XYWHRect(x+(w-d)/2,y+(h-d)/2,d,d):Skia.XYWHRect(x,y,w,h);
        canvas.drawImageRect(face,sample?Skia.XYWHRect(0,0,face.width(),face.height()):source,target,paint);
      }finally{canvas.restore();paint.dispose();path.dispose();}
    }
    canvas.drawSvg(art,width,height);
    surface.flush();
    return surface.makeImageSnapshot();
  }finally{surface.dispose();}
}
