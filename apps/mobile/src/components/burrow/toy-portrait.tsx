import { useOwnerPlushieAppearance } from '@/lib/plushie-appearance';
import {plushieArtStyle} from '@/lib/plushie-room-layout';
import { StyleSheet, View } from 'react-native';
import type { MajorUpdateBootstrap, MajorUpdateCatalogItem } from '@/lib/app-major-update-api';
import { burrowArtForItem } from '@/lib/burrow-art-assets';
import { dollFaceRect } from '@/lib/burrow-doll-face';
import { Image } from './burrow-image';
import {PlushieFaceMask} from './plushie-face-mask';

/** Fit the original canvas uniformly; preserve relative sizes across toys. */
export function ToyPortrait({ ownerId, item, photo, width, height, active = true, thumbnail = false }: {
  ownerId: string;
  item: MajorUpdateCatalogItem;
  photo?: MajorUpdateBootstrap['roomPhotos'][number];
  width: number;
  height: number;
  active?: boolean;
  thumbnail?: boolean;
}) {
  const art = useOwnerPlushieAppearance(burrowArtForItem(item, 'couple_dolls'), ownerId, item.stable_id, thumbnail, active);
  if (!art) return null;
  const artStyle=plushieArtStyle(art,width,height,true);
  return <View pointerEvents="none" style={{ width, height }}>
    <View style={artStyle}>
      <View style={[styles.face, dollFaceRect(art)]}><PlushieFaceMask asset={art} photo={photo} backgroundColor="#FFF6E8"/></View>
      <Image source={art.source} contentFit="fill" style={StyleSheet.absoluteFillObject}/>
      {photo&&<View style={[styles.face,dollFaceRect(art)]}><PlushieFaceMask asset={art} photo={photo} edgeOnly/></View>}
    </View>
  </View>;
}
const styles = StyleSheet.create({ face: { position: 'absolute', overflow: 'hidden' } });
