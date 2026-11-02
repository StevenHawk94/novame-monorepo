import {useRef,useState,useSyncExternalStore} from 'react';
import {Text,View,type StyleProp,type ViewStyle} from 'react-native';
import { Image } from 'expo-image';

import {initialAvatar,uploadedAvatarUri,subscribeAvatarIdentity,avatarIdentityRevision} from '@/lib/avatar';
import {localProfileAvatarUri,subscribeLocalProfileAvatar} from '@/lib/profile-avatar-local';

/**
 * Circular user avatar: the uploaded photo when the user actually set one
 * or a native name initial on a stable account-identity background.
 * Legacy bundled-avatar IDs never enter the image loader.
 */
export function UserAvatar({
  userId,
  name,otherUserId,style,
  avatarUrl,
  isDefaultAvatar,
  localPhotoUri,
  size = 46,
}: {
  userId: string | null | undefined;
  name?:string|null;otherUserId?:string|null;style?:StyleProp<ViewStyle>;
  avatarUrl?: string | null;
  isDefaultAvatar?: boolean | null;
  localPhotoUri?:string|null;
  size?: number;
}) {
  useSyncExternalStore(subscribeAvatarIdentity,avatarIdentityRevision,avatarIdentityRevision);
  const savedLocal=useSyncExternalStore(subscribeLocalProfileAvatar,()=>localProfileAvatarUri(userId,avatarUrl),()=>null);
  const local=localPhotoUri??savedLocal;
  const [failedLocal,setFailedLocal]=useState<string|null>(null);
  const uri=(local!==failedLocal?local:null)??uploadedAvatarUri(avatarUrl,isDefaultAvatar),[failed,setFailed]=useState<string|null>(null);
  const [loaded,setLoaded]=useState<string|null>(null);
  const sourceKey=`${userId}:${uri}`,current=useRef(sourceKey);current.current=sourceKey;
  const fallback=initialAvatar(userId,name,otherUserId);
  return <View accessibilityLabel={name?`${name} avatar`:'Profile avatar'} style={[{width:size,height:size,borderRadius:size/2,overflow:'hidden',alignItems:'center',justifyContent:'center',backgroundColor:fallback.backgroundColor},style]}>
    <Text maxFontSizeMultiplier={1.2} accessible={!uri||loaded!==uri} style={{fontSize:size*.44,lineHeight:size*.58,fontWeight:'700',color:fallback.color}}>{fallback.initial}</Text>
    {uri&&failed!==uri&&<Image key={`${userId}:${uri}`} source={{uri}} recyclingKey={`${userId}:${uri}`} cachePolicy="memory-disk" transition={0} contentFit="cover" contentPosition="center"
      onLoad={()=>{if(current.current===sourceKey)setLoaded(uri);}} onError={()=>{if(current.current===sourceKey){if(local&&uri===local)setFailedLocal(local);else setFailed(uri);}}} style={{position:'absolute',width:'100%',height:'100%'}}/>}
  </View>;
}
