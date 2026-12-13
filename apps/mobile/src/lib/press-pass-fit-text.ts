import advances from './press-pass-font-metrics.json';
const widths:Record<string,number>=advances;
/** Nunito Bold advances. Fit before rendering so native auto-shrink cannot leave
 * the original oversized line spacing on a long question. A small margin covers kerning. */
export function pressTextLines(text:string,width:number,size:number){
 const measure=(s:string)=>Array.from(s).reduce((n,c)=>n+(widths[c]??.65),0)*size*1.025;
 let count=0;
 for(const paragraph of text.split('\n')){
  let row='';count++;
  for(const word of paragraph.split(/\s+/)){
   const next=row?`${row} ${word}`:word;
   if(row&&measure(next)>width){count++;row=word;}else row=next;
   if(measure(row)>width){const segments=Math.ceil(measure(row)/width);count+=segments-1;row='';}
  }
 }
 return count;
}
export function pressFitText(text:string,width:number,height:number,maxSize:number){
 let size=maxSize;
 while(size>10&&pressTextLines(text,width,size)*size*1.15>height)size-=.25;
 return Math.max(10,size);
}
