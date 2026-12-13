const listeners=new Set<(owner:string)=>void>();
export function notifyDoodleInvitation(owner:string){for(const listener of listeners)listener(owner);}
export function subscribeDoodleInvitation(listener:(owner:string)=>void){
  listeners.add(listener);
  return ()=>{listeners.delete(listener);};
}

export type DoodleInvitation={id:string;pair:string;partner:string;expiresAt:string};
const openEditors=new Set<(owner:string,invite:DoodleInvitation)=>boolean>();
export function registerDoodleReturn(handler:(owner:string,invite:DoodleInvitation)=>boolean){
  openEditors.add(handler);
  return ()=>{openEditors.delete(handler);};
}
export function offerDoodleReturn(owner:string,invite:DoodleInvitation){
  for(const editor of openEditors)if(editor(owner,invite))return true;
  return false;
}
