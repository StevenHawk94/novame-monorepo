import { requireOptionalNativeModule } from 'expo';
import { getInteractionPreferences } from './interaction-preferences';
type NativeSequence={start(id:string,ageMs:number):Promise<void>;stop():Promise<void>};
const native=requireOptionalNativeModule<NativeSequence>('CoinHaptics');
export const coinHaptics={
  start(id:string,ageMs:number){
    if(!getInteractionPreferences().haptics)return true;
    if(!native)return false;
    try{void native.start(id,ageMs).catch(()=>{});return true;}catch{return false;}
  },
  stop(){try{void native?.stop().catch(()=>{});}catch{}},
};
