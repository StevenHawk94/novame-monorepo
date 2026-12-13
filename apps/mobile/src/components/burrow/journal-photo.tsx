import { useCallback, useEffect, useState } from 'react';
import { Image } from './burrow-image';
import { onJournalPhotoSaved, readJournalPhoto, readyJournalPhoto } from '@/lib/journal-photos';
import { sessionEpoch } from '@/lib/session-lifecycle';

/** Prepare the loaded timeline independently of whether a card is visible. */
export function useMomentPhotos(owner: string, scope: string, ids: readonly string[], focused: boolean) {
  const [ready, setReady] = useState<{scope: string; files: Map<string,string>} | null>(null);
  useEffect(() => {
    if (!focused || !ids.length) return;
    const epoch = sessionEpoch(), wanted = new Set(ids);
    let live = true, timer: ReturnType<typeof setTimeout> | undefined;
    const current = () => live && epoch === sessionEpoch();
    const keep = (account: string, id: string, uri: string) => {
      if (!current() || account !== owner || !wanted.has(id)) return;
      setReady(last => {
        if (last?.scope === scope && last.files.get(id) === uri) return last;
        return {scope, files: new Map(last?.scope === scope ? last.files : []).set(id, uri)};
      });
    };
    const stop = onJournalPhotoSaved(keep);
    async function prepare(pending: string[], attempt: number) {
      const retry: string[] = [];
      for (const id of pending) {
        if (!current()) return;
        try {
          const uri = readyJournalPhoto(owner,id) ?? await readJournalPhoto(owner,id);
          if (uri) { keep(owner,id,uri); continue; }
        } catch { /* The sender may still be uploading this attachment. */ }
        retry.push(id);
      }
      if (current() && retry.length && attempt < 4)
        timer = setTimeout(() => void prepare(retry, attempt+1), 2000 * 2**attempt);
    }
    void prepare([...wanted], 0);
    return () => { live = false; clearTimeout(timer); stop(); };
  }, [owner, scope, ids, focused]);
  return useCallback((id: string) => readyJournalPhoto(owner,id) ?? (ready?.scope === scope ? ready.files.get(id) : undefined), [owner, scope, ready]);
}
export function JournalPhoto({owner,id,preparedUri,onDisplay}:{owner:string;id:string;preparedUri?:string;onDisplay?:()=>void}){
  const [image,setImage]=useState<{id:string;owner:string;uri:string;aspectRatio?:number}|null>(null);
  useEffect(()=>{
    if(preparedUri)return;
    let live=true,timer:ReturnType<typeof setTimeout>|undefined;
    const epoch=sessionEpoch();
    async function load(attempt:number){
      try {
        const uri=await readJournalPhoto(owner,id);
        if(!live||epoch!==sessionEpoch())return;
        if(uri){setImage(current=>current?.owner===owner&&current.id===id&&current.uri===uri?current:{owner,id,uri});return;}
      } catch { /* Retry a pending upload while the card is visible. */ }
      if(live&&epoch===sessionEpoch()&&attempt<4)timer=setTimeout(()=>void load(attempt+1),2000*2**attempt);
    }
    const stop=onJournalPhotoSaved((account,photo,uri)=>{
      if(live&&epoch===sessionEpoch()&&account===owner&&photo===id){clearTimeout(timer);setImage(current=>current?.owner===owner&&current.id===id&&current.uri===uri?current:{owner,id,uri});}
    });
    void load(0);
    return ()=>{live=false;stop();clearTimeout(timer);};
  },[owner,id,preparedUri]);
  const matched=image?.id===id&&image.owner===owner?image:null;
  const uri=preparedUri??matched?.uri;
  return uri?<Image source={{uri}} accessibilityLabel="Journal photo"
    contentFit="contain" recyclingKey={uri} onDisplay={onDisplay}
    onLoad={({source:{width,height}})=>{
      if(!(width>0&&height>0))return;
      const aspectRatio=width/height;
      setImage(current=>(preparedUri===uri||current?.id===id&&current.owner===owner&&current.uri===uri) &&
        (current?.uri!==uri||current.aspectRatio!==aspectRatio) ?{owner,id,uri,aspectRatio}:current);
    }}
    style={{width:'100%',aspectRatio:matched?.aspectRatio??1.5,borderRadius:10,marginTop:8}}/>:null;
}
