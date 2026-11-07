import {Platform} from 'react-native';
import {requireOptionalNativeModule} from 'expo';

type ActivityGuard={checkpoint():number;isCurrent(token:number):boolean};
let native:ActivityGuard|null|undefined;
function activity(){
 if(Platform.OS!=='android')return null;
 if(native===undefined)native=requireOptionalNativeModule<ActivityGuard>('BurrowAndroidActivity');
 return native;
}
export function recordingPermissionCheckpoint():number|null{
 try{const token=activity()?.checkpoint();return typeof token==='number'&&token>=0?token:null;}catch{return null;}
}
export function recordingPermissionCurrent(token:number){
 try{return activity()?.isCurrent(token)===true;}catch{return false;}
}
