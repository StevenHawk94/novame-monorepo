import {burrowPairGeneration,getBurrowSnapshot} from './burrow-store';
import {bunnyVariant,knownBunnyIdentity,prepareBunnyHandoff,subscribeBunnyIdentity,syncBunnyIdentity} from './bunny-identity';
import {sessionEpoch,sessionUserId} from './session-lifecycle';
import {prepareHomeBunnyVariant} from './home-art-preparation';

/** Prepare behind Connected. Dismissal never waits for network or decoding.
 * A late confirmed identity may finish the handoff within this exact relation. */
export function preparePairingBunnyHandoff(owner:string,partner:string,pairVersion:string|undefined,current:()=>boolean){
 const epoch=sessionEpoch(),generation=burrowPairGeneration();
 let requested=false,disposed=false,revision=-1,commit=()=>{},off=()=>{};
 const alive=()=>!disposed&&current()&&sessionUserId()===owner&&sessionEpoch()===epoch&&burrowPairGeneration()===generation;
 const matches=()=>{const identity=knownBunnyIdentity();return identity?.userId===owner
  &&identity.partnerId===partner&&(!pairVersion||identity.pairVersion===pairVersion);};
 const dispose=()=>{disposed=true;off();clearTimeout(expiry);};
 const prepare=()=>{
  if(!alive()){dispose();return;}
  const identity=knownBunnyIdentity();if(!matches()||!identity)return;
  if(requested&&bunnyVariant()===identity.variant){dispose();return;}
  if(revision===identity.revision)return;
  revision=identity.revision;
  const data=getBurrowSnapshot().data;
  commit=prepareBunnyHandoff(variant=>prepareHomeBunnyVariant(data?.profile.id===owner?data:null,variant),()=>alive()&&matches());
  if(requested)commit();
 };
 // Subscription catches bootstrap arriving after the one-off request. A bounded
 // lifetime prevents a dismissed source from retaining a permanent listener.
 const expiry=setTimeout(dispose,30000);
 off=subscribeBunnyIdentity(prepare);
 prepare();
 if(!matches())void syncBunnyIdentity().then(async()=>{
  // An existing pre-pair request may have completed with a Solo identity.
  if(alive()&&!matches())await syncBunnyIdentity();
  prepare();
 }).catch(()=>{});
 return {commit:()=>{requested=true;commit();prepare();},cancel:dispose};
}
