import {type ComponentType,type ReactNode} from 'react';
import {Platform,StyleSheet} from 'react-native';
let native:ComponentType<{drawContent:boolean;style:object;children:ReactNode}>|null|undefined;
function renderer(){
 if(Platform.OS!=='android')return null;
 if(native===undefined){
  try{native=require('expo').requireNativeView('BurrowAndroidScene');}catch{native=null;}
 }
 return native;
}
/** The standard animated/touch/accessibility host remains unchanged. Only
 * off-history Android content skips native drawing, preserving layout. */
export function AndroidRetainedContent({visible,children}:{visible:boolean;children:ReactNode}){
 const Native=renderer();return Native?<Native drawContent={visible} style={s.fill}>{children}</Native>:children;
}
const s=StyleSheet.create({fill:{flex:1}});
