/** Largest connected alpha silhouette (alpha >=16), in original 1024px art.
 * Excludes transparent padding, detached impact marks and stray export pixels.
 * Pose normalization preserves aspect ratio; page-specific sizing is separate. */
export const MONSTER_GEOMETRY: Record<string, {normal:readonly [number,number,number,number];hit:readonly [number,number,number,number]}> = {
 overthinking:{normal:[206, 62, 612, 900],hit:[208, 62, 607, 900]},
 procrastination:{normal:[260, 282, 503, 680],hit:[119, 62, 786, 900]},
 the_spiral:{normal:[201, 62, 621, 900],hit:[123, 63, 777, 899]},
 the_comparer:{normal:[96, 63, 832, 899],hit:[63, 75, 899, 886]},
 the_wall:{normal:[243, 282, 537, 680],hit:[62, 189, 900, 773]},
 the_fog:{normal:[228, 62, 568, 899],hit:[157, 62, 709, 900]},
 the_hollow:{normal:[201, 62, 621, 900],hit:[123, 63, 777, 899]},
 the_swallower:{normal:[96, 63, 832, 899],hit:[63, 75, 899, 886]},
};
export type MonsterArtSurface='selection'|'preparation'|'battle';
/** Relative to the stage slots before the previous blanket 30% reduction.
 * Selection keeps that reduction, with the six smaller designs raised 10%.
 * Preparation grows from the last displayed size by 50% (two designs: 40%).
 * Battle is restored, never affected by card/preparation adjustments. */
export function monsterDisplayScale(id:string,surface:MonsterArtSurface){
 const largerDesign=id==='procrastination'||id==='the_wall';
 if(surface==='selection')return .7*(largerDesign?1:1.1);
 if(surface==='preparation')return .7*(largerDesign?1.4:1.5);
 return 1;
}
/** Fit the original square canvas uniformly inside the requested art viewport.
 * No hidden global multiplier: each surface explicitly selects its own size. */
export function monsterArtFrame(id:string,pose:'normal'|'hit',width:number,height:number){
 const [x,y,w,h]=MONSTER_GEOMETRY[id][pose],scale=Math.min(height/h,width/w);
 return {position:'absolute' as const,left:(width-w*scale)/2-x*scale,top:(height-h*scale)/2-y*scale,width:1024*scale,height:1024*scale};
}
