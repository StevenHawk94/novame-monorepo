const {test}=require('node:test');
const assert=require('node:assert/strict');
const {load}=require('./lifecycle-test-utils.cjs');

function harness({nativeFailure, afterFailure, serverFailure}={}) {
  const requests=[],media=[],records=new Map();
  let active='A', paired=null, version=null, rejectNext=false, roomPhotos=[];
  const session={sessionUserId:()=>active,sessionEpoch:()=>1};
  const gifts=load('apps/mobile/src/lib/onboarding-gifts.ts',{
    './session-lifecycle':session,
    '../shared/storage/keys':{kOnboardingGifts:{keyFor:id=>'onboard:'+id}},
    './storage':{storage:{getString:k=>records.get(k),set:(k,v)=>records.set(k,v)}},
  });
  const data=()=>({profile:{id:'A'},roomPhotos,inventory:[],loadouts:[],pairAccessVerified:!!paired,partner:paired?{id:paired}:null,pairVersion:version});
  const deliver=load('apps/mobile/src/lib/onboarding-gift-delivery.ts',{
    'react-native':{AppState:{currentState:'active'}}, 'expo-file-system/legacy':{EncodingType:{Base64:'base64'},readAsStringAsync:async()=> 'jpeg'},
    './relationship-anniversary':{}, './avatar-upload-queue':{},
    './onboarding-gifts':gifts,'./session-lifecycle':session,
    './async-lifecycle':{withDeadline:p=>p},
    './api':{apiClient:{post:async(path,body)=>{requests.push(body);return path.endsWith('/surprise')?{id:'receipt'}:{toyId:body.toyId};}}},
    './burrow-store':{getBurrowSnapshot:()=>({data:data()}),refreshBurrowAfterCurrent:async()=>{},enqueuePlushiePhoto:async(_data,owner,toy,bytes,key)=>media.push({kind:'face',owner,toy,bytes,key})},
    './burrow-room-photo-cache':{loadRoomPhoto:async()=> 'private/jpeg',invalidateRoomPhotoCache:photo=>media.push({kind:'released',id:photo.id})},
    './surprise-api':{normalizeSurpriseDraftFiles:d=>d,sendSurprise:async(d,upload,_progress,_paid,free)=>{
      media.push({kind:'surprise',...d,free});
      if(nativeFailure)return upload(d,d.key);
      if(rejectNext){rejectNext=false;throw Error('timeout');}
      return {id:'receipt'};
    },releaseSurpriseFile:async()=>{}},
    './surprise-send-transport':{uploadSurpriseInBackground:async()=>{if(afterFailure)paired=null;throw serverFailure??Error('native network error');}},'./surprise-history-cache':{rememberSurprises(){}},
    './surprise-media-cache':{keepSentSurpriseMedia:async()=>{}},
  }).deliverStarter;
  return {gifts,data,requests,media,photos:rows=>{roomPhotos=rows;},deliver:()=>deliver('A'),pair:(partner,v)=>{paired=partner;version=v;},changeOwner:()=>{active='B';},timeout:()=>{rejectNext=true;}};
}

test('native transport failure retries the original free intent only for the current pair and without an HTTP rejection',async()=>{
  for (const [options,canRetry] of [[{},true],[{afterFailure:true},false],[{serverFailure:Object.assign(Error('rejected'),{status:409})},false]]) {
    const h=harness({nativeFailure:true,...options});
    h.gifts.writeStarter('A',{toyId:'toy',submitted:true,surprise:{key:'original'}});
    h.pair('B','version');
    if(canRetry)await h.deliver();else await assert.rejects(h.deliver());
    assert.equal(h.requests.length,canRetry?2:1);
    if(canRetry)assert.deepEqual({...h.requests[1]},{key:'original',partnerId:'B',pairVersion:'version'});
  }
});

test('starter is equipped locally with or without a face; an unpaired user produces zero media requests',async()=>{
  const h=harness();
  h.gifts.writeStarter('A',{toyId:'toy'});
  assert.equal(h.gifts.projectStarter(h.data()).loadouts[0].item_id,'toy');
  assert.equal(h.gifts.projectStarter(h.data()).roomPhotos.length,0);
  h.gifts.writeStarter('A',{photo:{id:'local-photo',ownerId:'A',kind:'doll',toyId:'toy'},photoKey:'fixed-photo-key',submitted:true,surprise:{key:'fixed-key'}});
  assert.equal(h.gifts.projectStarter(h.data()).roomPhotos.length,1);
  await h.deliver();
  assert.equal(h.requests.length,1);
  assert.equal(h.media.length,0);
  h.pair('B','first');await h.deliver();
  assert.equal(h.media[0].kind==='face'||h.media[1].kind==='face',true);
  assert.equal(h.gifts.readStarter('A').delivered,true);
});
test('free delivery resumes the same intent and cannot move to a replacement partner',async()=>{
  const h=harness();h.gifts.writeStarter('A',{toyId:'toy',submitted:true,surprise:{key:'fixed-key',animationId:17}});
  h.pair('B','first');h.timeout();
  await assert.rejects(h.deliver(),/timeout/);
  h.pair('C','second');await h.deliver();
  assert.equal(h.media.length,1);
  h.pair('B','first');await Promise.all([h.deliver(),h.deliver()]);
  await h.deliver();
  assert.deepEqual(h.media.map(x=>[x.partnerId,x.pairVersion,x.key,x.free]),[['B','first','fixed-key',true],['B','first','fixed-key',true]]);
});
test('preview without send stays local after pairing and a different identity cannot adopt it',async()=>{
  const h=harness();h.gifts.writeStarter('A',{toyId:'toy',surprise:{key:'unsent'}});
  h.pair('B','first');await h.deliver();assert.equal(h.media.length,0);
  h.changeOwner();await h.deliver();
  assert.throws(()=>h.gifts.writeStarter('A',{submitted:true}),/session_changed/);
  assert.equal(h.gifts.readStarter('B'),null);
});

test('a pending paired replacement keeps the starter original until a server photo exists',async()=>{
  const h=harness(),face={id:'local-plushie-starter-first',ownerId:'A',kind:'doll',toyId:'toy'};
  h.gifts.writeStarter('A',{toyId:'toy',confirmed:true,photo:face,photoKey:'first'});
  h.pair('B','one');
  h.photos([{...face,id:'local-plushie-replacement'}]);await h.deliver();
  assert.equal(h.gifts.readStarter('A').photo.id,face.id);assert.equal(h.media.length,0);
  h.photos([{...face,id:'remote-replacement'}]);await h.deliver();
  assert.equal(h.gifts.readStarter('A').photo,undefined);
  assert.deepEqual(h.media,[{kind:'released',id:face.id}]);
});
