import { sprites } from './tame-artwork';

// Frozen friend challenges retain their original IDs and battle protocol.
function poses(key:string) {
  const [normal,hit]=sprites[key];
  return {normal,hit};
}

export const MONSTER_ART: Record<string, {normal:number;hit:number}> = {
  overthinking: poses('Lantern'),
  procrastination: poses('Reed'),
  the_spiral: poses('Tin'),
  the_comparer: poses('Cork'),
  the_wall: poses('Root'),
  the_fog: poses('Teacup'),
  the_hollow: poses('Tin'),
  the_swallower: poses('Cork'),
};
