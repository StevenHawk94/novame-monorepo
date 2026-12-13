import type {GalleryTheme} from './gallery-theme';
type FloorSurface={width:number;pattern?:number[][];stagger?:number[];checker?:boolean;courses?:number[];finish?:string;seams:string[];grain?:string;colors:string[][];bevel?:string[];accent?:string;accentShade?:string};
const floorCourses=[0,5,11,18,26,35,45,56,68,84];
const openWoodCourses=[0,8,17,26,36,47,58,70,84];
export const themeFloors:Record<GalleryTheme,FloorSurface> = {
    ruby: {
      // A straight tile grid with alternating pairs of warm oak tones.
      width:22, pattern:[[0,0,1,1],[1,1,0,0]], seams:["#bd8051","#b37a4d"], grain:"#794627", colors:[
        ["#c58a58","#b58053"],["#b87c4c","#ac7449"],["#ac7044","#9f6841"],
      ],
    },
    forest: {
      // Half-board laps are repeated at every other course.
      width:34, stagger:[0,17], pattern:[[0,1],[1,0]], courses:openWoodCourses, seams:["#966f48","#906645"], grain:"#64462f", colors:[
        ["#b4875e","#a77d56"],["#a77b53","#9a714d"],["#9b7049","#8f6542"],
      ],
    },
    midnight: {
      width:18, checker:true, seams:["#8d86a1","#4f4b68"], grain:"#37354f", colors:[
        ["#aaa2bb","#655f82","#a69bb5","#6d6889"],["#9991ac","#57516f","#9189a3","#605777"],["#89819d","#504861","#847a98","#564e6c"],
      ],
    },
    peach: {
      // Flat glazed tiles in alternating peach and blush, with one shared grout color.
      width:18, pattern:[[0,1],[1,0]], finish:"flat-tile",
      seams:["#b77c70","#b77c70"], colors:[["#dfa489","#efbea6"]],
    },
    coast: {
      // Long limed-oak planks with three fixed lap positions and end-grain joints.
      width:54, stagger:[0,18,36], pattern:[[0,1,2],[1,2,0],[2,0,1]], finish:"limed-oak",
      courses:openWoodCourses,
      seams:["#ad957a","#a58c72"], grain:"#a18b70",
      bevel:["#efdec4","#a9947c"], accent:"#e8d5bc", accentShade:"#bea68a",
      colors:[
        ["#dfcdb4","#d5c1a6","#dcc8ac"],["#d6c1a6","#cbb399","#d3ba9e"],["#ccb398","#c2a88e","#c8ad91"],
      ],
    },
  };

export type FloorMark={x:number;y:number;width:number;color:string;opacity:number;layer:number};
// HTML's 255×84 canvas scanlines, in global half-resolution world pixels.
// A page is only a clipping window; board phase never restarts at a page edge.
export function galleryFloorMarks(theme:GalleryTheme,origin:number,windowWidth:number,rows=84):FloorMark[]{
 const surface=themeFloors[theme],courses=[...(surface.courses??floorCourses)],marks:FloorMark[]=[];
 // Continue the closest course at its native depth without stretching
 // the reference rows or resetting the horizontal pattern at page edges.
 const referenceCount=courses.length-1,depth=courses[referenceCount]-courses[referenceCount-1];
 while(courses[courses.length-1]<rows)courses.push(courses[courses.length-1]+depth);
 const draw=(x:number,y:number,width:number,color:string,opacity=1,layer=1)=>marks.push({x,y,width,color,opacity,layer});
 for(let row=0;row<courses.length-1&&courses[row]<rows;row++){
  const palette=surface.colors[Math.min(2,Math.floor(row*3/referenceCount))]??surface.colors[0];
  const rowStart=courses[row],rowHeight=courses[row+1]-rowStart,width=surface.width;
  const pattern=surface.pattern?.[row%surface.pattern.length],shift=surface.stagger?.[row%surface.stagger.length]??0;
  for(let y=rowStart;y<courses[row+1];y++)for(let column=Math.floor((origin-shift)/width);column<Math.ceil((origin+windowWidth-shift)/width);column++){
   const x=column*width+shift;
   const shade=surface.checker?((column+row)%2+2)%2+(Math.abs(column)%3===0?2:0):pattern![((column%pattern!.length)+pattern!.length)%pattern!.length];
   draw(x,y,width,y===rowStart?surface.seams[shade%2]:palette[shade],1,0);
   const courseY=y-rowStart;if(!courseY)continue;
   if(surface.finish==='flat-tile')draw(x,y,1,surface.seams[0]);
   else if(surface.finish==='limed-oak'){
    draw(x,y,1,surface.grain!);
    if(courseY===1||courseY===rowHeight-1)draw(x+1,y,width-1,surface.bevel![courseY===1?0:1]);
    if(rowHeight<7)continue;
    const variant=((column+row)%3+3)%3,grainY=Math.floor(rowHeight/2)-1;
    if(courseY===grainY)draw(x+6+variant*3,y,15+variant*2,surface.accent!);
    else if(courseY===grainY+2)draw(x+24-variant*3,y,17-variant*2,surface.accentShade!);
   }else if(row>1)draw(x,y,1,surface.grain!,.17);
  }
 }
 return marks;
}
export function galleryFloorPaths(theme:GalleryTheme,origin:number,width:number,rows=84){
 const layers=[new Map<string,{color:string;opacity:number;d:string}>(),new Map<string,{color:string;opacity:number;d:string}>()];
 for(const m of galleryFloorMarks(theme,origin,width,rows)){
  const key=m.color+':'+m.opacity,layer=layers[m.layer];
  const p=layer.get(key)??{color:m.color,opacity:m.opacity,d:''};
  p.d+=`M${m.x} ${m.y}h${m.width}v1h${-m.width}Z`;layer.set(key,p);
 }
 return layers.flatMap(layer=>[...layer.values()]);
}
