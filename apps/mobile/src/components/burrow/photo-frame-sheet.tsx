import type { ReactNode } from 'react';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Pressable } from '@/components/ui/feedback-pressable';
import {useAppViewport as useWindowDimensions} from '@/lib/app-viewport';
import {AppModal as Modal} from '@/components/layout/app-modal';
import { Feather } from '@expo/vector-icons';
import { RoomPhoto } from './room-photo';
import { FRAME_PHOTO_ASPECT } from '@/lib/room-photo-crop';

type Photo = { id: string; updatedAt: string };

export function PhotoFrameSheet({visible=true,photo,onClose,onChoose,onHistory,remaining,busy=false,editor,skipDismissAnimation=false}:{visible?:boolean;photo?:Photo;onClose:()=>void;onChoose:(source:'camera'|'library')=>void;onHistory?:()=>void;remaining?:number;limit?:number;busy?:boolean;editor?:ReactNode;skipDismissAnimation?:boolean}){
  const {height}=useWindowDimensions();
  const insets=useSafeAreaInsets();
  const museumLabel=Platform.OS==='android'?'Love Museum':'Gallery';
  const frameSize=Math.min(252,Math.max(142,height*.27));
  const uploadDisabled=busy||remaining===0;
  const uploadLabel=remaining===0?'Today’s limit reached':photo?'Change Photo':'Upload Photo';
  return <Modal visible={visible} transparent presentationStyle="overFullScreen" animationType={skipDismissAnimation||(Platform.OS==='android'&&onHistory)?'none':'slide'} onRequestClose={onClose}>
    <View style={styles.overlay} pointerEvents={editor?'none':'auto'} accessibilityElementsHidden={!!editor} importantForAccessibility={editor?'no-hide-descendants':'auto'}>
      <Pressable style={StyleSheet.absoluteFillObject} onPress={onClose} accessibilityLabel="Close Photo Frame"/>
      <ScrollView style={[styles.sheet,{maxHeight:height-insets.top}]} contentContainerStyle={[styles.sheetContent,{paddingBottom:Math.max(16,insets.bottom)}]}
        bounces={false} showsVerticalScrollIndicator={false} accessibilityViewIsModal>
        <View style={styles.handle}/>
        <View style={styles.header}><Text style={styles.title}>Photo Frame</Text><Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} style={styles.close}><Feather name="x" size={27} color="#4A291F"/></Pressable></View>
        <View style={[styles.frameArea,{height:frameSize+65}]}>
          <View style={styles.hanger}><View style={styles.cordLeft}/><View style={styles.cordRight}/><View style={styles.pin}/></View>
          <View style={[styles.frame,{width:(frameSize-40)*FRAME_PHOTO_ASPECT+40,height:frameSize}]}>
            <View style={styles.mat}>{photo?<RoomPhoto photo={photo} room/>:<View style={styles.placeholder}><Feather name="image" size={68} color="#B7A396"/><View style={styles.plus}><Feather name="plus" size={26} color="#FFF"/></View></View>}</View>
          </View>
        </View>
        <Text style={styles.caption}>{photo?'Photo in the room':'Add a photo to this frame'}</Text>
        <View style={styles.actions}>
          <Pressable accessibilityRole="button" accessibilityLabel={uploadLabel} accessibilityState={{disabled:uploadDisabled}}
            disabled={uploadDisabled} onPress={()=>onChoose('library')}
            style={({pressed})=>[styles.action,styles.primary,uploadDisabled&&styles.disabled,pressed&&styles.pressed]}>
            <Feather name={photo?'camera':'upload'} size={23} color="#FFF9F2" accessible={false}/>
            <Text style={[styles.actionText,styles.primaryText]}>{uploadLabel}</Text>
          </Pressable>
          {onHistory&&<Pressable accessibilityRole="button" accessibilityLabel={museumLabel} accessibilityState={{disabled:busy}} disabled={busy} onPress={onHistory}
            style={({pressed})=>[styles.action,styles.secondary,busy&&styles.disabled,pressed&&styles.pressed]}>
            <Feather name="image" size={23} color="#5B2F19" accessible={false}/><Text style={[styles.actionText,styles.secondaryText]}>{museumLabel}</Text>
          </Pressable>}
        </View>
      </ScrollView>
    </View>
    {editor}
  </Modal>;
}

const styles=StyleSheet.create({
  overlay:{flex:1,backgroundColor:'#1D100AAA',justifyContent:'flex-end'},
  sheet:{backgroundColor:'#FCF9F4',borderTopLeftRadius:32,borderTopRightRadius:32,flexGrow:0},
  sheetContent:{paddingHorizontal:22,alignItems:'center',gap:12},
  handle:{width:44,height:5,borderRadius:5,backgroundColor:'#D8CEC5',marginTop:13},
  header:{width:'100%',flexDirection:'row',alignItems:'center',justifyContent:'space-between',marginTop:2},
  title:{color:'#4C2B22',fontSize:23,fontWeight:'800',flexShrink:1},close:{width:44,height:44,borderRadius:22,alignItems:'center',justifyContent:'center',backgroundColor:'#F1EDE7'},
  frameArea:{width:'100%',alignItems:'center',justifyContent:'flex-end'},hanger:{position:'absolute',top:3,width:145,height:80,alignItems:'center'},
  cordLeft:{position:'absolute',top:6,left:28,width:3,height:90,backgroundColor:'#C99B70',transform:[{rotate:'42deg'}]},
  cordRight:{position:'absolute',top:6,right:28,width:3,height:90,backgroundColor:'#C99B70',transform:[{rotate:'-42deg'}]},
  pin:{position:'absolute',top:0,width:12,height:12,borderRadius:6,backgroundColor:'#4B3734'},
  frame:{backgroundColor:'#947159',padding:12,borderRadius:5,shadowColor:'#513325',shadowOpacity:.16,shadowRadius:6,elevation:3},
  mat:{flex:1,borderWidth:8,borderColor:'#FFF3DC',backgroundColor:'#FFF9ED',overflow:'hidden'},
  placeholder:{flex:1,alignItems:'center',justifyContent:'center'},plus:{position:'absolute',right:'17%',bottom:'25%',width:30,height:30,borderRadius:15,backgroundColor:'#B09B8D',alignItems:'center',justifyContent:'center'},
  caption:{color:'#5B2F19',fontSize:14,fontWeight:'700',textAlign:'center'},
  actions:{alignSelf:'stretch',gap:10,marginTop:13},
  action:{minHeight:54,borderRadius:30,flexDirection:'row',gap:10,alignItems:'center',justifyContent:'center',paddingHorizontal:14,paddingVertical:9},
  primary:{backgroundColor:'#4C2B22'},secondary:{backgroundColor:'#FFC247'},
  actionText:{fontSize:18,fontWeight:'800',flexShrink:1,textAlign:'center'},primaryText:{color:'#FFF9F2'},secondaryText:{color:'#5B2F19'},
  disabled:{opacity:.45},pressed:{opacity:.76},
});
