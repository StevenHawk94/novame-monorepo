import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { BackHandler, FlatList, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { type DoodleHistoryItem } from '@novame/domain';
import { Alert, Pressable } from '@/components/ui/feedback-pressable';
import { useBurrowSelector } from '@/lib/burrow-store';
import { sessionUserId, subscribeSessionIdentity } from '@/lib/session-lifecycle';
import {
  pendingDoodle, sendDoodle, cachedDoodle, fetchDoodleHistory, loadDoodle, markDoodlePlayed, readSavedDoodle, reloadDoodle,
  useDoodleHistory, useDoodleScope, type LocalDoodle, type SavedDoodle,
} from '@/lib/doodle-room';
import { DoodleButton, DoodleIcon, DOODLE_BROWN, DOODLE_PAPER } from './doodle-room-controls';
import { DoodlePlayback, DoodleThumbnail, useDoodleActive } from './doodle-work-view';
import { archivedDoodle, removeArchivedDoodle, updateArchivedDoodle, useDoodleArchive } from '@/lib/doodle-archive';
import type { DoodleArchiveItem } from '@/lib/doodle-archive';
import { restoreDoodleBackup, useDoodleBackup, useDoodleCloud } from '@/lib/doodle-cloud';

type Row = DoodleHistoryItem | DoodleArchiveItem | SavedDoodle;
const isSaved=(row:Row):row is SavedDoodle=>'savedAt' in row;
const isArchived=(row:Row):row is DoodleArchiveItem=>'partner' in row;
function shortDate(iso:string){
  return new Date(iso).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
}

export function DoodleHistoryScreen(){
  const safe=useSafeAreaInsets();
  const scope=useDoodleScope();
  const active=useDoodleActive();
  const owner=useSyncExternalStore(subscribeSessionIdentity,sessionUserId,sessionUserId);
  const history=useDoodleHistory(scope,active);
  const archive=useDoodleArchive(owner);
  const cloud=useDoodleCloud(owner,active);
  const plus=useBurrowSelector(state=>!!state.data?.hasPlus);
  useDoodleBackup(owner,active,history?.v3?.plus??plus);
  const partner=useBurrowSelector(state=>state.data?.partner?.display_name?.trim()||'your partner');
  const [direction,setDirection]=useState<'received'|'sent'>('received');
  const [showCloud,setShowCloud]=useState(false);
  const [selection,setSelection]=useState<{row:Row;scope:string|null;owner:typeof owner;cloud:boolean}|null>(null);
  const [work,setWork]=useState<LocalDoodle|null>(null);
  const [error,setError]=useState<string|null>(null);
  const [retry,setRetry]=useState(0);
  const exporting=useRef(false);
  const generation=useRef(0);
  const readyRef=useRef(new Map<string,LocalDoodle>());
  const pairKey=scope?`${scope.owner}:${scope.partner}:${scope.pair}`:null;
  const saved=useMemo(()=>active&&direction==='sent'?readSavedDoodle(owner):null,[active,direction,owner]);
  const remoteRows=history?.items.filter(row=>row.direction===direction)??[];
  const rows:Row[]=showCloud?cloud.page?.items.filter(row=>row.direction===direction)??[]
    :[...(saved?[saved]:[]),...[...new Map([...remoteRows,...archive.filter(row=>row.direction===direction)]
      .map(row=>[row.id,row])).values()].sort((a,b)=>Date.parse(b.sentAt)-Date.parse(a.sentAt))];

  useEffect(()=>{readyRef.current.clear();},[owner,pairKey]);
  useEffect(()=>{
    const retained=new Set(history?.ready);
    for(const id of readyRef.current.keys())if(!retained.has(id))readyRef.current.delete(id);
  },[history?.ready]);
  const selectionValid=!!selection&&selection.owner===owner&&(selection.cloud||isSaved(selection.row)
    || (isArchived(selection.row)?archive.some(row=>row.id===selection.row.id)
      :selection.scope===pairKey&&(!history||history.items.some(item=>item.id===selection.row.id)
        ||archive.some(row=>row.id===selection.row.id&&row.pair===scope?.pair&&row.partner===scope?.partner))));
  useEffect(()=>{
    if(selection&&!selectionValid){generation.current++;setSelection(null);setWork(null);}
  },[selection,selectionValid]);
  useEffect(()=>{
    if(!active||selection||!scope||showCloud)return;
    let alive=true;
    const timer=setTimeout(()=>{
      void (async()=>{
        for(const row of remoteRows.slice(0,6)){
          if(!alive)break;
          if(row.direction===direction&&!cachedDoodle(scope,row.id))
            await loadDoodle(scope,row.id).catch(()=>{});
        }
      })();
    },100);
    return()=>{alive=false;clearTimeout(timer);};
  },[active,direction,history?.items,scope,selection,showCloud]);
  useEffect(()=>{
    if(!selectionValid||!selection||isSaved(selection.row)||work)return;
    const load=selection.cloud&&owner?restoreDoodleBackup(owner,selection.row.id)
      :scope?loadDoodle(scope,selection.row.id):null;
    if(!load)return;
    const token=++generation.current;
    setError(null);
    void load.then(value=>{
      if(token===generation.current)setWork(value);
    },()=>{
      if(token===generation.current)setError('Couldn’t open this doodle.');
    });
    return()=>{generation.current++;};
  },[owner,retry,scope,selection,selectionValid,work]);

  const back=useCallback(()=>{
    if(selection){generation.current++;setSelection(null);setWork(null);setError(null);}
    else if(showCloud)setShowCloud(false);
    else router.back();
  },[selection,showCloud]);
  useEffect(()=>{
    if(!active||!selection)return;
    const handler=BackHandler.addEventListener('hardwareBackPress',()=>{back();return true;});
    return()=>handler.remove();
  },[active,back,selection]);
  const seen=useCallback(()=>{
    if(!selectionValid||!selection||isSaved(selection.row))return;
    if(scope&&(!isArchived(selection.row)||scope.pair===selection.row.pair))markDoodlePlayed(scope,selection.row.id);
    else if(owner&&isArchived(selection.row)&&selection.row.unread)updateArchivedDoodle(owner,selection.row.id,{unread:false});
  },[owner,scope,selection,selectionValid]);
  function open(row:Row){
    setWork(isSaved(row)?row:isArchived(row)?archivedDoodle(owner,row.id):scope?cachedDoodle(scope,row.id):null);
    setError(null);setSelection({row,scope:pairKey,owner,cloud:showCloud});
  }
  function retryPhoto(){
    if(!selectionValid||!selection||isSaved(selection.row)||!scope)return;
    const id=selection.row.id;
    readyRef.current.delete(id);
    void reloadDoodle(scope,id).catch(()=>{});
    setWork(null);
  }
  function deleteLocal(){
    if(!selection||!owner||!isArchived(selection.row))return;
    const id=selection.row.id;
    Alert.alert('Delete from this device?','This removes the downloaded doodle from this device.',[
      {text:'Cancel',style:'cancel'},
      {text:'Delete',style:'destructive',onPress:()=>{
        if(sessionUserId()!==owner)return;
        removeArchivedDoodle(owner,id);back();
      }},
    ]);
  }
  function deleteCloud(){
    if(!selection?.cloud)return;
    const id=selection.row.id;
    Alert.alert('Delete cloud backup?','Saved copies on your devices will stay.',[
      {text:'Cancel',style:'cancel'},
      {text:'Delete',style:'destructive',onPress:()=>{
        void cloud.remove(id).then(back,()=>Alert.alert('Couldn’t delete this backup.','Try again.'));
      }},
    ]);
  }
  async function shareDrawing(){
    if(!work||!selection||exporting.current)return;
    exporting.current=true;
    try{
      const {exportDoodle}=await import('./doodle-export');
      await exportDoodle(work,selection.row.id);
    }catch{
      if(owner===sessionUserId())Alert.alert('Couldn’t export this doodle.','Try again.');
    }finally{exporting.current=false;}
  }
  function renderCard(item:Row){
    const delivery=isArchived(item)?item.delivery:undefined;
    const privateWork=isSaved(item)||(isArchived(item)&&item.private);
    const partnerLabel=isArchived(item)?item.partnerName??'your partner':partner;
    const label=delivery==='saved'?'Saved':privateWork?'Saved only':`${item.direction==='received'?'From':'To'} ${partnerLabel}`;
    const cached=isSaved(item)?item:isArchived(item)?archivedDoodle(owner,item.id):scope&&history?.ready.includes(item.id)
      ?readyRef.current.get(item.id)??cachedDoodle(scope,item.id):null;
    if(cached&&!isSaved(item)&&!isArchived(item))readyRef.current.set(item.id,cached);
    return <Pressable key={item.id} accessibilityRole="button"
      accessibilityLabel={label}
      onPress={()=>open(item)} style={styles.card}>
      <View pointerEvents="none" style={styles.cardContent}>
        <DoodleThumbnail work={cached}/>
        <Text numberOfLines={1} style={styles.cardText}>
          {label}
        </Text>
        <Text style={styles.date}>{shortDate(isSaved(item)?item.savedAt:item.sentAt)}</Text>
        {!isSaved(item)&&!privateWork&&item.direction==='sent'&&delivery!=='saved'&&<Text style={styles.date}>{delivery==='sending'?'Sending':'✓ Sent'}</Text>}
      </View>
      <View pointerEvents="none" style={styles.cardIcons}>
        {!isSaved(item)&&!privateWork&&item.unread&&cached?<View style={styles.dot}/>:<View/>}
        <MaterialCommunityIcons name={isSaved(item)||privateWork?'lock-outline':item.mode==='doodle'||item.mode==='drawing'?'image-outline':'play-circle-outline'}
          size={22} color={DOODLE_BROWN}/>
      </View>
    </Pressable>;
  }
  const deliveryRow=selection&&!selection.cloud?archive.find(item=>item.id===selection.row.id):undefined;
  const resend=deliveryRow?.delivery==='saved'&&deliveryRow.pair===scope?.pair&&deliveryRow.partner===scope?.partner;
  async function resendSelection(){
    if(!resend||!deliveryRow||!work||!scope||pendingDoodle(scope))return;
    try{await sendDoodle({...scope,id:deliveryRow.id,price:deliveryRow.sendPrice??0,drawing:work.drawing,photo:work.photo});}
    catch{if(!pendingDoodle(scope))setError('Couldn’t send your doodle. Saved in History.');}
  }
  return <View style={[styles.root,!(selectionValid&&selection)&&{paddingTop:safe.top,paddingBottom:safe.bottom}]}>
    {selectionValid&&selection?<DoodlePlayback key={selection.row.id} work={work} active={active} auto={false}
      onBack={back} onSeen={seen} onRetry={error?()=>setRetry(value=>value+1):undefined}
      footer={resend?<View>{error&&<Text style={styles.caption}>{error}</Text>}<DoodleButton label={`Send to ${partner}`} onPress={()=>void resendSelection()}/></View>:undefined}
      actions={<View style={styles.actions}>
        {!!work&&<DoodleIcon name="share-variant-outline" label="Export drawing" appearance="floating" onPress={()=>void shareDrawing()}/>}
        {selection.cloud?<DoodleIcon name="cloud-remove-outline" label="Delete cloud backup" appearance="floating" onPress={deleteCloud}/>
          :isArchived(selection.row)&&deliveryRow?.delivery!=='sending'?<DoodleIcon name="trash-can-outline" label="Delete from this device" appearance="floating" onPress={deleteLocal}/>:null}
      </View>}
      onPhotoRetry={isSaved(selection.row)||isArchived(selection.row)?undefined:retryPhoto}/>:<>
      <View style={styles.header}>
        <DoodleIcon name="chevron-left" label="Back" onPress={back}/>
        <Text accessibilityRole="header" style={styles.title}>{showCloud?'Cloud history':'History'}</Text>
        {cloud.page?.access.readable?<DoodleIcon name={showCloud?'cellphone':'cloud-outline'} label={showCloud?'On this device':'Cloud history'}
          onPress={()=>setShowCloud(value=>!value)}/>:<View style={styles.spacer}/>}
      </View>
      <View style={styles.segment}>
        {(['received','sent'] as const).map(tab=><Pressable key={tab} accessibilityRole="tab"
          accessibilityState={{selected:direction===tab}} onPress={()=>setDirection(tab)}
          style={[styles.tab,direction===tab&&styles.selected]}>
          <Text style={styles.tabText}>{tab==='received'?'Received':'Sent'}</Text>
        </Pressable>)}
      </View>
      <FlatList key={direction} style={styles.scroll} contentContainerStyle={styles.list}
        numColumns={2} data={rows} keyExtractor={item=>item.id} columnWrapperStyle={styles.row}
        renderItem={({item})=>renderCard(item)} keyboardShouldPersistTaps="always" showsVerticalScrollIndicator={false}
        ListEmptyComponent={<View style={styles.empty}>
          <Text style={styles.caption}>{showCloud?cloud.failed?'Couldn’t load your backups.':'No cloud backups here yet.'
            :scope&&!history?'Checking for doodles…':'No doodles here yet.'}</Text>
          {showCloud&&cloud.failed?<DoodleButton label="Retry" onPress={cloud.refresh}/>
            :!showCloud&&scope&&!history?<DoodleButton label="Refresh" onPress={()=>void fetchDoodleHistory(scope,true).catch(()=>{})}/>:null}
        </View>}
        onEndReached={showCloud?()=>void cloud.more().catch(()=>{}):undefined}
        ListFooterComponent={showCloud&&cloud.page?.access.graceUntil?<Text style={styles.caption}>
          Cloud copies are available until {shortDate(cloud.page.access.graceUntil)}.
        </Text>:history&&!history.v3?<Text style={styles.caption}>
          {history.quote.plus?'Your last 5 received and 5 sent doodles are saved.':'Your latest received and sent doodles are saved.'}
        </Text>:null}
      />
    </>}
  </View>;
}

const styles=StyleSheet.create({
  root:{flex:1,backgroundColor:DOODLE_BROWN},
  header:{height:53,flexDirection:'row',alignItems:'center',paddingHorizontal:8},
  title:{fontSize:23,fontWeight:'900',color:DOODLE_PAPER,textAlign:'center',flex:1},spacer:{width:42},
  actions:{flexDirection:'row',gap:8},
  segment:{marginHorizontal:16,marginVertical:11,backgroundColor:DOODLE_PAPER,borderRadius:25,flexDirection:'row'},
  tab:{flex:1,minHeight:42,borderRadius:25,alignItems:'center',justifyContent:'center'},
  selected:{backgroundColor:'#ffbf43'},tabText:{fontWeight:'900',fontSize:14,color:'#381a10'},
  scroll:{flex:1},list:{paddingHorizontal:16,paddingTop:5,paddingBottom:16},row:{flexDirection:'row',gap:10,marginBottom:10},
  card:{flex:1,maxWidth:'49%',backgroundColor:DOODLE_PAPER,borderRadius:16},
  cardContent:{padding:9},
  cardIcons:{position:'absolute',top:9,left:9,right:9,flexDirection:'row',alignItems:'center',justifyContent:'space-between'},
  cardText:{marginTop:5,fontWeight:'900',fontSize:15,color:'#391b10'},
  date:{marginTop:3,fontSize:12,color:'#73584b'},
  dot:{width:10,height:10,borderRadius:5,backgroundColor:'#e94869'},
  caption:{color:DOODLE_PAPER,textAlign:'center',fontSize:13,lineHeight:19,paddingVertical:12},
  empty:{gap:9},
});
