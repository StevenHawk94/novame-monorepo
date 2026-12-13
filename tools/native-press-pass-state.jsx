import React from 'react';import {Platform,Settings,Pressable as RNPressable} from 'react-native';
import * as model from '../apps/mobile/src/lib/press-pass-model';
export * from '../apps/mobile/src/lib/press-pass-model';
const catalog=require('../apps/mobile/src/lib/press-pass-catalog.json'),kind=(Platform.OS==='ios'?Settings.get('PressProbeCase'):null)??'short',question=kind==='long'?catalog.find(q=>q.id==='2-107'):catalog[0],id='00000000-0000-4000-8000-000000000001';
let round={id,seq:1,questionId:question.id,question,day:'2026-12-11',started:false,mine:null,partner:null,complete:false,seen:false,completedAt:null,votes:{press:180,pass:120,simulated:true}};
if(['result','history','negative','positive'].includes(kind))round={...round,mine:kind!=='positive',partner:kind==='negative',complete:true};
let state={scope:'qa:p',rounds:{[id]:round},jobs:[],selected:id,entered:[],viewed:[],tickets:{[id]:id},rejected:{},offset:0,history:[{...round,mine:true,partner:false,complete:true}],historySummary:{ownName:'Alex',partnerName:'Sam',minePress:1,minePass:0,partnerPress:0,partnerPass:1,total:1},plan:{round,ticket:id,unread:[],day:'2026-12-11',resetAt:new Date(Date.now()+7*3600000).toISOString(),serverNow:new Date().toISOString(),limit:1,used:1,entrySeen:true}};
if(kind==='first'){state.history=[];state.historySummary=null;}
if(kind==='long-result'||kind==='overflow'){
 const longest=[...catalog].sort((a,b)=>b.benefit.length+b.cost.length-a.benefit.length-a.cost.length)[0];
 Object.assign(round,{question:longest,mine:false,partner:true,complete:true,seen:true});
 if(kind==='overflow')round.question={...longest,benefit:longest.benefit+' '+longest.benefit,cost:longest.cost+' '+longest.cost};
 state.history=catalog.slice(0,6).map((q,i)=>({...round,id:'row'+i,seq:6-i,question:i?q:longest,mine:i%2===0,partner:i%3===0}));
 state.historySummary={...state.historySummary,total:6,minePress:3,minePass:3,partnerPress:2,partnerPass:4};
}
if(['next-entry','next-button'].includes(kind)){
 const previous={...round,mine:true,partner:false,complete:true,seen:true};
 round={...round,id:'second-round',seq:2,question:catalog[120]};
 state={...state,rounds:{[id]:previous,[round.id]:round},plan:{...state.plan,round,limit:3,used:1}};
}
if(kind.startsWith('pending-'))state.jobs=[{action:'vote',id,key:'pending',vote:kind==='pending-press'}];
const listeners=new Set();const emit=()=>{state={...state};listeners.forEach(f=>f())};export const usePressState=()=>React.useSyncExternalStore(f=>{listeners.add(f);return()=>listeners.delete(f)},()=>state);
export const usePressPair=()=>'p';export const readPress=()=>state;export const refreshPress=async()=>true;export const drainPress=async()=>{};export const enterPress=(select=true)=>{if(select&&kind==='next-entry'&&state.selected!==round.id){state.selected=round.id;emit();}};
export const startPress=()=>true;export const answerPress=(_,vote)=>{round={...round,mine:vote,partner:kind==='waiting'?null:false,complete:kind!=='waiting'};state.rounds={[id]:round};emit();return true;};
export const seePress=()=>{};export const historyPress=async()=>{};export const selectPress=()=>{};export const nextPress=()=>{state.selected=round.id;emit();};export const nudgePress=()=>true;export const retryPress=()=>{};
export const router={back(){},push(){}};export const useIsFocused=()=>true;
const data={profile:{id:'qa',display_name:'Alex',is_default_avatar:true},partner:{id:'peer',display_name:'Sam',is_default_avatar:true}};export const useBurrowSelector=f=>f({data});
export const getInteractionPreferences=()=>({sound:false,haptics:false});export const privateAudioFocused=()=>false;export const Pressable=RNPressable;export {Alert} from 'react-native';
export const initialAvatar=(_,name)=>({initial:name[0],backgroundColor:'#ead8be',color:'#604321'});export const uploadedAvatarUri=()=>null;export const subscribeAvatarIdentity=()=>()=>{};export const avatarIdentityRevision=()=>0;
export const localProfileAvatarUri=()=>null;export const subscribeLocalProfileAvatar=()=>()=>{};
