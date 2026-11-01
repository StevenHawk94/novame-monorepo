import {ApiClient} from '@novame/api-client';
import * as Application from 'expo-application';
import {Platform} from 'react-native';
import {sessionEpoch} from './session-lifecycle';
import {closedAnnouncementIds,fetchUnreadAnnouncement, type Announcement} from './announcements-api';
import {isVersionBelow,checkForceUpdate, type ForceUpdateResult} from './force-update';

// This request may check a public version rule without a restored session.
// Do not make it wait for apiClient's second getSession/token refresh.
const client=new ApiClient({baseUrl:process.env.EXPO_PUBLIC_API_URL!});
export type LaunchSignal={update:ForceUpdateResult;announcement:Announcement|null};
export async function fetchLaunchSignal(options:{userId:string|null;token:string|null;announcements:boolean;signal:AbortSignal}):Promise<LaunchSignal>{
  const epoch=sessionEpoch();
  type Reply={forceUpdate?:{min_version?:string;platform?:string;message?:string|null}|null;
    userId?:string;announcementStatus?:string;announcement?:Announcement|null};
  let data:Reply;
  try{data=await client.post<Reply>('/api/launch-status',{
      version:Application.nativeApplicationVersion,platform:Platform.OS,announcements:options.announcements,
      closedIds:options.userId?closedAnnouncementIds(options.userId):[],
    },{signal:options.signal,headers:options.token?{Authorization:`Bearer ${options.token}`}:{}});}
  catch(error){
    // API first, client second. A not-yet-deployed/rolled-back new endpoint
    // uses the original version-first protocol INSIDE the same caller budget.
    if(![404,405].includes(Number((error as {status?:number})?.status))||options.signal.aborted)throw error;
    const update=await checkForceUpdate();
    if(options.signal.aborted||epoch!==sessionEpoch())throw Error('launch_scope_changed');
    if(update.required)return {update,announcement:null};
    const announcement=options.announcements&&options.userId?await fetchUnreadAnnouncement(options.userId):null;
    if(options.signal.aborted||epoch!==sessionEpoch())throw Error('launch_scope_changed');
    return {update,announcement};
  }
  if(epoch!==sessionEpoch()||options.signal.aborted)throw Error('launch_scope_changed');
  const row=data.forceUpdate;
  const required=!!row&&['all',Platform.OS].includes((row.platform||'all').toLowerCase())&&isVersionBelow(Application.nativeApplicationVersion,row.min_version);
  return {update:{required,message:required?row?.message??null:null},
    announcement:!required&&options.announcements&&data.userId===options.userId&&data.announcementStatus==='checked'?data.announcement??null:null};
}
