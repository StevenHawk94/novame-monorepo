import {router} from 'expo-router';
import {getBurrowSnapshot} from './burrow-store';
import {sessionEpoch,sessionUserId,subscribeSessionIdentity} from './session-lifecycle';
import type {MajorUpdateBootstrap} from './app-major-update-api';
import type {PairingPerson} from '@/components/onboarding/partner-pairing-ui';
import {partnerConnectionPresented} from './partner-connection-presented';
import {capturePairingPresentationScope,type PairingPresentationScope} from './pairing-presentation-scope';
import {canPresentCachedPartnerRoom} from './room-photo-presentation';

/** All shared-feature gates open the same native overlay; never stack duplicate prompts. */
export function showPartnerPairing(){receipt=null;router.navigate('/(main)/pair-partner');}
export function requirePartner(data?:MajorUpdateBootstrap|null,{cachedRoom=false}:{cachedRoom?:boolean}={}){
  const snapshot=getBurrowSnapshot();
  const current=snapshot.data??data;
  if(!snapshot.pairInvalidated&&current?.partner)return false;
  if(cachedRoom&&canPresentCachedPartnerRoom(current))return false;
  // The invalidation barrier pauses partner actions. Only the current Solo
  // snapshot can turn a blocked action into a pairing invitation.
  if(snapshot.pairInvalidated||!snapshot.data||snapshot.data.profile.id!==sessionUserId())return true;
  showPartnerPairing();return true;
}
type Receipt={ownerId:string;epoch:number;self:PairingPerson;partner:PairingPerson;pairVersion?:string;presentation:PairingPresentationScope|null};
let receipt:Receipt|null=null;
subscribeSessionIdentity(()=>{receipt=null;});
export function rememberPartnerConnection(self:PairingPerson&{userId:string},partner:PairingPerson,pairVersion?:string){
  if(self.userId!==sessionUserId())return false;
  const snapshot=getBurrowSnapshot(),data=snapshot.data;
  const version=pairVersion??(!snapshot.pairInvalidated&&data?.profile.id===self.userId&&data.partner?.id===partner.userId?data.pairVersion:undefined);
  if(partnerConnectionPresented.has(self.userId,partner.userId!,version||'pending'))return false;
  partnerConnectionPresented.mark(self.userId,partner.userId!,version);
  receipt={ownerId:self.userId,epoch:sessionEpoch(),self,partner,pairVersion:version,presentation:capturePairingPresentationScope(self.userId,partner.userId,version)};return true;
}
export function readPartnerConnection(){return receipt&&receipt.ownerId===sessionUserId()&&receipt.epoch===sessionEpoch()?receipt:null;}
export function consumePartnerConnection(value:NonNullable<ReturnType<typeof readPartnerConnection>>){if(receipt===value)receipt=null;}
