import type {GalleryTheme} from './gallery-theme';

// Reference artwork uses a 390-unit wall. Keep the pattern anchored at the
// gallery entrance, even when a virtualized page starts inside a board.
export function galleryWallPaths(theme:GalleryTheme,origin:number,width:number,height:number){
 const paths:{color:string;d:string}[]=[];
 function bands(axis:'x'|'y',period:number,start:number,size:number,color:string){
  const vertical=axis==='x';
  const from=vertical?origin:0, end=vertical?origin+width:height;
  let d='';
  for(let i=Math.floor((from-start)/period);start+i*period<end;i++){
   const at=start+i*period;
   if(at+size<=from)continue;
   d+=vertical?`M${at} 0h${size}v${height}h-${size}Z`
     :`M${origin-1} ${at}h${width+2}v${size}h-${width+2}Z`;
  }
  if(d)paths.push({color,d});
 }
 switch(theme){
  case 'forest':
   bands('x',96,0,3,'#263e33');
   bands('x',96,3,1,'#456149');
   bands('x',96,47,2,'#527057');
   bands('x',96,49,47,'#415d48');
   break;
  case 'midnight':
   bands('x',192,96,96,'#323456');
   bands('y',49,0,2,'#202241');
   break;
  case 'peach':
   bands('x',48,24,24,'#aa625c');
   bands('x',48,46,1,'#b26a62');
   break;
  case 'coast':
   bands('y',27,0,2,'#669799');
   bands('y',27,2,2,'#44777c');
   bands('y',27,4,23,'#4b8285');
   break;
 }
 return paths;
}
