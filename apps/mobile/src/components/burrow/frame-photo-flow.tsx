import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import type { MajorUpdateBootstrap } from '@/lib/app-major-update-api';
import { sessionEpoch, subscribeSessionIdentity } from '@/lib/session-lifecycle';
import { FRAME_PHOTO_OUTPUT_SIZE, type PhotoCrop } from '@/lib/room-photo-crop';
import { Alert } from '@/components/ui/feedback-pressable';
import { PhotoFrameSheet } from './photo-frame-sheet';
import { FramePhotoCropper } from './frame-photo-cropper';
import { pickRoomPhoto, renderPhotoAdjustment, uploadRoomPhoto } from './room-photo';
import {currentFramePhotoFor} from '@/lib/current-room-photo';

type Asset = { uri: string; width: number; height: number };
/** One native presentation owns preview -> system picker -> crop -> preview.
 * Only confirmed, reliably queued photos update the shared room projection. */
export function FramePhotoFlow({ data, visible, active = true, onClose, onHistory, renderLibraryButton }: {
  renderLibraryButton?: (choose: () => void, busy: boolean) => ReactNode;
  data: MajorUpdateBootstrap; visible: boolean; active?: boolean; onClose: () => void; onHistory?: () => void;
}) {
  const [asset, setAsset] = useState<Asset | null>(null), [busy, setBusy] = useState(false);
  const lock = useRef(false), generation = useRef(0), alive = useRef(true);
  const openingHistory=useRef(false);
  useEffect(()=>{if(visible)openingHistory.current=false;},[visible]);
  const closeCallback = useRef(onClose);closeCallback.current = onClose;
  const scope = `${data.profile.id}:${data.partner?.id ?? ''}:${data.pairVersion ?? ''}`;
  const context = useRef({ scope, visible, active });context.current = { scope, visible, active };
  useEffect(() => { alive.current = true; return () => { alive.current = false; generation.current++; }; }, []);
  useEffect(() => subscribeSessionIdentity(() => {
    generation.current++;lock.current = false;setAsset(null);setBusy(false);closeCallback.current();
  }), []);
  useEffect(() => {
    generation.current++;lock.current = false;setAsset(null);setBusy(false);
  }, [scope, visible, active]);
  const capture = () => ({ scope, epoch: sessionEpoch(), generation: generation.current });
  const current = (ticket: ReturnType<typeof capture>) => alive.current && context.current.visible && context.current.active
    && ticket.scope === context.current.scope && ticket.epoch === sessionEpoch() && ticket.generation === generation.current;
  async function choose(source: 'camera' | 'library') {
    if (lock.current || !visible || !active || data.photoUsage?.frame.remaining === 0) return;
    const ticket = capture();lock.current = true;setBusy(true);
    try {
      const next = await pickRoomPhoto(source, 'frame');
      if (!current(ticket)) return;
      if (next) {
        if (!next.uri || !Number.isFinite(next.width) || !Number.isFinite(next.height) || next.width < 1 || next.height < 1) throw Error('invalid_photo');
        setAsset(next);
      }
    } catch (error) {
      if (current(ticket)) Alert.alert('Photo not saved', error instanceof Error && error.message === 'camera_permission_denied'
        ? 'Allow camera access in Settings, then try again.' : 'Please choose a photo and try again.');
    } finally { if (current(ticket)) { lock.current = false;setBusy(false); } }
  }
  const prepared=useRef<{asset:Asset;key:string;image:ReturnType<typeof renderPhotoAdjustment>}|null>(null);
  const prepare=useCallback((crop:PhotoCrop)=>{
    if(!asset)return;
    const key=JSON.stringify(crop);
    if(prepared.current?.asset===asset&&prepared.current.key===key)return;
    const entry={asset,key,image:renderPhotoAdjustment(asset,crop,FRAME_PHOTO_OUTPUT_SIZE,.8,true)};
    prepared.current=entry;
    void entry.image.catch(()=>{if(prepared.current===entry)prepared.current=null;});
  },[asset]);
  useEffect(()=>()=>{prepared.current=null;},[asset]);
  async function confirm(crop: PhotoCrop) {
    if (lock.current || !asset || !visible || !active) throw Error('photo_unavailable');
    const ticket = capture(), selected = asset;lock.current = true;setBusy(true);
    try {
      // This awaits cropping + reliable local file/intent storage, NOT cloud
      // upload. The original shared outbox owns retries and the room preview.
      const entry=prepared.current;
      const image=entry?.asset===selected&&entry.key===JSON.stringify(crop)?entry.image:undefined;
      await uploadRoomPhoto(data, data.profile.id, 'frame', selected, crop,undefined,image);
      if (current(ticket)) setAsset(null);
    } finally { if (current(ticket)) { lock.current = false;setBusy(false); } }
  }
  function close() { if (lock.current) return;if (asset) setAsset(null);else onClose(); }
  // Keep the caller visible through selection. A partner sync may populate
  // the wall during the picker, so the crop outlives the empty-state button.
  if (renderLibraryButton) return <>
    {renderLibraryButton(() => {
      if (data.photoUsage?.frame.remaining === 0) {
        Alert.alert('Daily photo limit reached', 'You can update your photo frame again tomorrow.');
        return;
      }
      void choose('library');
    }, busy)}
    {asset && visible && active && <FramePhotoCropper asset={asset} onCancel={close} onPrepare={prepare} onConfirm={confirm}/>}
  </>;
  return <PhotoFrameSheet visible={visible && active} photo={currentFramePhotoFor(data.roomPhotos??[],data.profile.id)}
    onClose={close} onChoose={source => void choose(source)} skipDismissAnimation={openingHistory.current}
    onHistory={onHistory?()=>{
      if(lock.current||openingHistory.current)return;
      openingHistory.current=true;
      onHistory();
    }:undefined}
    busy={busy} remaining={data.photoUsage?.frame.remaining} limit={data.photoUsage?.frame.limit}
    editor={asset ? <FramePhotoCropper embedded asset={asset} onCancel={close} onPrepare={prepare} onConfirm={confirm}/> : undefined}/>;
}
