import {File,Paths} from 'expo-file-system';
// App-private durable diagnostic metadata; no production Keychain identity.
const file=new File(Paths.document,'photo-qa-store.json');let values={};
try{if(file.exists)values=JSON.parse(file.textSync());}catch{}
const save=()=>{file.create({intermediates:true,overwrite:true});file.write(JSON.stringify(values));};
export const storage={getString:key=>values[key],set:(key,value)=>{values[key]=value;save();},remove:key=>{delete values[key];save();},contains:key=>key in values,getAllKeys:()=>Object.keys(values)};
export const mmkv=storage;
// Isolated native QA seams. Never connects to a real account or backend.
export const sessionUserId=()=> 'photo-qa-owner';
export const sessionEpoch=()=>1;
export const subscribeSessionIdentity=()=>()=>{};
let requests=0;
export const photoNetworkRequests=()=>requests;
export async function fetchRoomPhoto(){requests++;throw Error('Native photo QA must remain offline');}
