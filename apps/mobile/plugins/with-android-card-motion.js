const {withDangerousMod}=require('expo/config-plugins');
const fs=require('fs'),path=require('path');
// Native-stack's animationDuration is iOS-only. Override only its Android
// horizontal card resources; retained tabs, fades and protected routes keep
// their existing controllers and gestures.
const CARD_DURATION_MS=220;
function cardAnimations(){
 return Object.fromEntries([
  ['rns_slide_in_from_right','100%','0%'],['rns_slide_out_to_right','0%','100%'],
  ['rns_slide_in_from_left','-100%','0%'],['rns_slide_out_to_left','0%','-100%'],
 ].map(([name,from,to])=>[name+'.xml',`<?xml version="1.0" encoding="utf-8"?>\n<translate xmlns:android="http://schemas.android.com/apk/res/android" android:duration="${CARD_DURATION_MS}" android:interpolator="@android:anim/decelerate_interpolator" android:fromXDelta="${from}" android:toXDelta="${to}" />\n`]));
}
module.exports=config=>withDangerousMod(config,['android',mod=>{
 const dir=path.join(mod.modRequest.platformProjectRoot,'app/src/main/res/anim');fs.mkdirSync(dir,{recursive:true});
 for(const [name,xml]of Object.entries(cardAnimations()))fs.writeFileSync(path.join(dir,name),xml);
 return mod;
}]);
module.exports.cardAnimations=cardAnimations;
module.exports.CARD_DURATION_MS=CARD_DURATION_MS;
