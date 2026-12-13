import {isLoaded,loadAsync} from 'expo-font';
export const PRESS_PASS_FONT='PressPassNunito';
let loading:Promise<void>|null=null;
/** Room-only local asset preparation; never blocks global launch or other rooms. */
export function preparePressFont(){
 if(isLoaded(PRESS_PASS_FONT))return Promise.resolve();
 if(!loading)loading=loadAsync({[PRESS_PASS_FONT]:require('../../assets/fonts/PressPassNunito-Bold.ttf')}).finally(()=>{loading=null;});
 return loading;
}
