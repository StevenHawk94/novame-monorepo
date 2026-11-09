export function shopPageIndex(offset: number, width: number, count: number) {
  if (!Number.isFinite(offset) || !Number.isFinite(width) || width <= 0 || count <= 0) return 0;
  return Math.min(count - 1, Math.max(0, Math.round(offset / width)));
}

/** FlatList with numColumns counts ROWS, not individual cards. */
export function shopInitialRows(width:number,height:number,giftMode=false) {
  const column=(width-56)/3;
  const rowHeight=column+81;
  return Math.max(1,Math.ceil((Math.max(160,height)-(giftMode?96:68))/rowHeight));
}
/** Bounded native page retention; selecting a category never mounts neighbours. */
export function shopRetainedCategories<T extends string>(previous:readonly T[],selected:T,warm?:T):T[] {
  const recent=[selected,...previous.filter(value=>value!==selected)];
  if(warm&&!recent.includes(warm))return [...recent.slice(0,5),warm];
  return recent.slice(0,6);
}
